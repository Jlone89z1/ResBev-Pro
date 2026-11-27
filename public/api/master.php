<?php
declare(strict_types=1);

function masterDefinitions(): array
{
    return [
        'warehouses'=>['stock',['name'=>'text','kind'=>['depot','bar','kitchen','room','office','other']]],
        'products'=>['catalog',['name'=>'text','category'=>'text','base_unit'=>'text','station'=>['bar','kitchen'],'min_stock'=>'money','lead_days'=>'integer','active'=>['0','1']]],
        'offers'=>['catalog',['product_id'=>'id','label'=>'text','factor'=>'positive','tax_pct'=>'tax','active'=>['0','1']]],
        'customers'=>['pos',['name'=>'text','phone'=>'optional','credit_limit'=>'money']],
        'dining_tables'=>['pos',['room'=>'text','name'=>'text','seats'=>'integer']],
        'suppliers'=>['purchase',['name'=>'text','contact'=>'optional','lead_days'=>'integer']],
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
            'optional' => field($d,$field,$field === 'phone' ? 60 : 190,true),
            'detail' => field($d,$field,500),
            'optional_date' => dateField($d,$field,true),
            'date' => dateField($d,$field),
            'integer' => id($d,$field),
            'id' => id($d,$field),
            'tax' => number($d,$field,0,100),
            'money' => number($d,$field),
            'positive' => number($d,$field,$field === 'factor' ? 0.001 : 0.01),
            default => choice($d + ['active'=>'1','kind'=>$table==='warehouses'?'depot':''],$field,$type),
        };
    }
    if ($table === 'products') {
        if (empty($d['id'])) {
            $record['sku'] = field($d,'sku',80,true) ?: 'ART-'.strtoupper(bin2hex(random_bytes(6)));
        }
        if (array_key_exists('supplier_barcode',$d)) {
            $barcode = strtoupper(field($d,'supplier_barcode',64,true));
            if ($barcode !== '' && (!preg_match('/^[A-Z0-9][A-Z0-9._-]*$/D',$barcode) || str_starts_with($barcode,'RB-'))) {
                fail('Code-barres fournisseur invalide. Le préfixe RB- est réservé aux étiquettes internes.');
            }
            if ($barcode !== '' && q('SELECT id FROM products WHERE supplier_barcode=? AND id<>?',[
                $barcode,empty($d['id']) ? 0 : id($d,'id'),
            ])->fetch()) fail('Ce code-barres fournisseur est déjà attribué.',409);
            $record['supplier_barcode'] = $barcode === '' ? null : $barcode;
        }
        if (array_key_exists('brand',$d)) $record['brand'] = field($d,'brand',100,true);
        if (array_key_exists('description',$d)) $record['description'] = field($d,'description',500,true);
    }
    if ($table === 'offers') {
        $record['price_cdf'] = isset($d['price_cdf']) && $d['price_cdf']!=='' ? round(number($d,'price_cdf',0.01,1000000000),2) : null;
        if ($record['price_cdf']===null) {
            $record['price'] = isset($d['price']) ? number($d,'price',0.01) : 0;
            if ($record['price']<=0) fail('Saisissez un prix CDF.');
        } else $record['price'] = 0;
    }
    if ($table !== 'products') $record['site_id'] = site();
    if ($table === 'customers' && !empty($d['id']) && $record['credit_limit'] < scoped('customers',id($d,'id'),true)['balance']) fail('Le plafond doit couvrir le solde actuel.',409);
    if ($table === 'offers' && $record['factor'] > 100000) fail('Facteur de conversion trop élevé.');
    if ($table === 'products' && $record['lead_days'] > 365) fail('Délai maximal de 365 jours.');
    if ($table === 'suppliers' && $record['lead_days'] > 365) fail('Délai maximal de 365 jours.');
    if ($table === 'dining_tables' && $record['seats'] > 1000) fail('Nombre de places trop élevé.');
    $key = empty($d['id']) ? 0 : id($d,'id');
    if ($key) {
        if ($table === 'products') {
            $original = one('SELECT id,base_unit FROM products WHERE id=? FOR UPDATE',[$key]);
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
    one('SELECT id FROM products WHERE id=? FOR UPDATE',[$product]);
    $ingredient = id($d,'ingredient_id');
    if ($product === $ingredient) fail('Recette circulaire.');
    one('SELECT id FROM products WHERE id=?',[$ingredient]);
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
    $action = choice($d,'action',['site','user','role','stock_policy','assign','unassign','user_status','reset','user_edit','revoke_sessions','reset_mfa','create_role','delete_role']);
    $key = site();
    if ($action === 'site') {
        $key = insert('INSERT INTO sites(name) VALUES(?)',[field($d,'name')]);
        q("INSERT INTO warehouses(site_id,name) VALUES(?,'Dépôt principal')",[$key]);
    }
    if ($action === 'stock_policy') {
        q('UPDATE sites SET allow_negative=?,settings_revision=settings_revision+1 WHERE id=?',[(int)choice($d,'allow_negative',['0','1']),site()]);
    }
    if ($action === 'user') {
        $email = strtolower(field($d,'email',190));
        if (!filter_var($email,FILTER_VALIDATE_EMAIL)) fail('Adresse e-mail invalide.');
        $role = one('SELECT code FROM role_directory WHERE code=? FOR UPDATE',[field($d,'role',30)])['code'];
        $password = field($d,'password',72);
        if (strlen($password)<12) fail('Mot de passe de 12 caractères minimum.');
        $key = insert('INSERT INTO users(email,password_hash,role) VALUES(?,?,?)',[$email,password_hash($password,PASSWORD_DEFAULT),$role]);
        q('INSERT INTO user_sites VALUES(?,?)',[$key,site()]);
    }
    if (in_array($action,['create_role','delete_role'],true)) {
        $code = field($d,'code',30);
        if (!preg_match('/^[a-z][a-z0-9_]{1,29}$/D',$code) || $code === 'admin') fail('Code de rôle réservé ou invalide.');
        if ($action === 'create_role') q('INSERT INTO role_directory(code,label) VALUES(?,?)',[$code,field($d,'label',100)]);
        else {
            $role = one('SELECT * FROM role_directory WHERE code=? FOR UPDATE',[$code]);
            if ($role['builtin'] || q('SELECT id FROM users WHERE role=? LIMIT 1 FOR UPDATE',[$code])->fetch()) fail('Ce rôle est intégré ou affecté à un compte.',409);
            q('DELETE FROM role_permissions WHERE role=?',[$code]);
            q('DELETE FROM role_directory WHERE code=?',[$code]);
        }
        audit('admin.'.$action,$code);
        return ['code'=>$code];
    }
    if (in_array($action,['assign','unassign','user_status','reset','user_edit','revoke_sessions','reset_mfa'],true)) {
        $key = id($d,'user_id');
        one("SELECT id FROM users WHERE id=? AND role<>'admin' FOR UPDATE",[$key]);
        if ($action === 'assign') q('INSERT IGNORE INTO user_sites VALUES(?,?)',[$key,site()]);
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
            $role = one('SELECT code FROM role_directory WHERE code=? FOR UPDATE',[field($d,'role',30)])['code'];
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
    if ($action === 'role') {
        $role = one('SELECT code FROM role_directory WHERE code=? FOR UPDATE',[field($d,'role',30)])['code'];
        $permission = choice($d,'permission',['catalog','stock','stock.validate','purchase','pos','cancel','kitchen','bar','cash','reports','master','accounting','settings','waitstaff']);
        if (choice($d,'enabled',['0','1']) === '1') q('INSERT IGNORE INTO role_permissions VALUES(?,?)',[$role,$permission]);
        else q('DELETE FROM role_permissions WHERE role=? AND permission=?',[$role,$permission]);
        audit('admin.role',(string)$key,['role'=>$role,'permission'=>$permission,'enabled'=>$d['enabled']]);
        return ['id'=>$key];
    }
    audit('admin.'.$action,(string)$key,$action === 'user_status' ? ['active'=>$d['active']] : []);
    return ['id'=>$key];
}
