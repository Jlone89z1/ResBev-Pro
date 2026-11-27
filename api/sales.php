<?php
declare(strict_types=1);

function effectiveRate(string $currency): ?float
{
    $rate = q('SELECT rate FROM exchange_rates WHERE site_id=? AND currency=? AND day<=CURDATE() ORDER BY day DESC LIMIT 1',[site(),$currency])->fetchColumn();
    return $rate === false ? null : (float)$rate;
}

function cdfRate(): ?float
{
    return effectiveRate('CDF');
}

function menu(bool $all = false, ?float $rate = null, array $ids = []): array
{
    $active = $all ? '' : ' AND o.active=1 AND p.active=1';
    $selected = $ids ? ' AND o.id IN ('.implode(',',array_fill(0,count($ids),'?')).')' : '';
    $offers = rows("SELECT o.*,p.name,p.sku,p.category,p.station,p.supplier_barcode,m.id AS promo_id,
        m.price_cdf AS promo_cdf,m.price AS promo_usd
        FROM offers o JOIN products p ON p.id=o.product_id LEFT JOIN promotions m ON m.id=(
        SELECT mp.id FROM promotions mp WHERE mp.offer_id=o.id AND NOW() BETWEEN mp.starts_at AND mp.ends_at
        ORDER BY mp.starts_at DESC,mp.id DESC LIMIT 1)
        WHERE o.site_id=?$active$selected ORDER BY p.category,p.name,o.label",[site(),...$ids]);
    $rate ??= cdfRate();
    foreach ($offers as &$offer) {
        $native = $offer['promo_id'] ? $offer['promo_cdf'] : $offer['price_cdf'];
        $legacy = $offer['promo_id'] ? $offer['promo_usd'] : $offer['price'];
        $offer['current_price_cdf'] = $native ?? ($rate ? round($legacy*$rate,2) : null);
    }
    unset($offer);
    return $offers;
}

function orderCreate(array $d): array
{
    need('pos');
    $warehouse = scoped('warehouses',id($d,'warehouse_id'));
    $bar = null;
    $bars = rows("SELECT id FROM warehouses WHERE site_id=? AND kind='bar' ORDER BY id",[site()]);
    if (!empty($d['bar_warehouse_id'])) {
        $bar = scoped('warehouses',id($d,'bar_warehouse_id'));
        if ($bar['kind']!=='bar') fail('Sélectionnez un emplacement de type Bar.');
    }
    $channel = choice($d,'channel',['table','takeout','delivery','counter']);
    $table = empty($d['table_id']) ? null : scoped('dining_tables',id($d,'table_id'),true)['id'];
    if ($channel === 'table' && !$table) fail('Sélectionnez une table.');
    if ($channel !== 'table' && $table) fail('La table est réservée au service sur place.');
    $customer = empty($d['customer_id']) ? null : scoped('customers',id($d,'customer_id'))['id'];
    $rate = cdfRate();
    if (!$rate) fail('Enregistrez un taux USD/CDF dans Caisse et factures.',409);
    $requested = items($d,'lines');
    $ids = array_values(array_unique(array_map(static fn($line)=>id($line,'offer_id'),$requested)));
    $offerMap = array_column(menu(false,$rate,$ids),null,'id');
    $productIds = array_values(array_unique(array_column($offerMap,'product_id')));
    $recipes = [];
    if ($productIds) {
        $placeholders = implode(',',array_fill(0,count($productIds),'?'));
        foreach (rows("SELECT product_id,ingredient_id,quantity FROM recipe_items WHERE product_id IN ($placeholders)",$productIds) as $row) {
            $recipes[$row['product_id']][] = $row;
        }
    }
    $lines = [];
    $stock = [];
    $totalCdf = 0;
    foreach ($requested as $line) {
        $offer = $offerMap[id($line,'offer_id')] ?? null;
        if (!$offer) fail('Article momentanément indisponible.',409);
        $quantity = id($line,'quantity');
        if ($quantity > 1000) fail('Quantité maximale par ligne dépassée.');
        $price = (float)$offer['current_price_cdf'];
        if ($price<=0) fail('Tarif CDF indisponible.',409);
        if (!isset($line['expected_price_cdf']) || cents(number($line,'expected_price_cdf',0,99999999999)) !== cents($price)) {
            fail('Le tarif a changé. Vérifiez le panier avant de renvoyer la commande.',409);
        }
        $recipe = $recipes[$offer['product_id']] ?? [];
        if (!$recipe) $recipe = [['ingredient_id'=>$offer['product_id'],'quantity'=>1]];
        if ($offer['station']==='bar' && $bars && !$bar) fail('Sélectionnez le bar de service.');
        $location = (int)($offer['station']==='bar' && $bar ? $bar['id'] : $warehouse['id']);
        foreach ($recipe as $ingredient) {
            $key = (int)$ingredient['ingredient_id'];
            $usage = round($ingredient['quantity'] * $offer['factor'] * $quantity,3);
            if ($usage <= 0) fail('Conversion de stock trop petite.');
            $stock[$location][$key] = round(($stock[$location][$key] ?? 0) + $usage,3);
        }
        $totalCdf += cents($quantity * $price * (1 + $offer['tax_pct']/100));
        $lines[] = [$offer,$quantity,$price,$recipe,field($line,'note',190,true),$location];
    }
    $base = (int)round($totalCdf/$rate);
    if ($base<1 || $base>99999999999999 || $totalCdf>9999999999999999 || $totalCdf>120000000000000) fail('Total hors limites pour cet encaissement CDF.');
    $waiter = staffForOrder($d);
    $order = insert('INSERT INTO orders(site_id,warehouse_id,user_id,customer_id,table_id,channel,total,total_cdf,cdf_rate,bar_warehouse_id,waiter_id,waiter_name) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',[
        site(),$warehouse['id'],actor(),$customer,$table,$channel,decimalCents($base),decimalCents($totalCdf),$rate,$bar['id'] ?? null,$waiter['id'] ?? null,$waiter['name'] ?? null,
    ]);
    $setting = one('SELECT allow_negative FROM sites WHERE id=?',[site()]);
    ksort($stock);
    $costs = [];
    foreach ($stock as $location=>$products) {
        ksort($products);
        foreach ($products as $product=>$used) {
            $allowNegative = (bool)$setting['allow_negative'] && $location !== (int)($bar['id'] ?? 0);
            $costs[$location][$product] = stockChange($location,$product,-$used,'sale','CMD-'.$order,null,null,null,$allowNegative)['cost'];
        }
    }
    foreach ($lines as [$offer,$quantity,$price,$recipe,$note,$location]) {
        $cost = 0;
        foreach ($recipe as $ingredient) $cost += $ingredient['quantity'] * $costs[$location][$ingredient['ingredient_id']];
        q('INSERT INTO order_lines(order_id,offer_id,description,quantity,unit_price,tax_pct,unit_cost,station,note,unit_price_cdf) VALUES(?,?,?,?,?,?,?,?,?,?)',[
            $order,$offer['id'],$offer['name'].' · '.$offer['label'],$quantity,round($price/$rate,2),$offer['tax_pct'],round($cost*$offer['factor'],6),$offer['station'],$note,$price,
        ]);
    }
    if ($channel === 'delivery') q("INSERT INTO operations(site_id,kind,label,detail) VALUES(?,'delivery',?,?)",[
        site(),'Commande #'.$order,field($d,'delivery_note',500),
    ]);
    audit('order.create',(string)$order,['total_cdf'=>$totalCdf/100,'rate'=>$rate]);
    return ['id'=>$order,'total_cdf'=>$totalCdf/100,'total'=>$base/100,'cdf_rate'=>$rate,'currency'=>'CDF'];
}

function cancelOrder(array $d): array
{
    need('cancel');
    $reason = field($d,'reason',100);
    $order = scoped('orders',id($d,'id'),true);
    if ($order['status'] !== 'open') fail('Seule une commande ouverte peut être annulée.',409);
    if (q("SELECT id FROM order_lines WHERE order_id=? AND state<>'new' LIMIT 1",[$order['id']])->fetch()) {
        fail('La préparation a commencé. Appliquez le circuit de correction manuelle.',409);
    }
    $movements = rows("SELECT * FROM stock_movements WHERE warehouse_id IN (?,?) AND reference=? AND reason='sale' ORDER BY warehouse_id,product_id",[$order['warehouse_id'],$order['bar_warehouse_id'] ?? $order['warehouse_id'],'CMD-'.$order['id']]);
    foreach ($movements as $movement) {
        $warehouse = (int)$movement['warehouse_id'];
        $product = (int)$movement['product_id'];
        $restored = 0;
        foreach (rows('SELECT b.lot,b.expires_on,m.quantity FROM movement_batches m JOIN batches b ON b.id=m.batch_id WHERE m.movement_id=? ORDER BY b.id',[$movement['id']]) as $batch) {
            stockChange($warehouse,$product,(float)$batch['quantity'],'cancel','CMD-'.$order['id'],(float)$movement['unit_cost'],$batch['lot'],$batch['expires_on']);
            $restored += (float)$batch['quantity'];
        }
        $unallocated = round(-(float)$movement['delta'] - $restored,3);
        if ($unallocated > 0) stockChange($warehouse,$product,$unallocated,'cancel','CMD-'.$order['id'],(float)$movement['unit_cost']);
    }
    q("UPDATE orders SET status='cancelled' WHERE id=?",[$order['id']]);
    q("UPDATE operations SET status='closed' WHERE site_id=? AND kind='delivery' AND label=?",[site(),'Commande #'.$order['id']]);
    audit('order.cancel',(string)$order['id'],['reason'=>$reason]);
    return ['status'=>'cancelled'];
}

function kds(array $d): array
{
    $line = one('SELECT l.*,o.status FROM order_lines l JOIN orders o ON o.id=l.order_id WHERE l.id=? AND o.site_id=?',[id($d,'id'),site()]);
    need($line['station']);
    $order = scoped('orders',(int)$line['order_id'],true);
    if ($order['status'] === 'cancelled') fail('Commande annulée.',409);
    $next = ['new'=>'preparing','preparing'=>'ready','ready'=>'served'];
    $state = choice($d,'state',array_values($next));
    $current = one('SELECT state FROM order_lines WHERE id=? FOR UPDATE',[$line['id']]);
    if (($next[$current['state']] ?? null) !== $state) fail('Transition de préparation invalide.',409);
    q('UPDATE order_lines SET state=? WHERE id=?',[$state,$line['id']]);
    audit('kds.'.$state,(string)$line['id']);
    return ['state'=>$state];
}

function cashSession(): array|false
{
    return q('SELECT * FROM cash_sessions WHERE site_id=? AND user_id=? AND closed_at IS NULL ORDER BY id DESC LIMIT 1 FOR UPDATE',[site(),actor()])->fetch();
}

function cashAction(array $d): array
{
    need('cash');
    one('SELECT id FROM users WHERE id=? FOR UPDATE',[actor()]);
    $session = cashSession();
    $action = choice($d,'action',['open','close']);
    if ($action === 'open') {
        if ($session) fail('Une caisse est déjà ouverte.',409);
        $opening = round(number($d,'usd'),2);
        $cash = insert('INSERT INTO cash_sessions(site_id,user_id,opening) VALUES(?,?,?)',[site(),actor(),$opening]);
        foreach (['USD','CDF','EUR'] as $code) {
            q('INSERT INTO cash_balances(session_id,currency,opening) VALUES(?,?,?)',[$cash,$code,round(number($d,strtolower($code)),2)]);
        }
    } else {
        if (!$session) fail('Aucune caisse ouverte.',409);
        $cash = $session['id'];
        $balances = rows("SELECT b.currency,b.opening,
          COALESCE((SELECT SUM(amount) FROM payments WHERE session_id=b.session_id AND currency=b.currency AND method='cash'),0)
           + COALESCE((SELECT SUM(amount) FROM credit_receipts WHERE session_id=b.session_id AND currency=b.currency AND method='cash'),0) AS received
          FROM cash_balances b WHERE b.session_id=?",[$cash]);
        foreach ($balances as $balance) {
            $counted = round(number($d,strtolower($balance['currency'])),2);
            $expected = round($balance['opening']+$balance['received'],2);
            q('UPDATE cash_balances SET expected=?,counted=? WHERE session_id=? AND currency=?',[$expected,$counted,$cash,$balance['currency']]);
        }
        q('UPDATE cash_sessions SET closed_at=NOW() WHERE id=?',[$cash]);
    }
    audit('cash.'.$action,(string)$cash);
    return ['id'=>$cash];
}

function pay(array $d, bool $checkoutUsd = false): array
{
    need('cash');
    one('SELECT id FROM users WHERE id=? FOR UPDATE',[actor()]);
    $session = cashSession();
    if (!$session) fail('Ouvrez votre caisse avant d’encaisser.',409);
    $order = scoped('orders',id($d,'order_id'),true);
    if ($order['status'] !== 'open') fail('Commande déjà traitée.',409);
    $sum = 0;
    $credit = 0;
    $runningCdf = 0;
    $usesCredit = false;
    $cdf = $order['total_cdf'] !== null;
    foreach (items($d,'lines',12) as $line) {
        $method = choice($line,'method',['cash','card','mpesa','airtel','orange','transfer','credit','cheque','gift']);
        $currency = choice($line,'currency',$cdf ? ($checkoutUsd ? ['USD'] : ['CDF']) : ['USD','CDF','EUR']);
        $reference = field($line,'reference',100,in_array($method,['cash','credit'],true));
        $rate = $cdf ? (float)$order['cdf_rate'] : ($currency === 'USD' ? 1 : (effectiveRate($currency) ?? fail('Aucun taux applicable pour '.$currency.'. Renseignez-le dans Caisse et factures.',409)));
        $amount = round(number($line,'amount',0.01,$cdf ? 100000000000 : 100000000),2);
        if ($checkoutUsd) {
            $base = cents($amount);
            $runningCdf = cents($order['total_cdf']);
            $rate = 1;
        } elseif ($cdf) {
            $runningCdf += cents($amount);
            $base = (int)round($runningCdf/$rate)-$sum;
        } else {
            $base = (int)round($amount/$rate*100);
        }
        if (!$cdf && $base <= 0) fail('Montant converti inférieur à un centime.');
        $sum += $base;
        if ($method === 'credit') {
            $credit += $base;
            $usesCredit = true;
        }
        q('INSERT INTO payments(order_id,session_id,method,currency,amount,rate,base_amount,reference) VALUES(?,?,?,?,?,?,?,?)',[
            $order['id'],$session['id'],$method,$currency,$amount,$rate,$base/100,$reference,
        ]);
    }
    if ($cdf && $runningCdf !== cents($order['total_cdf'])) fail('Le total versé doit correspondre exactement au total CDF.');
    if ($sum !== (int)round($order['total']*100)) fail('Le total converti doit correspondre exactement à la facture.');
    if ($usesCredit && !$order['customer_id']) fail('Le crédit nécessite une fiche client.');
    if ($order['customer_id']) {
        $customer = scoped('customers',(int)$order['customer_id'],true);
        if ($credit && (int) round($customer['balance']*100)+$credit > (int) round($customer['credit_limit']*100)) fail('Plafond de crédit dépassé.',409);
        q('UPDATE customers SET balance=balance+?,points=points+? WHERE id=?',[$credit/100,intdiv($sum-$credit,100),$customer['id']]);
    }
    q('INSERT INTO invoice_sequences VALUES(?,1) ON DUPLICATE KEY UPDATE next_number=next_number',[site()]);
    $seq = one('SELECT next_number FROM invoice_sequences WHERE site_id=? FOR UPDATE',[site()])['next_number'];
    q('UPDATE invoice_sequences SET next_number=next_number+1 WHERE site_id=?',[site()]);
    q('INSERT INTO invoices(order_id,site_id,number,receipt_profile) VALUES(?,?,?,?)',[
        $order['id'],site(),$seq,json_encode(receiptProfile(scopedSite()),JSON_THROW_ON_ERROR),
    ]);
    ledgerSale((int)$order['id']);
    q("UPDATE orders SET status='paid' WHERE id=?",[$order['id']]);
    audit('payment.complete',(string)$order['id'],['invoice'=>$seq,'cents'=>$sum,'credit_cents'=>$credit]);
    return ['number'=>$seq,'id'=>$order['id']];
}

function settleCredit(array $d): array
{
    need('cash');
    one('SELECT id FROM users WHERE id=? FOR UPDATE',[actor()]);
    $session = cashSession();
    if (!$session) fail('Ouvrez votre caisse avant d’encaisser.',409);
    $customer = scoped('customers',id($d,'customer_id'),true);
    $method = choice($d,'method',['cash','card','mpesa','airtel','orange','transfer','cheque']);
    $currency = choice($d,'currency',['USD','CDF','EUR']);
    $rate = $currency === 'USD' ? 1 : (effectiveRate($currency) ?? fail('Aucun taux applicable pour '.$currency.'. Renseignez-le dans Caisse et factures.',409));
    $amount = round(number($d,'amount',0.01),2);
    $base = round($amount/$rate,2);
    if ($base <= 0 || $base > (float)$customer['balance']) fail('Le recouvrement doit être positif et inférieur ou égal au solde.');
    $key = insert('INSERT INTO credit_receipts(customer_id,session_id,method,currency,amount,rate,base_amount,reference) VALUES(?,?,?,?,?,?,?,?)',[
        $customer['id'],$session['id'],$method,$currency,$amount,$rate,$base,field($d,'reference',100,$method==='cash'),
    ]);
    q('UPDATE customers SET balance=balance-?,points=points+? WHERE id=?',[$base,(int)floor($base),$customer['id']]);
    ledgerCredit($key,$method,$base);
    audit('credit.settled',(string)$key,['customer'=>$customer['id'],'amount_usd'=>$base]);
    return ['id'=>$key];
}

function checkout(array $data): array
{
    need('pos');
    need('cash');
    one('SELECT id FROM users WHERE id=? FOR UPDATE',[actor()]);
    if (!cashSession()) fail('Ouvrez votre caisse avant d’encaisser.',409);
    $method = choice($data,'method',['cash','card','mpesa','airtel','orange','credit']);
    $reference = field($data,'reference',100,in_array($method,['cash','credit'],true));
    $expected = cents(number($data,'expected_total_cdf',0.01,100000000000));
    $currency = choice($data+['currency'=>'CDF'],'currency',['CDF','USD']);
    if ($currency==='USD' && $method!=='cash') fail('Le paiement USD est réservé aux espèces.');
    if (isset($data['currency']) && in_array($method,['mpesa','airtel','orange'],true)
        && ($data['payment_confirmed']??false)!==true) fail('Confirmez la réception du paiement.');
    $order = orderCreate($data);
    if (cents($order['total_cdf'])!==$expected) fail('Le total a changé. Vérifiez la commande avant d’encaisser.',409);
    $usd = $currency==='USD';
    if ($usd && (float)$order['cdf_rate']!==number($data,'expected_rate',0.000001,10000000)) {
        fail('Le taux a changé. Vérifiez le montant avant d’encaisser.',409);
    }
    $amount = $usd ? $order['total'] : $order['total_cdf'];
    if ($usd && cents($amount)<1) fail('Montant USD inférieur à un centime.');
    $received = $method==='cash'
        ? cents(number($data,$usd?'received_usd':'received_cdf',0,100000000000))
        : cents($amount);
    if ($received<cents($amount)) fail('Les espèces reçues sont insuffisantes.');
    $paid = pay(['order_id'=>$order['id'],'lines'=>[
        ['method'=>$method,'currency'=>$currency,'amount'=>$amount,'reference'=>$reference],
    ]],$usd);
    return $paid+['change_'.strtolower($currency)=>($received-cents($amount))/100];
}
