<?php
declare(strict_types=1);

function masterDefinitions(): array
{
    return [
        'warehouses'=>['stock',['name'=>'text','kind'=>['depot','bar','kitchen','room','office','other'],'active'=>['0','1']]],
        'products'=>['catalog',['name'=>'text','category'=>'text','base_unit'=>'text','station'=>['bar','kitchen'],'min_stock'=>'money','lead_days'=>'integer','active'=>['0','1']]],
        'offers'=>['catalog',['product_id'=>'id','label'=>'text','factor'=>'positive','tax_pct'=>'tax','active'=>['0','1']]],
        'customers'=>['pos',['name'=>'text','phone'=>'optional','credit_limit'=>'money']],
        'dining_tables'=>['pos',['room'=>'text','name'=>'text','seats'=>'integer']],
        'suppliers'=>['purchase',['name'=>'text','contact'=>'optional','lead_days'=>'integer','phone'=>'optional','email'=>'optional','address'=>'optional',
            'nif'=>'optional','rccm'=>'optional','payment_days'=>'count','currency'=>['CDF','USD'],'active'=>['0','1']]],
        'expenses'=>['master',['label'=>'text','category'=>'text','amount'=>'positive','incurred_on'=>'date']],
        'employees'=>['master',['name'=>'text','position'=>'text','contract'=>'text']],
        'operations'=>['master',['kind'=>['delivery','event','equipment','message','returnable','supplier_invoice','supplier_payment','attendance','waste','open_bottle','review'],'label'=>'text','detail'=>'detail','status'=>['open','progress','closed'],'due_on'=>'optional_date']],
    ];
}

function master(array $d): array
{
    $definitions = masterDefinitions();
    $table = choice($d,'table',array_keys($definitions));
    [$permission,$fields] = $definitions[$table];
    need($permission);
    $record = [];
    foreach ($fields as $field => $type) {
        $record[$field] = match ($type) {
            'text' => field($d,$field,match($field){'name','label'=> $table === 'offers' ? 100 : ($table === 'warehouses' ? 120 : ($table === 'dining_tables' ? 90 : 150)), 'base_unit'=>30, 'phone'=>60, 'room'=>90,'position'=>100,default=>80}),
            'optional' => field($d,$field,match($field){'phone','nif','rccm'=>60,default=>190},true),
            'count' => ($d[$field] ?? '') === '' ? 0 : (int)number($d,$field,0,3650),
            'detail' => field($d,$field,500),
            'optional_date' => dateField($d,$field,true),
            'date' => dateField($d,$field),
            'integer' => id($d,$field),
            'id' => id($d,$field),
            'tax' => number($d,$field,0,100),
            'money' => number($d,$field),
            'positive' => number($d,$field,$field === 'factor' ? 0.001 : 0.01),
            default => choice($d + ['active'=>'1','currency'=>'CDF','kind'=>$table==='warehouses'?'depot':''],$field,$type),
        };
    }
    if ($table === 'warehouses' && $record['active'] === '0' && !empty($d['id'])) assertWarehouseCanClose(id($d,'id'));
    if ($table === 'products') {
        if (empty($d['id'])) {
            $record['sku'] = field($d,'sku',80,true) ?: 'ART-'.strtoupper(bin2hex(random_bytes(6)));
        }
        if (array_key_exists('supplier_barcode',$d)) {
            $barcode = strtoupper(field($d,'supplier_barcode',64,true));
            if ($barcode !== '' && (!preg_match('/^[A-Z0-9][A-Z0-9._-]*$/D',$barcode) || str_starts_with($barcode,'RB-'))) {
                fail('Code-barres fournisseur invalide. Le préfixe RB- est réservé aux étiquettes internes.');
            }
            if ($barcode !== '') assertBarcodeFree($barcode,empty($d['id']) ? 0 : id($d,'id'));
            $record['supplier_barcode'] = $barcode === '' ? null : $barcode;
        }
        if (array_key_exists('brand',$d)) $record['brand'] = field($d,'brand',100,true);
        if (array_key_exists('description',$d)) $record['description'] = field($d,'description',500,true);
        $record['base_unit'] = unitCode($record['base_unit']);
        if (array_key_exists('volume_ml',$d)) $record['volume_ml'] = ($d['volume_ml'] ?? '') === '' ? null : (int)number($d,'volume_ml',1,100000);
        if (array_key_exists('abv_pct',$d)) $record['abv_pct'] = ($d['abv_pct'] ?? '') === '' ? null : round(number($d,'abv_pct',0,100),2);
        if (array_key_exists('tracks_expiry',$d)) $record['tracks_expiry'] = (int)choice($d,'tracks_expiry',['0','1']);
    }
    if ($table === 'offers') {
        $record['price_cdf'] = isset($d['price_cdf']) && $d['price_cdf']!=='' ? round(number($d,'price_cdf',0.01,1000000000),2) : null;
        if ($record['price_cdf']===null) {
            $record['price'] = isset($d['price']) ? number($d,'price',0.01) : 0;
            if ($record['price']<=0) fail('Saisissez un prix CDF.');
        } else $record['price'] = 0;
    }
    if ($table !== 'products') $record['site_id'] = site();
    elseif (empty($d['id'])) $record['company_id'] = company();
    if ($table === 'offers') product($record['product_id']);
    if ($table === 'customers' && !empty($d['id']) && $record['credit_limit'] < scoped('customers',id($d,'id'),true)['balance']) fail('Le plafond doit couvrir le solde actuel.',409);
    if ($table === 'offers' && $record['factor'] > 100000) fail('Facteur de conversion trop élevé.');
    if ($table === 'products' && $record['lead_days'] > 365) fail('Délai maximal de 365 jours.');
    if ($table === 'suppliers' && $record['lead_days'] > 365) fail('Délai maximal de 365 jours.');
    if ($table === 'dining_tables' && $record['seats'] > 1000) fail('Nombre de places trop élevé.');
    $key = empty($d['id']) ? 0 : id($d,'id');
    if ($key) {
        if ($table === 'products') {
            $original = product($key,'',true);
            if ($original['base_unit'] !== $record['base_unit']) {
                $used = q('SELECT product_id FROM stock_levels WHERE product_id=? LIMIT 1',[$key])->fetch()
                    || q('SELECT product_id FROM offers WHERE product_id=? LIMIT 1',[$key])->fetch()
                    || q('SELECT product_id FROM recipe_items WHERE ingredient_id=? LIMIT 1',[$key])->fetch();
                if ($used) fail('L’unité d’un produit utilisé est verrouillée. Créez une nouvelle fiche.',409);
            }
        }
        else scoped($table,$key,true);
        if ($table === 'expenses' && q('SELECT id FROM gl_entries WHERE site_id=? AND source=?',[site(),'expense:'.$key])->fetch()) {
            fail('Dépense comptabilisée : utilisez la contrepassation et saisissez une nouvelle dépense.',409);
        }
        if ($table === 'offers') {
            $original = scoped('offers',$key);
            if ((int)$original['product_id'] !== $record['product_id']) fail('Créez un nouveau conditionnement pour un autre produit.');
        }
        $assignments = implode(',',array_map(static fn($key)=>"$key=?",array_keys($record)));
        q("UPDATE $table SET $assignments WHERE id=?", [...array_values($record),$key]);
    } else {
        $columns = implode(',',array_keys($record));
        $markers = implode(',',array_fill(0,count($record),'?'));
        $key = insert("INSERT INTO $table($columns) VALUES($markers)",array_values($record));
    }
    if ($table === 'offers') recordOfferPrice($key);
    if ($table === 'products' && ($d['initial_price_cdf'] ?? '') !== '') {
        if (!empty($d['id'])) fail('Utilisez Formats et tarifs du site pour une fiche existante.');
        master(['table'=>'offers','product_id'=>$key,'label'=>field($d,'initial_format',100,true) ?: $record['base_unit'],
            'factor'=>1,'price_cdf'=>$d['initial_price_cdf'],'tax_pct'=>$d['initial_tax_pct'] ?? 0,'active'=>'1']);
    }
    audit('master.'.$table,(string)$key);
    return ['id'=>$key];
}

function recipe(array $d): array
{
    need('catalog');
    $product = id($d,'product_id');
    product($product,'',true);
    $ingredient = id($d,'ingredient_id');
    if ($product === $ingredient) fail('Recette circulaire.');
    product($ingredient);
    $qty = round(number($d,'qty',0,100000),3);
    if ($qty == 0) q('DELETE FROM recipe_items WHERE product_id=? AND ingredient_id=?',[$product,$ingredient]);
    else q('INSERT INTO recipe_items VALUES(?,?,?) ON DUPLICATE KEY UPDATE quantity=?',[$product,$ingredient,$qty,$qty]);
    audit('recipe.save',(string)$product,['ingredient'=>$ingredient,'qty'=>$qty]);
    return ['saved'=>true];
}

function promotion(array $d): array
{
    need('catalog');
    $offer = scoped('offers',id($d,'offer_id'),true);
    $start = dateField($d,'starts_at',false,true);
    $end = dateField($d,'ends_at',false,true);
    if ($end <= $start) fail('La fin doit suivre le début.');
    $id = insert('INSERT INTO promotions(offer_id,price,starts_at,ends_at,price_cdf) VALUES(?,?,?,?,?)',[
        $offer['id'],isset($d['price_cdf'])?0:number($d,'price',0.01),$start,$end,isset($d['price_cdf'])?round(number($d,'price_cdf',0.01,1000000000),2):null,
    ]);
    audit('promotion.create',(string)$id);
    return ['id'=>$id];
}

function reservation(array $d): array
{
    need('pos');
    if (!empty($d['id'])) {
        $r = one('SELECT r.id FROM reservations r JOIN dining_tables t ON t.id=r.table_id WHERE r.id=? AND t.site_id=?',[id($d,'id'),site()]);
        $state = choice($d,'status',['seated','cancelled','no_show']);
        if (!q("UPDATE reservations SET status=? WHERE id=? AND status='confirmed'",[$state,$r['id']])->rowCount()) fail('Réservation déjà traitée.',409);
        $key = $r['id'];
    } else {
        $table = scoped('dining_tables',id($d,'table_id'),true);
        $start = dateField($d,'starts_at',false,true);
        $end = dateField($d,'ends_at',false,true);
        $guests = id($d,'guests');
        if ($end <= $start || $guests > $table['seats']) fail('Vérifiez la plage horaire et les places.');
        $overlap = q("SELECT id FROM reservations WHERE table_id=? AND status IN ('confirmed','seated') AND starts_at<? AND ends_at>? LIMIT 1 FOR UPDATE",
            [$table['id'],$end,$start])->fetch();
        if ($overlap) fail('Cette table est déjà réservée sur ce créneau.',409);
        $key = insert('INSERT INTO reservations(table_id,guest,starts_at,ends_at,guests) VALUES(?,?,?,?,?)',[
            $table['id'],field($d,'guest'),$start,$end,$guests,
        ]);
    }
    audit('reservation.save',(string)$key);
    return ['id'=>$key];
}

function shift(array $d): array
{
    need('master');
    $employee = scoped('employees',id($d,'employee_id'),true);
    $start = dateField($d,'starts_at',false,true);
    $end = dateField($d,'ends_at',false,true);
    if ($end <= $start) fail('Fin de service invalide.');
    if (q('SELECT id FROM shifts WHERE employee_id=? AND starts_at<? AND ends_at>? LIMIT 1 FOR UPDATE',[$employee['id'],$end,$start])->fetch()) {
        fail('Ce planning chevauche un autre service.',409);
    }
    $id = insert('INSERT INTO shifts(employee_id,starts_at,ends_at) VALUES(?,?,?)',[$employee['id'],$start,$end]);
    audit('shift.create',(string)$id);
    return ['id'=>$id];
}

function administration(array $d): array
{
    need('admin');
    $action = choice($d,'action',['site','user','role','stock_policy','assign','unassign','user_status','reset','user_edit','revoke_sessions','reset_mfa','mfa_policy','create_role','delete_role','site_role','company']);
    $key = site();
    if ($action === 'site') {
        $name = field($d,'name');
        if (q('SELECT id FROM sites WHERE company_id=? AND name=?',[company(),$name])->fetch()) fail('Un établissement porte déjà ce nom.',409);
        $key = insert('INSERT INTO sites(company_id,name) VALUES(?,?)',[company(),$name]);
        q("INSERT INTO warehouses(site_id,name) VALUES(?,'Dépôt principal')",[$key]);
    }
    if ($action === 'stock_policy') {
        q('UPDATE sites SET allow_negative=?,settings_revision=settings_revision+1 WHERE id=?',[(int)choice($d,'allow_negative',['0','1']),site()]);
    }
    if ($action === 'user') {
        $email = strtolower(field($d,'email',190));
        if (!filter_var($email,FILTER_VALIDATE_EMAIL)) fail('Adresse e-mail invalide.');
        $role = companyRole(field($d,'role',30));
        $password = field($d,'password',72);
        if (strlen($password)<12) fail('Mot de passe de 12 caractères minimum.');
        if (q('SELECT id FROM users WHERE email=?',[$email])->fetch()) fail('Cette adresse e-mail est déjà utilisée.',409);
        $mfaRequired = ($d['mfa_required'] ?? '') === '' ? 0 : (int)choice($d,'mfa_required',['0','1']);
        if ($mfaRequired) mfaKey();
        $key = insert('INSERT INTO users(company_id,email,password_hash,role,mfa_required) VALUES(?,?,?,?,?)',[company(),$email,password_hash($password,PASSWORD_DEFAULT),$role,$mfaRequired]);
        q('INSERT INTO user_sites(user_id,site_id) VALUES(?,?)',[$key,site()]);
    }
    if (in_array($action,['create_role','delete_role'],true)) {
        $code = field($d,'code',30);
        if (!preg_match('/^[a-z][a-z0-9_]{1,29}$/D',$code) || $code === 'admin') fail('Code de rôle réservé ou invalide.');
        if ($action === 'create_role') {
            if (q('SELECT code FROM role_directory WHERE company_id=? AND code=?',[company(),$code])->fetch()) fail('Ce code de rôle existe déjà.',409);
            q('INSERT INTO role_directory(company_id,code,label) VALUES(?,?,?)',[company(),$code,field($d,'label',100)]);
        }
        else {
            $role = one('SELECT * FROM role_directory WHERE company_id=? AND code=? FOR UPDATE',[company(),$code]);
            $used = q('SELECT id FROM users WHERE company_id=? AND role=? LIMIT 1 FOR UPDATE',[company(),$code])->fetch()
                || q('SELECT us.user_id FROM user_sites us JOIN users u ON u.id=us.user_id WHERE u.company_id=? AND us.role=? LIMIT 1',[company(),$code])->fetch();
            if ($role['builtin'] || $used) fail('Ce rôle est intégré ou affecté à un compte.',409);
            q('DELETE FROM role_permissions WHERE company_id=? AND role=?',[company(),$code]);
            q('DELETE FROM role_directory WHERE company_id=? AND code=?',[company(),$code]);
        }
        audit('admin.'.$action,$code);
        return ['code'=>$code];
    }
    if (in_array($action,['assign','unassign','user_status','reset','user_edit','revoke_sessions','reset_mfa','mfa_policy','site_role'],true)) {
        $key = id($d,'user_id');
        one("SELECT id FROM users WHERE id=? AND company_id=? AND role<>'admin' FOR UPDATE",[$key,company()]);
        if ($action === 'site_role') {
            one('SELECT user_id FROM user_sites WHERE user_id=? AND site_id=? FOR UPDATE',[$key,site()]);
            $siteRole = field($d,'role',30,true);
            $siteRole = $siteRole === '' ? null : companyRole($siteRole);
            q('UPDATE user_sites SET role=? WHERE user_id=? AND site_id=?',[$siteRole,$key,site()]);
            audit('admin.site_role',(string)$key,['role'=>$siteRole]);
            return ['id'=>$key];
        }
        if ($action === 'mfa_policy') {
            $required = (int)choice($d,'required',['0','1']);
            if ($required) mfaKey(); // Refuse d'exiger ce que le serveur ne peut pas activer.
            q('UPDATE users SET mfa_required=? WHERE id=?',[$required,$key]);
            audit('admin.mfa_policy',(string)$key,['required'=>$required]);
            return ['id'=>$key];
        }
        if ($action === 'assign') q('INSERT IGNORE INTO user_sites(user_id,site_id) VALUES(?,?)',[$key,site()]);
        if ($action === 'user_status') q('UPDATE users SET active=? WHERE id=?',[(int)choice($d,'active',['0','1']),$key]);
        if ($action === 'unassign') q('DELETE FROM user_sites WHERE user_id=? AND site_id=?',[$key,site()]);
        if ($action === 'revoke_sessions') revokeSessions($key);
        if ($action === 'reset_mfa') {
            q('UPDATE users SET totp_secret=NULL,totp_step=-1,auth_version=auth_version+1 WHERE id=?',[$key]);
            q('DELETE FROM auth_recovery_codes WHERE user_id=?',[$key]);
            revokeSessions($key);
        }
        if ($action === 'user_edit') {
            $email = strtolower(field($d,'email',190));
            if (!filter_var($email,FILTER_VALIDATE_EMAIL)) fail('Adresse e-mail invalide.');
            $role = companyRole(field($d,'role',30));
            if (q('SELECT id FROM users WHERE email=? AND id<>?',[$email,$key])->fetch()) fail('Cette adresse e-mail est déjà utilisée.',409);
            q('UPDATE users SET email=?,display_name=?,role=?,auth_version=auth_version+1 WHERE id=?',[
                $email,field($d,'display_name',150,true),$role,$key,
            ]);
            revokeSessions($key);
        }
        if ($action === 'user_status' && $d['active']==='0') revokeSessions($key);
        if ($action === 'reset') {
            $password = field($d,'password',72);
            if (strlen($password)<12) fail('Mot de passe de 12 caractères minimum.');
            q('UPDATE users SET password_hash=?,auth_version=auth_version+1 WHERE id=?',[password_hash($password,PASSWORD_DEFAULT),$key]);
            revokeSessions($key);
        }
    }
    if ($action === 'company') return companySave($d);
    if ($action === 'role') {
        $role = companyRole(field($d,'role',30));
        $permission = choice($d,'permission',['catalog','stock','stock.validate','purchase','pos','cancel','kitchen','bar','cash','reports','master','accounting','settings','waitstaff']);
        if (choice($d,'enabled',['0','1']) === '1') q('INSERT IGNORE INTO role_permissions(company_id,role,permission) VALUES(?,?,?)',[company(),$role,$permission]);
        else q('DELETE FROM role_permissions WHERE company_id=? AND role=? AND permission=?',[company(),$role,$permission]);
        audit('admin.role',(string)$key,['role'=>$role,'permission'=>$permission,'enabled'=>$d['enabled']]);
        return ['id'=>$key];
    }
    audit('admin.'.$action,(string)$key,$action === 'user_status' ? ['active'=>$d['active']] : []);
    return ['id'=>$key];
}

function companyRole(string $code): string
{
    if ($code === 'admin') fail('Le rôle administrateur ne s’attribue pas depuis cet écran.');
    return one('SELECT code FROM role_directory WHERE company_id=? AND code=? FOR UPDATE',[company(),$code])['code'];
}

function companyView(): array
{
    need('admin');
    return ['company'=>one('SELECT * FROM companies WHERE id=?',[company()]),
        'sites'=>rows('SELECT id,name,pos_lock_minutes FROM sites WHERE company_id=? ORDER BY id',[company()])];
}

function companySave(array $d): array
{
    need('admin');
    $current = one('SELECT settings_revision FROM companies WHERE id=? FOR UPDATE',[company()]);
    if ((string)$current['settings_revision'] !== (string)($d['settings_revision'] ?? '')) {
        fail('La fiche entreprise a changé. Rouvrez cette page pour charger la dernière version.',409);
    }
    $email = strtolower(field($d,'email',190,true));
    if ($email !== '' && !filter_var($email,FILTER_VALIDATE_EMAIL)) fail('Adresse e-mail invalide.');
    $mfa = choice($d,'mfa_required_admin',['0','1']);
    if ($mfa === '1' && !q('SELECT totp_secret FROM users WHERE id=?',[actor()])->fetchColumn()) {
        fail('Activez d’abord votre propre double authentification avant de l’imposer aux administrateurs.',409);
    }
    q('UPDATE companies SET name=?,legal_name=?,rccm=?,id_nat=?,nif=?,address=?,phone=?,email=?,mfa_required_admin=?,settings_revision=settings_revision+1 WHERE id=?',[
        field($d,'name'),field($d,'legal_name',190,true),field($d,'rccm',60,true),field($d,'id_nat',60,true),field($d,'nif',60,true),
        field($d,'address',190,true),field($d,'phone',60,true),$email,(int)$mfa,company(),
    ]);
    audit('company.save',(string)company(),['revision'=>(int)$current['settings_revision']+1,'mfa_required_admin'=>$mfa]);
    return ['saved'=>true];
}
