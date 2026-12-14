<?php
declare(strict_types=1);

// Phase 3 lot B : unités, conditionnements, codes-barres, historique des tarifs, fournisseurs par article, import CSV.

function companyUnits(): array
{
    return rows('SELECT code,label,kind FROM units WHERE company_id=? ORDER BY kind,label',[company()]);
}

function unitCode(string $code): string
{
    $row = q('SELECT code FROM units WHERE company_id=? AND code=?',[company(),$code])->fetch();
    if (!$row) fail("Unité inconnue ($code). Ajoutez-la dans Produits → Unités de mesure.");
    return $row['code'];
}

function companyPackagings(): array
{
    return rows('SELECT k.*,p.name AS product,p.base_unit FROM product_packagings k JOIN products p ON p.id=k.product_id
        WHERE p.company_id=? ORDER BY p.name,k.factor',[company()]);
}

/** Un code-barres ne peut désigner qu'un seul article ou conditionnement dans l'entreprise. */
function assertBarcodeFree(string $code, int $product = 0, int $packaging = 0): void
{
    if (str_starts_with($code,'RB-')) fail('Le préfixe RB- est réservé aux étiquettes internes.');
    if (!preg_match('/^[A-Z0-9][A-Z0-9._-]*$/D',$code)) fail('Code-barres invalide : lettres majuscules, chiffres, point, tiret ou souligné.');
    $onProduct = q('SELECT id FROM products WHERE company_id=? AND supplier_barcode=? AND id<>? LIMIT 1 FOR UPDATE',[company(),$code,$product])->fetch();
    $onPackaging = q('SELECT k.id FROM product_packagings k JOIN products p ON p.id=k.product_id
        WHERE p.company_id=? AND k.barcode=? AND k.id<>? LIMIT 1 FOR UPDATE',[company(),$code,$packaging])->fetch();
    if ($onProduct || $onPackaging) fail('Ce code-barres est déjà attribué à un autre article ou conditionnement.',409);
}

function recordOfferPrice(int $offer): void
{
    $current = one('SELECT price,price_cdf,tax_pct,active FROM offers WHERE id=?',[$offer]);
    $last = q('SELECT price,price_cdf,tax_pct,active FROM offer_price_history WHERE offer_id=? ORDER BY id DESC LIMIT 1',[$offer])->fetch();
    $same = $last && (string)$last['price']===(string)$current['price'] && (string)$last['price_cdf']===(string)$current['price_cdf']
        && (string)$last['tax_pct']===(string)$current['tax_pct'] && (int)$last['active']===(int)$current['active'];
    if ($same) return;
    q('INSERT INTO offer_price_history(offer_id,price,price_cdf,tax_pct,active,changed_by) VALUES(?,?,?,?,?,?)',[
        $offer,$current['price'],$current['price_cdf'],$current['tax_pct'],(int)$current['active'],actor(),
    ]);
}

function priceHistory(): array
{
    need('catalog');
    $offer = scoped('offers',id($_GET,'offer_id'));
    return ['offer'=>$offer + ['name'=>product((int)$offer['product_id'])['name']],
        'history'=>rows('SELECT h.id,h.price,h.price_cdf,h.tax_pct,h.active,h.changed_at,COALESCE(u.email,\'Reprise 1.7\') AS email
            FROM offer_price_history h LEFT JOIN users u ON u.id=h.changed_by WHERE h.offer_id=? ORDER BY h.id DESC LIMIT 200',[$offer['id']])];
}

/** Recherche d'un code scanné : code interne, étiquette RB-, code fournisseur ou code d'un conditionnement. */
function lookupCode(): array
{
    $ctx = context();
    if ($ctx['role'] !== 'admin' && !array_intersect(['catalog','stock','purchase','pos'],$ctx['permissions'])) fail('Action réservée à un rôle autorisé.',403);
    $code = strtoupper(field($_GET,'code',80));
    $packaging = q('SELECT k.* FROM product_packagings k JOIN products p ON p.id=k.product_id WHERE p.company_id=? AND k.barcode=? AND k.active=1',[company(),$code])->fetch();
    if ($packaging) return ['product'=>product((int)$packaging['product_id']),'packaging'=>$packaging,'factor'=>(float)$packaging['factor']];
    $internal = preg_match('/^RB-(\d{1,10})$/D',$code,$m) ? (int)$m[1] : 0;
    $row = q('SELECT * FROM products WHERE company_id=? AND (id=? OR UPPER(sku)=? OR supplier_barcode=?) ORDER BY id=? DESC LIMIT 1',[company(),$internal,$code,$code,$internal])->fetch();
    if (!$row) fail('Aucun article ne correspond à ce code.',404);
    return ['product'=>$row,'packaging'=>null,'factor'=>1.0];
}

function catalogManage(array $d): array
{
    $action = choice($d,'action',['unit','packaging','supplier_product','supplier_product_delete']);
    if ($action === 'unit') {
        need('catalog');
        $code = mb_strtolower(field($d,'code',30));
        if (!preg_match('/^[\p{Ll}0-9][\p{Ll}0-9 .\/-]{0,29}$/uD',$code)) fail('Code d’unité invalide (minuscules, chiffres, espace, point, tiret).');
        if (q('SELECT code FROM units WHERE company_id=? AND code=?',[company(),$code])->fetch()) fail('Cette unité existe déjà.',409);
        q('INSERT INTO units(company_id,code,label,kind) VALUES(?,?,?,?)',[company(),$code,field($d,'label',60),choice($d,'kind',['count','volume','weight'])]);
        audit('catalog.unit',$code);
        return ['code'=>$code];
    }
    if ($action === 'packaging') {
        need('catalog');
        $product = product(id($d,'product_id'),'',true);
        $key = empty($d['id']) ? 0 : id($d,'id');
        if ($key) {
            $current = one('SELECT * FROM product_packagings WHERE id=? FOR UPDATE',[$key]);
            if ((int)$current['product_id'] !== (int)$product['id']) fail('Ce conditionnement appartient à un autre article.');
        }
        $label = field($d,'label',60);
        $factor = round(number($d,'factor',0.001,100000),3);
        if ($key && (float)$current['factor'] !== $factor && q('SELECT id FROM purchase_lines WHERE packaging_id=? LIMIT 1',[$key])->fetch()) {
            fail('Ce conditionnement figure déjà sur des bons d’achat : créez-en un nouveau au lieu de changer sa contenance.',409);
        }
        $barcode = strtoupper(field($d,'barcode',64,true));
        if ($barcode !== '') assertBarcodeFree($barcode,0,$key);
        if (q('SELECT id FROM product_packagings WHERE product_id=? AND label=? AND id<>?',[$product['id'],$label,$key])->fetch()) fail('Ce nom de conditionnement existe déjà pour cet article.',409);
        $values = [$label,$factor,$barcode === '' ? null : $barcode,(int)choice($d+['for_purchase'=>'1'],'for_purchase',['0','1']),(int)choice($d+['active'=>'1'],'active',['0','1'])];
        if ($key) q('UPDATE product_packagings SET label=?,factor=?,barcode=?,for_purchase=?,active=? WHERE id=?',[...$values,$key]);
        else $key = insert('INSERT INTO product_packagings(label,factor,barcode,for_purchase,active,product_id) VALUES(?,?,?,?,?,?)',[...$values,$product['id']]);
        audit('catalog.packaging',(string)$key,['product_id'=>(int)$product['id'],'factor'=>$factor]);
        return ['id'=>$key];
    }
    need('purchase');
    $supplier = scoped('suppliers',id($d,'supplier_id'),true);
    $product = product(id($d,'product_id'));
    if ($action === 'supplier_product_delete') {
        q('DELETE FROM product_suppliers WHERE supplier_id=? AND product_id=?',[$supplier['id'],$product['id']]);
        audit('supplier.product_delete',(string)$supplier['id'],['product_id'=>(int)$product['id']]);
        return ['deleted'=>true];
    }
    $packaging = empty($d['packaging_id']) ? null : one('SELECT id FROM product_packagings WHERE id=? AND product_id=?',[id($d,'packaging_id'),$product['id']])['id'];
    $preferred = (int)choice($d+['preferred'=>'0'],'preferred',['0','1']);
    if ($preferred) q('UPDATE product_suppliers ps JOIN suppliers s ON s.id=ps.supplier_id SET ps.preferred=0 WHERE ps.product_id=? AND s.site_id=?',[$product['id'],site()]);
    q('INSERT INTO product_suppliers(supplier_id,product_id,supplier_ref,packaging_id,preferred) VALUES(?,?,?,?,?)
        ON DUPLICATE KEY UPDATE supplier_ref=VALUES(supplier_ref),packaging_id=VALUES(packaging_id),preferred=VALUES(preferred)',[
        $supplier['id'],$product['id'],field($d,'supplier_ref',80,true),$packaging,$preferred,
    ]);
    audit('supplier.product',(string)$supplier['id'],['product_id'=>(int)$product['id']]);
    return ['saved'=>true];
}

function supplierProducts(): array
{
    return rows('SELECT ps.*,s.name AS supplier,p.name AS product,p.base_unit,k.label AS packaging,k.factor
        FROM product_suppliers ps JOIN suppliers s ON s.id=ps.supplier_id JOIN products p ON p.id=ps.product_id
        LEFT JOIN product_packagings k ON k.id=ps.packaging_id WHERE s.site_id=? ORDER BY s.name,p.name',[site()]);
}

/** Convertit une ligne d'achat saisie par conditionnement en unité de base. */
function purchaseLineQuantity(array $line, array $product): array
{
    if (empty($line['packaging_id'])) {
        return ['qty'=>round(number($line,'qty',0.001,1000000),3),'cost'=>number($line,'cost'),'packaging_id'=>null,'packaging_qty'=>null];
    }
    $packaging = one('SELECT * FROM product_packagings WHERE id=? AND product_id=? AND active=1',[id($line,'packaging_id'),$product['id']]);
    $count = round(number($line,'packaging_qty',0.001,1000000),3);
    $qty = round($count*(float)$packaging['factor'],3);
    if ($qty > 1000000) fail('Quantité trop élevée.');
    return ['qty'=>$qty,'cost'=>round(number($line,'cost')/(float)$packaging['factor'],6),'packaging_id'=>(int)$packaging['id'],'packaging_qty'=>$count];
}

function rememberSupplierCost(int $supplier, int $product, float $cost): void
{
    q('INSERT INTO product_suppliers(supplier_id,product_id,last_cost,last_cost_at) VALUES(?,?,?,NOW())
        ON DUPLICATE KEY UPDATE last_cost=VALUES(last_cost),last_cost_at=VALUES(last_cost_at)',[$supplier,$product,$cost]);
}

function normalizedName(string $value): string
{
    $ascii = iconv('UTF-8','ASCII//TRANSLIT//IGNORE',$value);
    return trim(preg_replace('/[^a-z0-9]+/',' ',strtolower($ascii === false ? $value : $ascii)));
}

/**
 * Import CSV du catalogue : le navigateur envoie les lignes déjà découpées.
 * Sans commit, renvoie l'analyse (nouveau, doublon, invalide). Avec commit, crée uniquement les lignes nouvelles, en une transaction.
 */
function catalogImport(array $d): array
{
    need('catalog');
    $rows = items($d,'rows',500);
    $commit = choice($d+['commit'=>'0'],'commit',['0','1']) === '1';
    $existing = rows('SELECT id,sku,name,brand,supplier_barcode FROM products WHERE company_id=?',[company()]);
    $bySku = []; $byCode = []; $byName = [];
    foreach ($existing as $row) {
        $bySku[strtoupper($row['sku'])] = $row;
        if ($row['supplier_barcode']) $byCode[$row['supplier_barcode']] = $row;
        $byName[normalizedName($row['name']).'|'.normalizedName($row['brand'])] = $row;
    }
    foreach (rows('SELECT k.barcode,p.id,p.name FROM product_packagings k JOIN products p ON p.id=k.product_id WHERE p.company_id=? AND k.barcode IS NOT NULL',[company()]) as $row) {
        $byCode[$row['barcode']] = $row;
    }
    $units = array_column(companyUnits(),'code');
    $seen = [];
    $report = [];
    foreach ($rows as $index => $raw) {
        $line = $index + 2;
        $clean = array_map(fn($v)=>is_scalar($v) ? trim((string)$v) : '',$raw);
        $entry = ['line'=>$line,'name'=>$clean['name'] ?? '','status'=>'new','message'=>''];
        try {
            $name = field($clean,'name',150);
            $category = field($clean,'category',80);
            $unit = mb_strtolower($clean['base_unit'] ?? '') ?: 'bouteille';
            if (!in_array($unit,$units,true)) throw new ApiError(422,"Unité inconnue « $unit ».");
            $station = ($clean['station'] ?? '') === '' ? 'bar' : $clean['station'];
            if (!in_array($station,['bar','kitchen'],true)) throw new ApiError(422,'Poste invalide (bar ou kitchen).');
            $sku = strtoupper($clean['sku'] ?? '');
            if ($sku !== '' && !preg_match('/^[A-Z0-9][A-Z0-9._-]{0,79}$/D',$sku)) throw new ApiError(422,'Code interne invalide.');
            $barcode = strtoupper($clean['supplier_barcode'] ?? '');
            if ($barcode !== '' && (!preg_match('/^[A-Z0-9][A-Z0-9._-]{0,63}$/D',$barcode) || str_starts_with($barcode,'RB-'))) throw new ApiError(422,'Code-barres invalide.');
            foreach (['min_stock','price_cdf','tax_pct'] as $numeric) {
                if (($clean[$numeric] ?? '') !== '') $clean[$numeric] = str_replace([' ',','],['','.'],$clean[$numeric]);
                if (($clean[$numeric] ?? '') !== '' && (!is_numeric($clean[$numeric]) || (float)$clean[$numeric] < 0)) throw new ApiError(422,"Valeur invalide ($numeric).");
            }
            $nameKey = normalizedName($name).'|'.normalizedName($clean['brand'] ?? '');
            $match = ($sku !== '' ? ($bySku[$sku] ?? null) : null) ?? ($barcode !== '' ? ($byCode[$barcode] ?? null) : null) ?? ($byName[$nameKey] ?? null);
            if ($match) {
                $entry['status'] = 'duplicate';
                $entry['message'] = 'Déjà au catalogue : '.$match['name'].' (n° '.$match['id'].')';
            } elseif (isset($seen['n:'.$nameKey]) || ($sku !== '' && isset($seen['s:'.$sku])) || ($barcode !== '' && isset($seen['b:'.$barcode]))) {
                $entry['status'] = 'duplicate';
                $entry['message'] = 'Doublon dans le fichier (ligne '.($seen['n:'.$nameKey] ?? $seen['s:'.$sku] ?? $seen['b:'.$barcode]).')';
            }
            if ($entry['status'] === 'new') {
                $seen['n:'.$nameKey] = $line;
                if ($sku !== '') $seen['s:'.$sku] = $line;
                if ($barcode !== '') $seen['b:'.$barcode] = $line;
            }
            $entry['data'] = ['name'=>$name,'category'=>$category,'brand'=>$clean['brand'] ?? '','base_unit'=>$unit,'station'=>$station,'sku'=>$sku,
                'supplier_barcode'=>$barcode,'min_stock'=>$clean['min_stock'] ?? '0','description'=>$clean['description'] ?? '',
                'initial_price_cdf'=>$clean['price_cdf'] ?? '','initial_format'=>$clean['format'] ?? '','initial_tax_pct'=>$clean['tax_pct'] ?? '0'];
        } catch (ApiError $error) {
            $entry['status'] = 'invalid';
            $entry['message'] = $error->getMessage();
        }
        $report[] = $entry;
    }
    $counts = array_count_values(array_column($report,'status')) + ['new'=>0,'duplicate'=>0,'invalid'=>0];
    if (!$commit) return ['rows'=>array_map(fn($r)=>array_diff_key($r,['data'=>1]),$report),'counts'=>$counts];
    $created = [];
    foreach ($report as $entry) {
        if ($entry['status'] !== 'new') continue;
        $data = $entry['data'];
        if ($data['description'] !== '' && mb_strlen($data['description']) > 500) $data['description'] = mb_substr($data['description'],0,500);
        $created[] = master($data + ['table'=>'products','lead_days'=>3,'active'=>'1'])['id'];
    }
    audit('catalog.import',(string)count($created),['created'=>count($created),'duplicates'=>$counts['duplicate'],'invalid'=>$counts['invalid']]);
    return ['created'=>count($created),'counts'=>$counts];
}
