<?php
declare(strict_types=1);

function assetView(): array
{
    need('stock');
    $items = rows('SELECT * FROM asset_items WHERE site_id=? ORDER BY category,name',[site()]);
    $warehouses = rows('SELECT id,name,kind FROM warehouses WHERE site_id=? ORDER BY name',[site()]);
    $levels = rows('SELECT l.qty,a.name,a.code,a.category,a.min_qty,w.name AS warehouse
        FROM asset_levels l JOIN asset_items a ON a.id=l.item_id JOIN warehouses w ON w.id=l.warehouse_id
        WHERE a.site_id=? AND w.site_id=a.site_id ORDER BY a.name,w.name',[site()]);
    $moves = rows('SELECT m.*,a.name,w.name AS warehouse,t.name AS target,u.email FROM asset_movements m
        JOIN asset_items a ON a.id=m.item_id JOIN warehouses w ON w.id=m.warehouse_id
        LEFT JOIN warehouses t ON t.id=m.target_id JOIN users u ON u.id=m.actor_id
        WHERE m.site_id=? ORDER BY m.id DESC LIMIT 200',[site()]);
    return compact('items','warehouses','levels','moves');
}

function assetAction(array $d): array
{
    need('stock');
    if (choice($d,'action',['item','move']) === 'item') {
        $threshold = number($d,'min_qty',0,100000000);
        if (floor($threshold)!==$threshold) fail('Le seuil doit être un nombre entier.');
        $values = [field($d,'code',80),field($d,'name'),
            choice($d,'category',['empty_bottle','notebook','glass','tray','chair','table','other']),
            (int)$threshold];
        if (!empty($d['id'])) {
            $id = id($d,'id');
            scoped('asset_items',$id,true);
            q('UPDATE asset_items SET code=?,name=?,category=?,min_qty=? WHERE id=?',[...$values,$id]);
        } else {
            $id = insert('INSERT INTO asset_items(code,name,category,min_qty,site_id) VALUES(?,?,?,?,?)',[...$values,site()]);
        }
        audit('asset.item',(string)$id);
        return ['id'=>$id];
    }
    $item = id($d,'item_id');
    scoped('asset_items',$item,true);
    $warehouse = id($d,'warehouse_id');
    scoped('warehouses',$warehouse);
    $kind = choice($d,'kind',['entry','transfer','return','breakage','loss','count','consume']);
    $target = $kind === 'transfer' ? id($d,'target_id') : null;
    if ($target !== null) {
        if ($target === $warehouse) fail('Choisissez un emplacement différent.');
        scoped('warehouses',$target);
    }
    if ($kind === 'count') need('stock.validate');
    $qty = number($d,'qty',$kind === 'count'?0:1,100000000);
    if (floor($qty) !== $qty) fail('Le matériel est compté en unités entières.');
    $qty = (int)$qty;
    $reference = field($d,'reference');
    $read = static function(int $w) use ($item): int {
        q('INSERT INTO asset_levels(item_id,warehouse_id) VALUES(?,?) ON DUPLICATE KEY UPDATE qty=qty',[$item,$w]);
        return (int)one('SELECT qty FROM asset_levels WHERE item_id=? AND warehouse_id=? FOR UPDATE',[$item,$w])['qty'];
    };
    $current = $read($warehouse);
    $balance = match($kind) {
        'entry' => $current+$qty,
        'count' => $qty,
        default => $current-$qty,
    };
    if ($balance < 0) fail('Quantité de matériel insuffisante.',409);
    $targetBalance = $target ? $read($target)+$qty : null;
    if (max($balance,$targetBalance ?? 0)>100000000) fail('Quantité de matériel hors limites.');
    q('UPDATE asset_levels SET qty=? WHERE item_id=? AND warehouse_id=?',[$balance,$item,$warehouse]);
    if ($target) q('UPDATE asset_levels SET qty=? WHERE item_id=? AND warehouse_id=?',[$targetBalance,$item,$target]);
    $id = insert('INSERT INTO asset_movements(site_id,item_id,warehouse_id,target_id,kind,qty,delta,balance,target_balance,reference,actor_id)
        VALUES(?,?,?,?,?,?,?,?,?,?,?)',[site(),$item,$warehouse,$target,$kind,$qty,$balance-$current,$balance,$targetBalance,$reference,actor()]);
    audit('asset.'.$kind,(string)$id);
    return ['id'=>$id];
}

function depotView(): array
{
    need('stock');
    $warehouses = rows('SELECT id,name,kind FROM warehouses WHERE site_id=? ORDER BY name',[site()]);
    $stock = rows("SELECT l.warehouse_id,p.id,p.name,p.sku,p.base_unit,SUM(b.qty) AS qty
        FROM stock_levels l JOIN products p ON p.id=l.product_id JOIN warehouses w ON w.id=l.warehouse_id
        JOIN batches b ON b.warehouse_id=l.warehouse_id AND b.product_id=l.product_id
        WHERE w.site_id=? AND w.kind='depot' AND p.station='bar' AND b.qty>0 AND (b.expires_on IS NULL OR b.expires_on>=CURDATE())
        GROUP BY l.warehouse_id,p.id,p.name,p.sku,p.base_unit ORDER BY p.name",[site()]);
    $transfers = rows('SELECT t.*,s.name AS source,b.name AS target,u.email FROM depot_transfers t
        JOIN warehouses s ON s.id=t.source_id JOIN warehouses b ON b.id=t.target_id JOIN users u ON u.id=t.actor_id
        WHERE t.site_id=? ORDER BY t.id DESC LIMIT 100',[site()]);
    $lines = [];
    if (isset($_GET['id'])) {
        $transfer = scoped('depot_transfers',id($_GET,'id'));
        $lines = rows('SELECT p.name,p.base_unit,l.qty FROM depot_transfer_lines l JOIN products p ON p.id=l.product_id WHERE l.transfer_id=? ORDER BY p.name',[$transfer['id']]);
    }
    return compact('warehouses','stock','transfers','lines');
}

function depotAction(array $d): array
{
    need('stock');
    $source = id($d,'warehouse_id');
    $target = id($d,'target_id');
    if ($source === $target) fail('Choisissez deux emplacements distincts.');
    $locks = [];
    foreach ([min($source,$target),max($source,$target)] as $id) $locks[$id] = scoped('warehouses',$id,true);
    if ($locks[$source]['kind'] !== 'depot' || $locks[$target]['kind'] !== 'bar') fail('Choisissez un dépôt source et un bar destinataire.');
    $reference = field($d,'reference',70);
    $lines = [];
    foreach (items($d,'lines',50) as $line) {
        $product = id($line,'product_id');
        one("SELECT id FROM products WHERE id=? AND station='bar'",[$product]);
        if (isset($lines[$product])) fail('Chaque boisson doit apparaître une seule fois dans le bon.');
        $lines[$product] = round(number($line,'qty',0.001,1000000),3);
    }
    ksort($lines);
    $id = insert('INSERT INTO depot_transfers(site_id,source_id,target_id,actor_id,reference) VALUES(?,?,?,?,?)',[site(),$source,$target,actor(),$reference]);
    foreach ($lines as $product=>$qty) {
        transferStock($source,$target,$product,$qty,'DB-'.$id,true);
        q('INSERT INTO depot_transfer_lines VALUES(?,?,?)',[$id,$product,$qty]);
    }
    audit('depot.transfer',(string)$id,['source'=>$source,'target'=>$target,'reference'=>$reference]);
    return ['id'=>$id];
}

function purchaseReceiptRows(?int $id = null): array
{
    $scope = $id ? ' AND r.id=?' : '';
    return rows("SELECT r.id,r.purchase_id,r.lot,r.expires_on,m.created_at,m.delta AS qty,m.unit_cost,
        p.name,p.base_unit,w.name AS warehouse,s.name AS supplier,u.email,st.name AS establishment
        FROM purchase_receipts r JOIN stock_movements m ON m.id=r.movement_id JOIN products p ON p.id=m.product_id
        JOIN purchase_orders b ON b.id=r.purchase_id JOIN suppliers s ON s.id=b.supplier_id
        JOIN warehouses w ON w.id=b.warehouse_id JOIN sites st ON st.id=w.site_id JOIN users u ON u.id=r.received_by
        WHERE w.site_id=?$scope ORDER BY r.id DESC LIMIT 120",$id ? [site(),$id] : [site()]);
}
