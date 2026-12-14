<?php
declare(strict_types=1);

function stockLock(int $warehouse, int $product): array
{
    q('INSERT INTO stock_levels(warehouse_id,product_id) VALUES(?,?) ON DUPLICATE KEY UPDATE qty=qty', [$warehouse,$product]);
    return one('SELECT * FROM stock_levels WHERE warehouse_id=? AND product_id=? FOR UPDATE', [$warehouse,$product]);
}

/** Auteur du mouvement : l'utilisateur de la requête, ou null en ligne de commande. */
function movementActor(): ?int
{
    return isset($GLOBALS['context']['user']) ? (int)$GLOBALS['context']['user'] : null;
}

/** Note facultative jointe aux prochains mouvements de la requête (motif d'écart, d'annulation…). */
function movementNote(?string $note = null): string
{
    static $current = '';
    if ($note !== null) $current = mb_substr($note,0,190);
    return $current;
}

function stockChange(
    int $warehouse, int $product, float $delta, string $reason, string $reference,
    ?float $cost = null, ?string $lot = null, ?string $expires = null, bool $negative = false, bool $excludeExpired = false
): array {
    $delta = round($delta, 3);
    if ($delta == 0.0) fail('Mouvement nul.');
    $level = stockLock($warehouse,$product);
    $old = (float) $level['qty'];
    $next = round($old + $delta, 3);
    $unitCost = (float) $level['unit_cost'];
    $allocations = [];
    if ($delta < 0) {
        if ($next < 0 && !$negative) fail('Stock insuffisant pour le produit #' . $product, 409);
        $remaining = -$delta;
        $expiryFilter = ($reason === 'sale' || $excludeExpired) ? ' AND (expires_on IS NULL OR expires_on >= CURDATE())' : '';
        $batches = rows(
            'SELECT * FROM batches WHERE warehouse_id=? AND product_id=? AND qty>0' . $expiryFilter .
            ' ORDER BY expires_on IS NULL,expires_on,id FOR UPDATE', [$warehouse,$product]
        );
        foreach ($batches as $batch) {
            $taken = min($remaining, (float) $batch['qty']);
            q('UPDATE batches SET qty=qty-? WHERE id=?', [$taken,$batch['id']]);
            $allocations[] = ['id'=>$batch['id'],'qty'=>$taken,'lot'=>$batch['lot'],'expires_on'=>$batch['expires_on']];
            $remaining = round($remaining - $taken, 3);
            if ($remaining <= 0) break;
        }
        $untracked = max(0, -$next) - max(0, -$old);
        if ($remaining > max(0,$untracked) || ($remaining > 0 && $reason === 'transfer')) {
            fail('Quantité disponible insuffisante dans les lots utilisables.', 409);
        }
    } else {
        if ($cost !== null) {
            $opening = max(0,$old);
            $unitCost = round(($opening * $unitCost + $delta * $cost) / ($opening + $delta), 6);
        }
        $available = min($delta, max(0,$next));
        if ($available > 0) {
            $batch = insert('INSERT INTO batches(warehouse_id,product_id,lot,expires_on,qty) VALUES(?,?,?,?,?)', [
                $warehouse,$product,$lot ?: $reference,$expires,$available,
            ]);
            $allocations[] = ['id'=>$batch,'qty'=>$available];
        }
    }
    q('UPDATE stock_levels SET qty=?,unit_cost=? WHERE warehouse_id=? AND product_id=?', [$next,$unitCost,$warehouse,$product]);
    $movement = insert('INSERT INTO stock_movements(warehouse_id,product_id,delta,unit_cost,reason,reference,actor_id,note) VALUES(?,?,?,?,?,?,?,?)', [
        $warehouse,$product,$delta,$cost ?? $unitCost,$reason,$reference,movementActor(),movementNote(),
    ]);
    foreach ($allocations as $batch) {
        q('INSERT INTO movement_batches VALUES(?,?,?)', [$movement,$batch['id'],$batch['qty']]);
    }
    if ($next < 0) audit('stock.negative', (string) $movement, ['qty'=>$next,'product'=>$product]);
    return ['id'=>$movement,'cost'=>$unitCost,'batches'=>$allocations];
}

function transferStock(int $warehouse,int $target,int $product,float $qty,string $reference,bool $excludeExpired=false): void
{
    stockLock(min($warehouse,$target),$product);
    stockLock(max($warehouse,$target),$product);
    $result = stockChange($warehouse,$product,-$qty,'transfer',$reference,null,null,null,false,$excludeExpired);
    foreach ($result['batches'] as $batch) {
        stockChange($target,$product,$batch['qty'],'transfer',$reference,$result['cost'],$batch['lot'],$batch['expires_on']);
    }
}

function stockAction(array $d): array
{
    need('stock');
    $warehouse = id($d,'warehouse_id');
    activeWarehouse($warehouse);
    $product = id($d,'product_id');
    product($product);
    $type = choice($d,'type',['receipt','loss','transfer','count','return','internal']);
    $reference = field($d,'reference',70);
    $qty = round(number($d,'qty',$type === 'count' ? 0 : 0.001,1000000),3);
    if ($type === 'count') {
        $level = stockLock($warehouse,$product);
        $revision = q('SELECT id FROM stock_movements WHERE warehouse_id=? AND product_id=? ORDER BY id DESC LIMIT 1 FOR UPDATE',[$warehouse,$product])->fetch() ?: ['id'=>0];
        $count = insert('INSERT INTO inventories(warehouse_id,product_id,counted,expected,movement_id,created_by) VALUES(?,?,?,?,?,?)', [
            $warehouse,$product,$qty,$level['qty'],$revision['id'],actor(),
        ]);
        audit('inventory.count',(string) $count,['reference'=>$reference]);
        return ['id'=>$count];
    }
    if ($type === 'transfer') {
        $target = id($d,'target_id');
        activeWarehouse($target);
        if ($target === $warehouse) fail('Choisir un dépôt différent.');
        transferStock($warehouse,$target,$product,$qty,$reference);
    } elseif ($type === 'receipt') {
        $cost = number($d,'cost');
        $move = stockChange($warehouse,$product,$qty,'receipt',$reference,$cost,field($d,'lot',80,true),dateField($d,'expires_on',true));
        ledgerStockAdjustment($move['id'],cents($qty*$cost),'471','Entrée manuelle de stock');
    } else {
        $move = stockChange($warehouse,$product,-$qty,$type,$reference);
        ledgerStockAdjustment($move['id'],-cents($qty*$move['cost']),$type==='return'?'471':'658','Sortie de stock');
    }
    audit('stock.' . $type,$reference,['qty'=>$qty,'product'=>$product,'warehouse'=>$warehouse]);
    return ['saved'=>true];
}

function validateCount(array $d): array
{
    need('stock.validate');
    $count = one('SELECT i.* FROM inventories i JOIN warehouses w ON w.id=i.warehouse_id WHERE i.id=? AND w.site_id=? FOR UPDATE',[id($d,'id'),site()]);
    if ($count['status'] !== 'pending') fail('Inventaire déjà traité.',409);
    $warehouse = (int) $count['warehouse_id'];
    $product = (int) $count['product_id'];
    stockLock($warehouse,$product);
    $revision = q('SELECT id FROM stock_movements WHERE warehouse_id=? AND product_id=? ORDER BY id DESC LIMIT 1 FOR UPDATE',[$warehouse,$product])->fetch() ?: ['id'=>0];
    $valid = (int)$revision['id'] === (int)$count['movement_id'];
    $delta = round((float)$count['counted'] - (float)$count['expected'],3);
    if ($valid && $delta != 0) {
        requireSecondApprover([$count['created_by']]);
        $move = stockChange($warehouse,$product,$delta,'inventory','INV-' . $count['id']);
        ledgerStockAdjustment($move['id'],cents($delta*$move['cost']),$delta>0?'758':'658','Écart d’inventaire');
    }
    $status = $valid ? 'approved' : 'stale';
    q('UPDATE inventories SET status=?,approved_by=? WHERE id=?',[$status,actor(),$count['id']]);
    audit('inventory.' . $status,(string)$count['id'],['delta'=>$delta]);
    return ['status'=>$status];
}

function purchase(array $d): array
{
    need('purchase');
    $action = choice($d,'action',['create','approve','receive','cancel','close']);
    $receipt = null;
    if ($action === 'create') {
        $supplier = scoped('suppliers',id($d,'supplier_id'));
        if (array_key_exists('active',$supplier) && !(int)$supplier['active']) fail('Ce fournisseur est inactif.',409);
        $warehouse = activeWarehouse(id($d,'warehouse_id'));
        $purchase = insert('INSERT INTO purchase_orders(supplier_id,warehouse_id,expected_on,note,created_by) VALUES(?,?,?,?,?)',[
            $supplier['id'],$warehouse['id'],dateField($d,'expected_on',true),field($d,'note',190,true),actor(),
        ]);
        foreach (items($d,'lines') as $line) {
            $product = product(id($line,'product_id'));
            $amount = purchaseLineQuantity($line,$product);
            q('INSERT INTO purchase_lines(purchase_id,product_id,qty,cost,packaging_id,packaging_qty) VALUES(?,?,?,?,?,?)',[
                $purchase,(int)$product['id'],$amount['qty'],$amount['cost'],$amount['packaging_id'],$amount['packaging_qty'],
            ]);
        }
    } else {
        $purchase = id($d,'id');
        $order = one('SELECT p.* FROM purchase_orders p JOIN warehouses w ON w.id=p.warehouse_id WHERE p.id=? AND w.site_id=? FOR UPDATE',[$purchase,site()]);
        if ($action === 'approve') {
            need('stock.validate');
            if ($order['status'] !== 'draft') fail('Ce bon a déjà été traité.',409);
            q("UPDATE purchase_orders SET status='approved',approved_by=?,approved_at=NOW() WHERE id=?",[actor(),$purchase]);
        } elseif ($action === 'cancel' || $action === 'close') {
            purchaseClose($order,$action,$d);
        } else {
            if (!in_array($order['status'],['approved','partial'],true)) fail('Le bon doit être approuvé et encore ouvert.',409);
            $line = one('SELECT * FROM purchase_lines WHERE purchase_id=? AND id=? FOR UPDATE',[$purchase,id($d,'line_id')]);
            $qty = round(number($d,'qty',0.001),3);
            if ($qty > round((float)$line['qty']-(float)$line['received'],3)) fail('Quantité supérieure au solde du bon.');
            $lot = field($d,'lot',80,true) ?: 'BC-'.$purchase;
            $expires = dateField($d,'expires_on',true);
            if (!$expires && product((int)$line['product_id'])['tracks_expiry']) fail('Cet article est suivi par date de péremption : saisissez-la à la réception.');
            $move = stockChange((int)$order['warehouse_id'],(int)$line['product_id'],$qty,'receipt','BC-'.$purchase,(float)$line['cost'],$lot,$expires);
            $receipt = insert('INSERT INTO purchase_receipts(purchase_id,movement_id,received_by,lot,expires_on) VALUES(?,?,?,?,?)',[
                $purchase,$move['id'],actor(),$lot,$expires,
            ]);
            ledgerStockReceipt($purchase,$move['id'],$qty*(float)$line['cost']);
            q('UPDATE purchase_lines SET received=received+? WHERE id=?',[$qty,$line['id']]);
            rememberSupplierCost((int)$order['supplier_id'],(int)$line['product_id'],(float)$line['cost']);
            $remaining = one('SELECT COUNT(*) AS n FROM purchase_lines WHERE purchase_id=? AND received<qty',[$purchase]);
            q('UPDATE purchase_orders SET status=? WHERE id=?',[$remaining['n'] ? 'partial' : 'received',$purchase]);
        }
    }
    audit('purchase.' . $action,(string)$purchase);
    return ['id'=>$purchase,'receipt_id'=>$receipt];
}
