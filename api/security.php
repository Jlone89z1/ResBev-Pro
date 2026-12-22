<?php
declare(strict_types=1);

function sessionDigest(): string { return hash('sha256',session_id()); }

function registerSession(int $user): void
{
    q('INSERT INTO auth_sessions(id,user_id,ip) VALUES(?,?,?)',[sessionDigest(),$user,$_SERVER['REMOTE_ADDR'] ?? 'local']);
}

function revokeSessions(int $user, ?string $except = null): void
{
    q('UPDATE auth_sessions SET revoked_at=NOW() WHERE user_id=? AND revoked_at IS NULL AND id<>?',[$user,$except ?? '']);
}

function validateSession(int $user): void
{
    $row = q('SELECT id FROM auth_sessions WHERE id=? AND user_id=? AND revoked_at IS NULL AND created_at>NOW()-INTERVAL 12 HOUR',[sessionDigest(),$user])->fetch();
    if (!$row) fail('Session expirée ou révoquée.',401);
    q('UPDATE auth_sessions SET last_seen=NOW() WHERE id=? AND last_seen<NOW()-INTERVAL 1 MINUTE',[$row['id']]);
}

function mfaKey(): string
{
    $raw = config()['mfa_key'] ?? getenv('RESBEV_MFA_KEY') ?: '';
    if (!is_string($raw) || !preg_match('/^[0-9a-f]{64}$/Di',$raw)) fail('La clé MFA doit être configurée sur le serveur.',503);
    return hex2bin($raw);
}

function encodeMfa(string $secret): string
{
    $nonce = random_bytes(12);
    $ciphertext = openssl_encrypt($secret,'aes-256-gcm',mfaKey(),OPENSSL_RAW_DATA,$nonce,$tag);
    if ($ciphertext === false) fail('Chiffrement MFA indisponible.',503);
    return base64_encode($nonce.$tag.$ciphertext);
}

function decodeMfa(string $encoded): string
{
    $value = base64_decode($encoded,true);
    if ($value === false || strlen($value)!==48) fail('Configuration MFA illisible.',503);
    $secret = openssl_decrypt(substr($value,28),'aes-256-gcm',mfaKey(),OPENSSL_RAW_DATA,substr($value,0,12),substr($value,12,16));
    if ($secret === false) fail('Clé MFA incohérente.',503);
    return $secret;
}

function base32Secret(string $secret): string
{
    $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $bits = '';
    foreach (str_split($secret) as $byte) $bits .= str_pad(decbin(ord($byte)),8,'0',STR_PAD_LEFT);
    $result = '';
    foreach (str_split($bits,5) as $chunk) $result .= $alphabet[bindec(str_pad($chunk,5,'0'))];
    return $result;
}

function otpStep(string $secret, string $code, int $last = -1): ?int
{
    if (!preg_match('/^\d{6}$/D',$code)) return null;
    $now = intdiv(time(),30);
    for ($step=$now-1;$step<=$now+1;$step++) {
        if ($step <= $last) continue;
        $digest = hash_hmac('sha1',pack('N2',0,$step),$secret,true);
        $offset = ord($digest[19]) & 15;
        $value = (unpack('N',substr($digest,$offset,4))[1] & 0x7fffffff) % 1000000;
        if (hash_equals(sprintf('%06d',$value),$code)) return $step;
    }
    return null;
}

function userPreferences(int $user): array
{
    return q('SELECT theme,preferred_site_id FROM user_preferences WHERE user_id=?',[$user])->fetch()
        ?: ['theme'=>null,'preferred_site_id'=>null];
}

function profileActivity(array $user): array
{
    $uid = (int)$user['id'];
    $connections = rows('SELECT created_at,last_seen,revoked_at FROM auth_sessions
        WHERE user_id=? ORDER BY created_at DESC,id DESC LIMIT 50',[$uid]);
    $operations = rows("SELECT action,entity,created_at FROM audit_logs
        WHERE user_id=? AND site_id=? AND action IN
        ('order.create','order.cancel','payment.complete','cash.open','cash.close','credit.settled')
        ORDER BY id DESC LIMIT 50",[$uid,site()]);
    return compact('connections','operations');
}

function securitySettings(string $method, array $data, array $profile): array
{
    $uid = (int)$profile['id'];
    if ($method === 'GET') {
        $account = one('SELECT u.display_name,u.totp_secret IS NOT NULL AS mfa,(u.mfa_required OR (u.role=\'admin\' AND c.mfa_required_admin)) AS mfa_required,u.pin_hash IS NOT NULL AS pin
            FROM users u JOIN companies c ON c.id=u.company_id WHERE u.id=?',[$uid]);
        $sessions = rows('SELECT id,created_at,last_seen,ip FROM auth_sessions WHERE user_id=? AND revoked_at IS NULL AND created_at>NOW()-INTERVAL 12 HOUR ORDER BY last_seen DESC LIMIT 50',[$uid]);
        return $account + ['sessions'=>$sessions,'current'=>sessionDigest()];
    }
    $action = choice($data,'action',['name','preferences','password','enroll','confirm','disable','revoke','revoke_others','pin','clear_pin']);
    return transaction(function () use ($action,$data,$profile,$uid) {
        $account = one('SELECT * FROM users WHERE id=? FOR UPDATE',[$uid]);
        if ($action === 'name') {
            q('UPDATE users SET display_name=? WHERE id=?',[field($data,'display_name'),$uid]);
        } elseif ($action === 'preferences') {
            $theme = choice($data,'theme',['light','dark']);
            $siteId = empty($data['preferred_site_id']) ? null : id($data,'preferred_site_id');
            if ($siteId !== null) {
                $assigned = $account['role'] === 'admin'
                    ? q('SELECT id FROM sites WHERE id=? AND company_id=?',[$siteId,$account['company_id']])->fetchColumn()
                    : q('SELECT site_id FROM user_sites WHERE site_id=? AND user_id=?',[$siteId,$uid])->fetchColumn();
                if (!$assigned) fail('Établissement inaccessible.',403);
            }
            q('INSERT INTO user_preferences(user_id,theme,preferred_site_id) VALUES(?,?,?)
                ON DUPLICATE KEY UPDATE theme=?,preferred_site_id=?',[$uid,$theme,$siteId,$theme,$siteId]);
        } elseif ($action === 'revoke' || $action === 'revoke_others') {
            if ($action === 'revoke_others') revokeSessions($uid,sessionDigest());
            else q('UPDATE auth_sessions SET revoked_at=NOW() WHERE id=? AND user_id=? AND id<>?',[field($data,'id',64),$uid,sessionDigest()]);
        } else {
            if (!password_verify(field($data,'password',72),$account['password_hash'])) fail('Mot de passe courant incorrect.',403);
            if ($action === 'password') {
                $new = field($data,'new_password',72);
                if (strlen($new)<12) fail('Utilisez au moins 12 caractères.');
                q('UPDATE users SET password_hash=?,auth_version=auth_version+1 WHERE id=?',[password_hash($new,PASSWORD_DEFAULT),$uid]);
                $_SESSION['version'] = (int)$account['auth_version']+1;
                revokeSessions($uid,sessionDigest());
            }
            if ($action === 'enroll') {
                if ($account['totp_secret']) fail('Le deuxième facteur est déjà actif.',409);
                $secret = random_bytes(20);
                $_SESSION['totp_pending'] = ['token'=>encodeMfa($secret),'time'=>time()];
                $base32 = base32Secret($secret);
                return ['secret'=>$base32,'uri'=>'otpauth://totp/'.rawurlencode('ResBev Pro:'.$profile['email']).'?secret='.$base32.'&issuer=ResBev%20Pro'];
            }
            if ($action === 'confirm') {
                $pending = $_SESSION['totp_pending'] ?? null;
                if (!$pending || time()-$pending['time']>600 || $account['totp_secret']) fail('Relancez l’activation.',409);
                $step = otpStep(decodeMfa($pending['token']),field($data,'otp',6));
                if ($step === null) fail('Code invalide.',403);
                q('UPDATE users SET totp_secret=?,totp_step=? WHERE id=?',[$pending['token'],$step,$uid]);
                unset($_SESSION['totp_pending']);
                revokeSessions($uid,sessionDigest());
                q('DELETE FROM auth_recovery_codes WHERE user_id=?',[$uid]);
                $codes = [];
                for ($i=0;$i<8;$i++) {
                    $code = bin2hex(random_bytes(10));
                    q('INSERT INTO auth_recovery_codes(user_id,digest) VALUES(?,?)',[$uid,hash('sha256',$code)]);
                    $codes[] = $code;
                }
                return ['saved'=>true,'recovery_codes'=>$codes];
            }
            if ($action === 'pin') {
                q('UPDATE users SET pin_hash=?,pin_failures=0 WHERE id=?',[password_hash(validPin(field($data,'pin',6)),PASSWORD_DEFAULT),$uid]);
            }
            if ($action === 'clear_pin') q('UPDATE users SET pin_hash=NULL,pin_failures=0 WHERE id=?',[$uid]);
            if ($action === 'disable') {
                if ($account['role'] === 'admin' && companyRequiresMfa((int)$account['company_id'])) fail('La double authentification est obligatoire pour les administrateurs de cette entreprise.',409);
                if ($account['mfa_required']) fail('Votre administrateur exige la double authentification sur ce compte.',409);
                if (!$account['totp_secret'] || otpStep(decodeMfa($account['totp_secret']),field($data,'otp',6),(int)$account['totp_step']) === null) fail('Code invalide.',403);
                q('UPDATE users SET totp_secret=NULL,totp_step=-1 WHERE id=?',[$uid]);
                q('DELETE FROM auth_recovery_codes WHERE user_id=?',[$uid]);
                revokeSessions($uid,sessionDigest());
            }
        }
        return ['saved'=>true];
    });
}

function validPin(string $pin): string
{
    if (!preg_match('/^\d{4,6}$/D',$pin)) fail('Le code PIN doit contenir 4 à 6 chiffres.');
    $digits = array_map('intval',str_split($pin));
    $steps = array_unique(array_map(fn($i)=>$digits[$i+1]-$digits[$i],range(0,count($digits)-2)));
    if (count($steps) === 1 && in_array($steps[0],[-1,0,1],true)) fail('Choisissez un code PIN moins prévisible (pas de suite ni de chiffre répété).');
    return $pin;
}

function companyRequiresMfa(int $company): bool
{
    return (bool)q('SELECT mfa_required_admin FROM companies WHERE id=?',[$company])->fetchColumn();
}

/** Verrouillage de poste : déverrouillage par PIN du compte connecté, 5 essais avant déconnexion. */
function unlockWithPin(array $user, array $data, array $sites): array
{
    $pin = field($data,'pin',6);
    $result = transaction(function () use ($user,$pin) {
        $account = one('SELECT pin_hash,pin_failures FROM users WHERE id=? FOR UPDATE',[$user['id']]);
        if (!$account['pin_hash']) fail('Aucun code PIN n’est défini pour ce compte. Reconnectez-vous avec votre mot de passe.',409);
        if (preg_match('/^\d{4,6}$/D',$pin) && password_verify($pin,$account['pin_hash'])) {
            q('UPDATE users SET pin_failures=0 WHERE id=?',[$user['id']]);
            return 'ok';
        }
        $failures = (int)$account['pin_failures']+1;
        if ($failures >= 5) {
            q('UPDATE users SET pin_failures=0 WHERE id=?',[$user['id']]);
            revokeSessions((int)$user['id']);
            return 'lockout';
        }
        q('UPDATE users SET pin_failures=? WHERE id=?',[$failures,$user['id']]);
        return 5-$failures;
    });
    if ($result === 'ok') {
        unset($_SESSION['locked']);
        $_SESSION['seen'] = time();
        return ['unlocked'=>true];
    }
    if ($result === 'lockout') {
        if ($sites) {
            $GLOBALS['context'] = ['site'=>(int)$sites[0]['id'],'user'=>(int)$user['id'],'role'=>$user['role'],'permissions'=>[],'company'=>(int)$user['company_id']];
            audit('auth.pin_lockout',(string)$user['id']);
        }
        $_SESSION = [];
        session_destroy();
        fail('Trop d’essais. La session est fermée, reconnectez-vous avec votre mot de passe.',401);
    }
    fail("Code PIN incorrect. Essais restants : $result.",403);
}
