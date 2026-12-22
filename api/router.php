<?php
declare(strict_types=1);
require __DIR__.'/bootstrap.php';
require __DIR__.'/stock.php';
require __DIR__.'/sales.php';
require __DIR__.'/master.php';
require __DIR__.'/reports.php';
require __DIR__.'/security.php';
require __DIR__.'/inventory.php';
require __DIR__.'/accounting.php';
require __DIR__.'/operations.php';
require __DIR__.'/settings.php';
require __DIR__.'/waitstaff.php';
require __DIR__.'/product_history.php';
require __DIR__.'/suite.php';
require __DIR__.'/maintenance.php';
require __DIR__.'/catalogue.php';
require __DIR__.'/logistics.php';
require __DIR__.'/cash.php';
require __DIR__.'/documents.php';

date_default_timezone_set('Africa/Kinshasa');
header('Cache-Control: no-store');
try {
    if (config()['require_https'] && empty($_SERVER['HTTPS'])) fail('HTTPS est obligatoire.',403);
    if (!empty($_SERVER['HTTPS'])) header('Strict-Transport-Security: max-age=31536000');
    ini_set('session.use_strict_mode','1');
    ini_set('session.gc_maxlifetime','43200');
    session_name('resbev_session');
    session_set_cookie_params(['path'=>'/','secure'=>!empty($_SERVER['HTTPS']),'httponly'=>true,'samesite'=>'Strict']);
    session_start();
    $route = trim($_SERVER['PATH_INFO'] ?? '', '/');
    if (!str_starts_with($route,'v1/')) fail('Version API inconnue.',404);
    $route = substr($route,3);
    $method = $_SERVER['REQUEST_METHOD'];
    $data = [];
    if ($method === 'POST') {
        if (!str_starts_with($_SERVER['CONTENT_TYPE'] ?? '', 'application/json')) fail('Requête JSON requise.',415);
        $limit = $route==='maintenance' ? 6*1024*1024+4096 : 262144;
        $body = file_get_contents('php://input',false,null,0,$limit+1);
        if (strlen($body)>$limit) fail('Requête trop volumineuse.',413);
        try { $data = json_decode($body,true,32,JSON_THROW_ON_ERROR); }
        catch (JsonException) { fail('JSON invalide.'); }
        if (!is_array($data)) fail('Objet JSON requis.');
    }
    if ($route === 'public/verify' && $method === 'GET') { session_write_close(); publicVerify(); }
    if ($route === 'public/menu' && $method === 'GET') {
        $place = one('SELECT id,name,public_menu FROM sites WHERE id=?',[id($_GET,'site')]);
        if (!$place['public_menu']) fail('Menu public indisponible.',404);
        $GLOBALS['context'] = ['site'=>(int)$place['id']];
        session_write_close();
        $publicMenu = array_map(static fn($row)=>array_intersect_key($row,array_flip(['id','name','category','label','current_price_cdf','tax_pct'])),menu());
        response(['data'=>['site'=>$place['name'],'offers'=>$publicMenu]]);
    }
    if ($route === 'auth/login' && $method === 'POST') {
        $email = strtolower(field($data,'email',190));
        $password = field($data,'password',72);
        $identity = hash('sha256',$email.'|'.($_SERVER['REMOTE_ADDR'] ?? 'local'));
        $otp = strtolower(field($data,'otp',20,true));
        $user = transaction(function () use ($email,$password,$identity,$otp) {
            q('INSERT INTO login_limits VALUES(?,0,NOW()) ON DUPLICATE KEY UPDATE identity=identity',[$identity]);
            $limit = one('SELECT attempts,TIMESTAMPDIFF(SECOND,last_attempt,NOW()) AS seconds FROM login_limits WHERE identity=? FOR UPDATE',[$identity]);
            if ($limit['attempts']>=5 && $limit['seconds']<900) return false;
            $account = q('SELECT u.* FROM users u JOIN companies c ON c.id=u.company_id WHERE u.email=? AND u.active=1 AND c.active=1 FOR UPDATE',[$email])->fetch();
            $valid = password_verify($password,$account['password_hash'] ?? '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2uheWG/igi.');
            if ($account && $valid && $account['totp_secret']) {
                if ($otp === '') return ['challenge'=>true];
                if (preg_match('/^[0-9a-f]{20}$/D',$otp)) {
                    $valid = q('UPDATE auth_recovery_codes SET used_at=NOW() WHERE user_id=? AND digest=? AND used_at IS NULL',[$account['id'],hash('sha256',$otp)])->rowCount() === 1;
                } else {
                    $step = otpStep(decodeMfa($account['totp_secret']),$otp,(int)$account['totp_step']);
                    $valid = $step !== null;
                    if ($valid) q('UPDATE users SET totp_step=? WHERE id=?',[$step,$account['id']]);
                }
            }
            if (!$account || !$valid) {
                q('UPDATE login_limits SET attempts=?,last_attempt=NOW() WHERE identity=?',[$limit['seconds']>=900 ? 1 : $limit['attempts']+1,$identity]);
                return false;
            }
            q('DELETE FROM login_limits WHERE identity=?',[$identity]);
            q('UPDATE users SET pin_failures=0 WHERE id=?',[$account['id']]);
            return $account;
        });
        if (!$user) fail('Identifiants incorrects ou accès temporairement bloqué.',401);
        if (!empty($user['challenge'])) response(['data'=>['mfa_required'=>true]]);
        session_regenerate_id(true);
        registerSession((int)$user['id']);
        $_SESSION = ['user'=>(int)$user['id'],'version'=>(int)$user['auth_version'],'csrf'=>bin2hex(random_bytes(32)),'seen'=>time(),'mfa_required'=>(bool)$user['mfa_required']];
        response(['data'=>['csrf'=>$_SESSION['csrf']]]);
    }

    if (empty($_SESSION['user']) || time()-($_SESSION['seen'] ?? 0)>1800) {
        $_SESSION = [];
        session_destroy();
        fail('Connectez-vous pour continuer.',401);
    }
    $user = q('SELECT u.id,u.company_id,u.email,u.display_name,u.role,u.auth_version,u.totp_secret IS NOT NULL AS mfa,u.mfa_required,u.pin_hash IS NOT NULL AS has_pin,c.name AS company_name,c.mfa_required_admin
        FROM users u JOIN companies c ON c.id=u.company_id WHERE u.id=? AND u.active=1 AND c.active=1',[$_SESSION['user']])->fetch();
    if (!$user || (int)$user['auth_version'] !== ($_SESSION['version'] ?? 0)) fail('Connectez-vous à nouveau.',401);
    unset($user['auth_version']);
    // L'obligation posée sur un compte s'applique à sa prochaine connexion, pour ne pas couper une vente en cours.
    $mfaSetupRequired = !$user['mfa'] && (($user['role']==='admin' && $user['mfa_required_admin'])
        || ($user['mfa_required'] && !empty($_SESSION['mfa_required'])));
    unset($user['mfa_required_admin'],$user['mfa_required'],$user['mfa']);
    $user['mfa_setup_required'] = $mfaSetupRequired;
    validateSession((int)$user['id']);
    $csrf = $_SESSION['csrf'];
    if ($method === 'POST' || $route === 'auth/me' || empty($_SERVER['HTTP_X_BACKGROUND'])) $_SESSION['seen'] = time();
    if ($method === 'POST' && !hash_equals($csrf,$_SERVER['HTTP_X_CSRF_TOKEN'] ?? '')) fail('Session de formulaire expirée.',403);
    if ($route === 'auth/logout' && $method === 'POST') {
        $_SESSION = [];
        q('UPDATE auth_sessions SET revoked_at=NOW() WHERE id=?',[sessionDigest()]);
        session_destroy();
        response(['data'=>['ok'=>true]]);
    }
    $company = (int)$user['company_id'];
    $sites = $user['role'] === 'admin' ? rows("SELECT id,name,NULL AS site_role FROM sites WHERE company_id=? ORDER BY id",[$company]) :
        rows('SELECT s.id,s.name,u.role AS site_role FROM sites s JOIN user_sites u ON u.site_id=s.id WHERE u.user_id=? AND s.company_id=? ORDER BY s.id',[$user['id'],$company]);
    if ($route === 'auth/lock' && $method === 'POST') {
        $_SESSION['locked'] = true;
        response(['data'=>['locked'=>true]]);
    }
    if ($route === 'auth/unlock' && $method === 'POST') response(['data'=>unlockWithPin($user,$data,$sites)]);
    $locked = !empty($_SESSION['locked']);
    if ($locked && $route !== 'auth/me') fail('Poste verrouillé. Saisissez votre code PIN.',423);
    if ($mfaSetupRequired && !in_array($route,['auth/me','auth/security'],true)) fail('Activez la double authentification dans « Mon profil » avant de continuer.',403);
    if ($route === 'auth/security' && in_array($method,['GET','POST'],true)) response(['data'=>securitySettings($method,$data,$user)]);
    session_write_close();
    $grants = rows('SELECT role,permission FROM role_permissions WHERE company_id=?',[$company]);
    $permissionsOf = fn(string $role) => array_values(array_column(array_filter($grants,fn($g)=>$g['role']===$role),'permission'));
    $siteAccess = [];
    foreach ($sites as $row) {
        $role = $user['role'] === 'admin' ? 'admin' : ($row['site_role'] ?: $user['role']);
        $siteAccess[(string)$row['id']] = ['role'=>$role,'permissions'=>$permissionsOf($role)];
    }
    $sites = array_map(fn($row)=>array_diff_key($row,['site_role'=>1]),$sites);
    $permissions = $permissionsOf($user['role']);
    if ($route === 'auth/me' && $method === 'GET') {
        $user['is_super_admin'] = isSuperAdmin($user);
        $preferences = userPreferences((int)$user['id']);
        if ($sites) {
            $ids = array_column($sites,'id');
            $placeholders = implode(',',array_fill(0,count($ids),'?'));
            $showPeriod = $user['role']==='admin'||in_array('accounting',$permissions,true);
            $periodColumn = $showPeriod ? "(SELECT title FROM gl_periods
                WHERE site_id=s.id AND starts_on<=CURDATE() AND ends_on>=CURDATE() AND closed_at IS NULL LIMIT 1)" : 'NULL';
            $details = array_column(rows("SELECT s.id,s.receipt_phone,s.pos_lock_minutes,$periodColumn AS fiscal_period
                FROM sites s WHERE s.id IN ($placeholders)",$ids),null,'id');
            $sites = array_map(fn($site) => $site + ($details[$site['id']]??[]),$sites);
        }
        $site_access = $siteAccess;
        response(['data'=>compact('user','sites','permissions','site_access','csrf','preferences','locked')]);
    }
    $siteId = filter_var($_SERVER['HTTP_X_SITE_ID'] ?? ($sites[0]['id'] ?? 0),FILTER_VALIDATE_INT);
    if (!in_array((int)$siteId,array_map('intval',array_column($sites,'id')),true)) fail('Établissement inaccessible.',403);
    $access = $siteAccess[(string)(int)$siteId];
    $GLOBALS['context'] = ['site'=>(int)$siteId,'user'=>(int)$user['id'],'role'=>$access['role'],'permissions'=>$access['permissions'],'company'=>$company];

    $screens = ['dashboard'=>null,'catalog'=>'catalog','stock'=>'stock','purchase'=>'purchase','pos'=>'pos',
        'bar'=>'bar','kitchen'=>'kitchen','cash'=>'cash','office'=>'master','admin'=>'admin'];
    if ($method === 'GET') {
        if ($route==='maintenance/download') maintenanceDownload();
        if (array_key_exists($route,$screens)) {
            if ($screens[$route]) need($screens[$route]);
            if ($route === 'dashboard' && $user['role'] !== 'admin' && !in_array('reports',$permissions,true)) response(['data'=>[]]);
            response(['data'=>screen($route)]);
        }
        $result = match($route) {
            'products' => (function () { need('catalog'); return screen('catalog')['products']; })(),
            'smart','smart/forecasts','smart/reorder-suggestions' => smart(),
            'reports','reports/sales' => reports(),
            'invoice' => invoiceView(),
            'purchase/receipt' => (function () {
                need('purchase');
                return purchaseReceiptRows(id($_GET,'id'))[0] ?? fail('Réception introuvable.',404);
            })(),
            'inventory' => campaignView(),
            'lots','expiry' => lotDirectory($route==='expiry'),
            'clients' => customerDirectory(),
            'locations' => siteDirectory(),
            'invoices' => (function () { need('cash'); return ['invoices'=>screen('cash')['invoices']]; })(),
            'users','roles' => (function () { need('admin'); return screen('admin'); })(),
            'audit' => auditView(),
            'catalog/prices' => priceHistory(),
            'catalog/lookup' => lookupCode(),
            'company' => companyView(),
            'exports' => (function () { need('catalog'); return ['products'=>screen('catalog')['products']]; })(),
            'accounting' => ledgerView(),
            'assets' => assetView(),
            'depot' => depotView(),
            'stock/ledger' => stockLedger(),
            'inventory/report' => campaignReport(),
            'cash/report' => cashReport(),
            'documents/numbering' => numberingCheck(),
            'settings' => settingsView(),
            'fiscal' => fiscalView(),
            'maintenance' => maintenanceView(),
            'auth/activity' => profileActivity($user),
            'waitstaff' => waitstaffView(),
            'pos/health' => (function () { need('pos'); return ['ready'=>true]; })(),
            'checkout/status' => (function () {
                need('pos');
                need('cash');
                $key = field($_GET,'key',36);
                $stored = q('SELECT response FROM requests WHERE user_id=? AND site_id=? AND request_key=?',
                    [actor(),site(),$key])->fetchColumn();
                return ['result'=>$stored ? json_decode($stored,true,32,JSON_THROW_ON_ERROR) : null];
            })(),
            'product-history' => transaction(fn()=>productHistory()),
            default => fail('Route inconnue.',404),
        };
        response(['data'=>$result]);
    }
    if ($method !== 'POST') fail('Méthode non autorisée.',405);

    $key = $_SERVER['HTTP_IDEMPOTENCY_KEY'] ?? '';
    if (!preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/D',$key)) fail('Clé de requête requise.');
    $fingerprint = hash('sha256',$route."\n".$body);
    $result = transaction(function () use ($route,$data,$key,$fingerprint) {
        if (in_array($route,['fiscal','maintenance'],true)) needSuperAdmin();
        maintenanceLock($route==='maintenance');
        $identity = [actor(),site(),$key];
        q('INSERT INTO requests(user_id,site_id,request_key,fingerprint) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE request_key=request_key',[...$identity,$fingerprint]);
        $stored = one('SELECT fingerprint,response FROM requests WHERE user_id=? AND site_id=? AND request_key=? FOR UPDATE',$identity);
        if (!hash_equals($stored['fingerprint'],$fingerprint)) fail('Cette clé a déjà servi pour une autre requête.',409);
        if ($stored['response'] !== null) return json_decode($stored['response'],true,32,JSON_THROW_ON_ERROR);
        $result = match ($route) {
            'master' => master($data),
            'catalog/import-kinshasa' => importKinshasaDrinks(),
            'catalog/manage' => catalogManage($data),
            'catalog/import' => catalogImport($data),
            'recipe' => recipe($data),
            'promotion' => promotion($data),
            'stock/movements' => stockAction($data),
            'stock/validate' => validateCount($data),
            'purchase' => purchase($data),
            'orders' => orderCreate($data),
            'orders/cancel' => cancelOrder($data),
            'reservations' => reservation($data),
            'tickets' => kds($data),
            'cash' => cashAction($data),
            'payments' => pay($data),
            'orders/refund' => refundOrder($data),
            'invoices/billing' => invoiceBilling($data),
            'checkout' => checkout($data),
            'credit/settle' => settleCredit($data),
            'rates' => (function () use ($data) {
                need('reports');
                $currency = choice($data,'currency',['CDF','EUR']);
                $rate = round(number($data,'rate',0.000001,10000000),6);
                $day = dateField($data,'day',true) ?? one('SELECT CURDATE() AS day')['day'];
                q('INSERT INTO exchange_rates VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE rate=?',[site(),$currency,$day,$rate,$rate]);
                audit('rate.save',$currency,['day'=>$day,'rate'=>$rate]);
                return ['saved'=>true];
            })(),
            'shifts' => shift($data),
            'inventory' => campaignAction($data),
            'accounting' => ledgerAction($data),
            'assets' => assetAction($data),
            'depot' => transferAction($data),
            'settings' => settingsSave($data),
            'fiscal' => fiscalAction($data),
            'maintenance' => maintenanceAction($data),
            'waitstaff' => waitstaffSave($data),
            'orders/waitstaff' => waitstaffAssign($data),
            'admin' => administration($data),
            default => fail('Route inconnue.',404),
        };
        q('UPDATE requests SET response=? WHERE user_id=? AND site_id=? AND request_key=?',[json_encode($result,JSON_THROW_ON_ERROR),...$identity]);
        return $result;
    });
    response(['data'=>$result]);
} catch (ApiError $e) {
    response(['error'=>$e->getMessage()],$e->status);
} catch (PDOException $e) {
    if ($e->getCode() === '23000') response(['error'=>'Doublon ou référence associée invalide.'],409);
    if (in_array($e->errorInfo[1] ?? 0,[1205,1213],true)) response(['error'=>'Opération concurrente. Réessayez.'],409);
    error_log($e->getMessage());
    response(['error'=>'Erreur de base de données.'],500);
} catch (Throwable $e) {
    error_log($e->getMessage());
    response(['error'=>'Erreur interne. Vérifiez la configuration et les journaux du serveur.'],500);
}
