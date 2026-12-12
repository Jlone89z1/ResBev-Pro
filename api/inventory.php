<?php
declare(strict_types=1);

function inventoryRevision(int $warehouse, int $product): int
{
    $row = q('SELECT id FROM stock_movements WHERE warehouse_id=? AND product_id=? ORDER BY id DESC LIMIT 1 FOR UPDATE',[$warehouse,$product])->fetch();
    return (int)($row['id'] ?? 0);
}

function campaignView(): array
{
    need('stock');
    $campaigns = rows("SELECT c.*,w.name AS warehouse FROM stock_campaigns c JOIN warehouses w ON w.id=c.warehouse_id
        WHERE w.site_id=? ORDER BY c.id DESC LIMIT 100",[site()]);
    $lines = [];
    if (!empty($_GET['id'])) {
        $id = id($_GET,'id');
        $campaign = one('SELECT c.state FROM stock_campaigns c JOIN warehouses w ON w.id=c.warehouse_id WHERE c.id=? AND w.site_id=?',[$id,site()]);
        $expected = $campaign['state'] === 'counting' ? 'NULL' : 'l.expected';
        $lines = rows("SELECT l.product_id,p.name,p.sku,p.base_unit,l.counted,$expected AS expected,l.counted-$expected AS difference
            FROM stock_campaign_lines l JOIN products p ON p.id=l.product_id WHERE l.campaign_id=? ORDER BY p.name",[$id]);
    }
    return ['campaigns'=>$campaigns,'lines'=>$lines,'warehouses'=>rows('SELECT id,name FROM warehouses WHERE site_id=? ORDER BY name',[site()]),
        'products'=>rows('SELECT id,name,sku FROM products WHERE active=1 AND company_id=? ORDER BY name',[company()])];
}

function campaignAction(array $d): array
{
    need('stock');
    $action = choice($d,'action',['create','count','submit','reopen','post','cancel']);
    if ($action === 'create') {
        $warehouse = (int)scoped('warehouses',id($d,'warehouse_id'),true)['id'];
        $open = q("SELECT id FROM stock_campaigns WHERE warehouse_id=? AND state IN ('counting','submitted') LIMIT 1 FOR UPDATE",[$warehouse])->fetch();
        if ($open) fail('Une campagne est déjà ouverte pour ce dépôt.',409);
        $product = empty($d['product_id']) ? null : id($d,'product_id');
        $products = $product ? [product($product,'active=1')] :
            rows('SELECT p.id FROM products p LEFT JOIN stock_levels l ON l.product_id=p.id AND l.warehouse_id=? WHERE l.product_id IS NOT NULL AND p.company_id=? AND (p.active=1 OR l.qty<>0) ORDER BY p.id',[$warehouse,company()]);
        if (!$products) fail('Aucun article suivi dans ce dépôt. Sélectionnez un article pour un inventaire ciblé.');
        $key = insert('INSERT INTO stock_campaigns(warehouse_id,title,created_by) VALUES(?,?,?)',[$warehouse,field($d,'title'),actor()]);
        foreach ($products as $row) {
            $pid = (int)$row['id'];
            $level = stockLock($warehouse,$pid);
            q('INSERT INTO stock_campaign_lines(campaign_id,product_id,expected,revision) VALUES(?,?,?,?)',[
                $key,$pid,$level['qty'],inventoryRevision($warehouse,$pid),
            ]);
        }
    } else {
        $key = id($d,'id');
        $campaign = one('SELECT c.* FROM stock_campaigns c JOIN warehouses w ON w.id=c.warehouse_id WHERE c.id=? AND w.site_id=? FOR UPDATE',[$key,site()]);
        $warehouse = (int)$campaign['warehouse_id'];
        $state = $campaign['state'];
        if (in_array($state,['posted','cancelled'],true)) fail('Campagne terminée.',409);
        if (in_array($action,['post','cancel','reopen'],true)) need('stock.validate');
        if ($action === 'count') {
            if ($state !== 'counting') fail('La campagne est en validation.',409);
            $product = id($d,'product_id');
            one('SELECT product_id FROM stock_campaign_lines WHERE campaign_id=? AND product_id=?',[$key,$product]);
            q('UPDATE stock_campaign_lines SET counted=? WHERE campaign_id=? AND product_id=?',[round(number($d,'counted',0,100000000),3),$key,$product]);
        }
        if ($action === 'submit') {
            if ($state !== 'counting' || q('SELECT product_id FROM stock_campaign_lines WHERE campaign_id=? AND counted IS NULL LIMIT 1',[$key])->fetch()) fail('Complétez tous les comptages avant de soumettre.',409);
            q("UPDATE stock_campaigns SET state='submitted' WHERE id=?",[$key]);
        }
        if (in_array($action,['reopen','post'],true)) {
            if ($state !== 'submitted') fail('Soumettez la campagne à validation.',409);
            $lines = rows('SELECT * FROM stock_campaign_lines WHERE campaign_id=? ORDER BY product_id FOR UPDATE',[$key]);
            foreach ($lines as $line) {
                $product = (int)$line['product_id'];
                $level = stockLock($warehouse,$product);
                $revision = inventoryRevision($warehouse,$product);
                if ($revision !== (int)$line['revision']) {
                    if ($action === 'post') fail('Le stock a bougé depuis l’ouverture. Rouvrez et recomptez les lignes concernées.',409);
                    q('UPDATE stock_campaign_lines SET expected=?,revision=?,counted=NULL WHERE campaign_id=? AND product_id=?',[$level['qty'],$revision,$key,$product]);
                }
                if ($action === 'post') {
                    $delta = round((float)$line['counted']-(float)$line['expected'],3);
                    if ($delta != 0) {
                        $move = stockChange($warehouse,$product,$delta,'inventory','CAMP-'.$key);
                        ledgerStockAdjustment($move['id'],cents($delta*$move['cost']),$delta>0?'758':'658','Écart campagne '.$key);
                    }
                }
            }
            q('UPDATE stock_campaigns SET state=?,posted_at=IF(?=\'posted\',NOW(),NULL) WHERE id=?',[
                $action==='post'?'posted':'counting',$action==='post'?'posted':'counting',$key,
            ]);
        }
        if ($action === 'cancel') q("UPDATE stock_campaigns SET state='cancelled' WHERE id=?",[$key]);
    }
    audit('campaign.'.$action,(string)$key,$action === 'count' ? ['product_id'=>$d['product_id'],'counted'=>$d['counted']] : []);
    return ['id'=>$key];
}
