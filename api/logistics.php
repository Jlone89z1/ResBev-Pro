<?php
declare(strict_types=1);

/*
 * Phase 3, lot C : emplacements, registre des mouvements, transferts en trois étapes,
 * annulation et solde des bons de commande.
 */

/** Emplacement de l'établissement courant, en service. */
function activeWarehouse(int $id, bool $lock = false): array
{
    $warehouse = scoped('warehouses',$id,$lock);
    if (!(int)$warehouse['active']) fail('Cet emplacement est hors service.',409);
    return $warehouse;
}

/** Un emplacement ne se met hors service que vide et sans transfert en cours. */
function assertWarehouseCanClose(int $id): void
{
    scoped('warehouses',$id);
    $stock = (float)(q('SELECT COALESCE(SUM(ABS(qty)),0) FROM stock_levels WHERE warehouse_id=?',[$id])->fetchColumn());
    if ($stock > 0) fail('Videz cet emplacement (transfert ou sortie) avant de le mettre hors service.',409);
    if (q("SELECT id FROM depot_transfers WHERE (source_id=? OR target_id=?) AND status IN ('requested','shipped') LIMIT 1",[$id,$id])->fetch()) {
        fail('Un transfert en cours concerne cet emplacement.',409);
    }
    if (q("SELECT id FROM purchase_orders WHERE warehouse_id=? AND status IN ('draft','approved','partial') LIMIT 1",[$id])->fetch()) {
        fail('Un bon de commande ouvert doit être livré dans cet emplacement.',409);
    }
}

/** Registre des mouvements : filtres et pagination côté serveur. */
function stockLedger(): array
{
    need('stock');
    $where = ['w.site_id=?'];
    $params = [site()];
    if (!empty($_GET['warehouse_id'])) { $where[] = 'm.warehouse_id=?'; $params[] = id($_GET,'warehouse_id'); }
    if (!empty($_GET['product_id'])) { $where[] = 'm.product_id=?'; $params[] = id($_GET,'product_id'); }
    if (!empty($_GET['reason'])) { $where[] = 'm.reason=?'; $params[] = field($_GET,'reason',100); }
    if (!empty($_GET['from'])) { $where[] = 'm.created_at>=?'; $params[] = dateField($_GET,'from'); }
    if (!empty($_GET['to'])) { $where[] = 'm.created_at<DATE_ADD(?,INTERVAL 1 DAY)'; $params[] = dateField($_GET,'to'); }
    if (!empty($_GET['q'])) { $where[] = '(m.reference LIKE ? OR m.note LIKE ?)'; $like = '%'.field($_GET,'q',100).'%'; array_push($params,$like,$like); }
    $size = min(200,max(10,(int)($_GET['size'] ?? 50)));
    $page = max(1,(int)($_GET['page'] ?? 1));
    $sql = ' FROM stock_movements m JOIN warehouses w ON w.id=m.warehouse_id JOIN products p ON p.id=m.product_id
        LEFT JOIN users u ON u.id=m.actor_id WHERE '.implode(' AND ',$where);
    $total = (int)q('SELECT COUNT(*)'.$sql,$params)->fetchColumn();
    $rows = rows('SELECT m.id,m.created_at,m.warehouse_id,w.name AS warehouse,m.product_id,p.name,p.base_unit,m.delta,m.unit_cost,
        ROUND(m.delta*m.unit_cost,2) AS value,m.reason,m.reference,m.note,u.email'.$sql.' ORDER BY m.id DESC LIMIT '.$size.' OFFSET '.(($page-1)*$size),$params);
    $reasons = array_column(rows('SELECT DISTINCT m.reason FROM stock_movements m JOIN warehouses w ON w.id=m.warehouse_id WHERE w.site_id=? ORDER BY m.reason',[site()]),'reason');
    return ['rows'=>$rows,'total'=>$total,'page'=>$page,'size'=>$size,'reasons'=>$reasons];
}

/** Lignes d'un bon de transfert, avec les quantités demandées, expédiées et reçues. */
function transferLines(int $transfer): array
{
    return rows('SELECT l.product_id,p.name,p.base_unit,l.qty,l.shipped,l.received FROM depot_transfer_lines l
        JOIN products p ON p.id=l.product_id WHERE l.transfer_id=? ORDER BY p.name',[$transfer]);
}

/** Quantités en transit (expédiées, pas encore réceptionnées) de l'établissement. */
function stockInTransit(): array
{
    return rows("SELECT t.id AS transfer_id,s.name AS source,b.name AS target,p.name,p.base_unit,l.shipped AS qty,
        (SELECT ROUND(SUM(x.qty*x.unit_cost),2) FROM depot_transfer_batches x WHERE x.transfer_id=t.id AND x.product_id=l.product_id) AS value
        FROM depot_transfers t JOIN depot_transfer_lines l ON l.transfer_id=t.id JOIN products p ON p.id=l.product_id
        JOIN warehouses s ON s.id=t.source_id JOIN warehouses b ON b.id=t.target_id
        WHERE t.site_id=? AND t.status='shipped' ORDER BY t.id,p.name",[site()]);
}

function transferRequestLines(array $d): array
{
    $lines = [];
    foreach (items($d,'lines',50) as $line) {
        $product = id($line,'product_id');
        product($product);
        if (isset($lines[$product])) fail('Chaque article doit apparaître une seule fois dans le bon.');
        $lines[$product] = round(number($line,'qty',0.001,1000000),3);
    }
    ksort($lines);
    return $lines;
}

/** Transfert : demande, expédition (sortie du stock source, en transit), réception (entrée dans l'emplacement destinataire). */
function transferAction(array $d): array
{
    need('stock');
    $action = choice($d + ['action'=>'direct'],'action',['direct','request','ship','receive','cancel']);
    if ($action === 'direct' || $action === 'request') {
        $source = id($d,'warehouse_id');
        $target = id($d,'target_id');
        if ($source === $target) fail('Choisissez deux emplacements distincts.');
        $locks = [];
        foreach ([min($source,$target),max($source,$target)] as $key) $locks[$key] = activeWarehouse($key,true);
        $reference = field($d,'reference',70);
        $lines = transferRequestLines($d);
        $id = insert('INSERT INTO depot_transfers(site_id,source_id,target_id,actor_id,reference,status,note) VALUES(?,?,?,?,?,?,?)',
            [site(),$source,$target,actor(),$reference,$action === 'direct' ? 'received' : 'requested',field($d,'note',190,true)]);
        foreach ($lines as $product=>$qty) {
            if ($action === 'direct') {
                transferStock($source,$target,$product,$qty,'DB-'.$id,true);
                q('INSERT INTO depot_transfer_lines(transfer_id,product_id,qty,shipped,received) VALUES(?,?,?,?,?)',[$id,$product,$qty,$qty,$qty]);
            } else {
                q('INSERT INTO depot_transfer_lines(transfer_id,product_id,qty) VALUES(?,?,?)',[$id,$product,$qty]);
            }
        }
        if ($action === 'direct') q('UPDATE depot_transfers SET shipped_by=actor_id,shipped_at=NOW(),received_by=actor_id,received_at=NOW() WHERE id=?',[$id]);
        audit($action === 'direct' ? 'depot.transfer' : 'transfer.request',(string)$id,['source'=>$source,'target'=>$target,'reference'=>$reference]);
        return ['id'=>$id,'status'=>$action === 'direct' ? 'received' : 'requested'];
    }

    $transfer = one('SELECT * FROM depot_transfers WHERE id=? AND site_id=? FOR UPDATE',[id($d,'id'),site()]);
    $id = (int)$transfer['id'];
    $source = (int)$transfer['source_id'];
    $target = (int)$transfer['target_id'];
    $reference = 'DB-'.$id;
    $lines = [];
    foreach (rows('SELECT * FROM depot_transfer_lines WHERE transfer_id=? ORDER BY product_id FOR UPDATE',[$id]) as $line) $lines[(int)$line['product_id']] = $line;

    if ($action === 'ship') {
        if ($transfer['status'] !== 'requested') fail('Seul un transfert demandé peut être expédié.',409);
        activeWarehouse($source);
        $shipped = [];
        foreach ($d['lines'] ?? [] as $line) $shipped[id($line,'product_id')] = round(number($line,'qty',0,1000000),3);
        $total = 0.0;
        foreach ($lines as $product=>$line) {
            $qty = $shipped[$product] ?? (float)$line['qty'];
            if ($qty > (float)$line['qty']) fail('On n\'expédie pas plus que la quantité demandée.');
            q('UPDATE depot_transfer_lines SET shipped=? WHERE transfer_id=? AND product_id=?',[$qty,$id,$product]);
            if ($qty <= 0) continue;
            $total += $qty;
            $move = stockChange($source,$product,-$qty,'transfer',$reference,null,null,null,false,true);
            foreach ($move['batches'] as $batch) {
                q('INSERT INTO depot_transfer_batches(transfer_id,product_id,lot,expires_on,qty,unit_cost) VALUES(?,?,?,?,?,?)',
                    [$id,$product,$batch['lot'],$batch['expires_on'],$batch['qty'],$move['cost']]);
            }
        }
        if ($total <= 0) fail('Rien à expédier : annulez plutôt le transfert.');
        q("UPDATE depot_transfers SET status='shipped',shipped_by=?,shipped_at=NOW() WHERE id=?",[actor(),$id]);
        audit('transfer.ship',(string)$id);
        return ['id'=>$id,'status'=>'shipped'];
    }

    if ($action === 'receive') {
        if ($transfer['status'] !== 'shipped') fail('Seul un transfert expédié peut être réceptionné.',409);
        activeWarehouse($target);
        $received = [];
        foreach ($d['lines'] ?? [] as $line) $received[id($line,'product_id')] = round(number($line,'qty',0,1000000),3);
        $note = field($d,'note',190,true);
        $gaps = [];
        foreach ($lines as $product=>$line) {
            $sent = (float)$line['shipped'];
            $qty = $received[$product] ?? $sent;
            if ($qty > $sent) fail('La quantité reçue dépasse la quantité expédiée.');
            if ($qty < $sent) $gaps[$product] = round($sent - $qty,3);
        }
        if ($gaps && $note === '') fail('Expliquez l\'écart de réception (casse, manquant…).');
        movementNote($note);
        foreach ($lines as $product=>$line) {
            foreach (rows('SELECT * FROM depot_transfer_batches WHERE transfer_id=? AND product_id=? ORDER BY id',[$id,$product]) as $batch) {
                stockChange($target,$product,(float)$batch['qty'],'transfer',$reference,(float)$batch['unit_cost'],$batch['lot'],$batch['expires_on']);
            }
            if (isset($gaps[$product])) {
                $loss = stockChange($target,$product,-$gaps[$product],'transfer_loss',$reference);
                ledgerStockAdjustment($loss['id'],-cents($gaps[$product]*$loss['cost']),'658','Écart de transfert');
            }
            q('UPDATE depot_transfer_lines SET received=? WHERE transfer_id=? AND product_id=?',[round((float)$line['shipped']-($gaps[$product] ?? 0),3),$id,$product]);
        }
        q("UPDATE depot_transfers SET status='received',received_by=?,received_at=NOW(),note=IF(?='',note,?) WHERE id=?",[actor(),$note,$note,$id]);
        audit('transfer.receive',(string)$id,['gaps'=>$gaps,'note'=>$note]);
        return ['id'=>$id,'status'=>'received','gaps'=>$gaps];
    }

    // Annulation : une demande s'annule simplement ; un envoi en transit revient au stock source.
    if (!in_array($transfer['status'],['requested','shipped'],true)) fail('Ce transfert est déjà terminé.',409);
    $reason = field($d,'reason',190);
    if ($transfer['status'] === 'shipped') {
        need('stock.validate');
        movementNote('Annulation : '.$reason);
        foreach (rows('SELECT * FROM depot_transfer_batches WHERE transfer_id=? ORDER BY id',[$id]) as $batch) {
            stockChange($source,(int)$batch['product_id'],(float)$batch['qty'],'transfer_return',$reference,(float)$batch['unit_cost'],$batch['lot'],$batch['expires_on']);
        }
    }
    q("UPDATE depot_transfers SET status='cancelled',cancelled_by=?,cancelled_at=NOW(),note=? WHERE id=?",[actor(),$reason,$id]);
    audit('transfer.cancel',(string)$id,['reason'=>$reason,'was'=>$transfer['status']]);
    return ['id'=>$id,'status'=>'cancelled'];
}

/** Bon de commande : annulation (rien reçu) ou solde (reliquat abandonné). */
function purchaseClose(array $order, string $action, array $d): void
{
    need('stock.validate');
    $reason = field($d,'reason',190);
    $received = (float)q('SELECT COALESCE(SUM(received),0) FROM purchase_lines WHERE purchase_id=?',[$order['id']])->fetchColumn();
    if ($action === 'cancel') {
        if (!in_array($order['status'],['draft','approved'],true) || $received > 0) fail('Seul un bon sans aucune réception peut être annulé. Soldez-le plutôt.',409);
        $status = 'cancelled';
    } else {
        if ($order['status'] !== 'partial') fail('Seul un bon partiellement reçu peut être soldé.',409);
        $status = 'closed';
    }
    q('UPDATE purchase_orders SET status=?,closed_by=?,closed_at=NOW(),close_reason=? WHERE id=?',[$status,actor(),$reason,$order['id']]);
}
