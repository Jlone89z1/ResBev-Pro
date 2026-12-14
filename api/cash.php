<?php
declare(strict_types=1);

/*
 * Phase 3, lot E : journée commerciale, clôture de caisse par coupure et par mode de paiement,
 * rapports X et Z, remboursement (annulation compensatoire) d'une vente payée.
 */

const CASH_DENOMINATIONS = [
    'CDF'=>[50,100,200,500,1000,5000,10000,20000],
    'USD'=>[1,2,5,10,20,50,100],
    'EUR'=>[5,10,20,50,100,200],
];

/** Journée commerciale (heure de Kinshasa) : avant l'heure de bascule, on est encore dans la journée de la veille. */
function businessDay(?string $at = null, ?int $cutoff = null): string
{
    $cutoff ??= (int)q('SELECT day_cutoff_hour FROM sites WHERE id=?',[site()])->fetchColumn();
    $zone = new DateTimeZone('Africa/Kinshasa');
    $moment = $at === null ? new DateTimeImmutable('now',$zone) : new DateTimeImmutable($at,$zone);
    return $moment->modify('-'.$cutoff.' hours')->format('Y-m-d');
}

/** Numéro suivant d'une séquence continue par établissement (Z, avoirs). */
function nextSequence(string $kind): int
{
    q('INSERT INTO report_sequences(site_id,kind,next_number) VALUES(?,?,1) ON DUPLICATE KEY UPDATE next_number=next_number',[site(),$kind]);
    $number = (int)one('SELECT next_number FROM report_sequences WHERE site_id=? AND kind=? FOR UPDATE',[site(),$kind])['next_number'];
    q('UPDATE report_sequences SET next_number=next_number+1 WHERE site_id=? AND kind=?',[site(),$kind]);
    return $number;
}

/** Montants attendus d'une session : espèces par devise (fond + encaissements − monnaie rendue − remboursements) et autres modes. */
function sessionExpected(int $session): array
{
    $cash = [];
    foreach (rows('SELECT currency,opening FROM cash_balances WHERE session_id=?',[$session]) as $b) $cash[$b['currency']] = cents($b['opening']);
    foreach (rows("SELECT currency,SUM(amount) AS amount FROM payments WHERE session_id=? AND method='cash' GROUP BY currency",[$session]) as $p) {
        $cash[$p['currency']] = ($cash[$p['currency']] ?? 0) + cents($p['amount']);
    }
    foreach (rows("SELECT currency,SUM(amount) AS amount FROM credit_receipts WHERE session_id=? AND method='cash' GROUP BY currency",[$session]) as $p) {
        $cash[$p['currency']] = ($cash[$p['currency']] ?? 0) + cents($p['amount']);
    }
    $methods = [];
    foreach (rows("SELECT method,currency,SUM(amount) AS amount FROM payments WHERE session_id=? AND method NOT IN ('cash','credit') GROUP BY method,currency",[$session]) as $p) {
        $methods[$p['method'].'|'.$p['currency']] = cents($p['amount']);
    }
    foreach (rows("SELECT method,currency,SUM(amount) AS amount FROM credit_receipts WHERE session_id=? AND method<>'cash' GROUP BY method,currency",[$session]) as $p) {
        $key = $p['method'].'|'.$p['currency'];
        $methods[$key] = ($methods[$key] ?? 0) + cents($p['amount']);
    }
    return ['cash'=>$cash,'methods'=>$methods];
}

/**
 * Clôture : comptage des espèces par coupure (ou montant global), montants déclarés par mode de paiement,
 * écart calculé par mode, justification obligatoire en cas d'écart, rapport Z numéroté et figé.
 */
function cashClose(array $session, array $d): int
{
    $id = (int)$session['id'];
    $expected = sessionExpected($id);
    $counted = [];
    foreach ($expected['cash'] as $currency=>$amount) {
        $counts = $d['counts'][$currency] ?? null;
        if (is_array($counts)) {
            $total = 0;
            foreach ($counts as $denomination=>$qty) {
                $value = (float)$denomination;
                if (!in_array($value,array_map('floatval',CASH_DENOMINATIONS[$currency] ?? []),true)) fail('Coupure inconnue : '.$denomination.' '.$currency.'.');
                $n = (int)$qty;
                if ($n < 0 || (string)$n !== trim((string)$qty)) fail('Nombre de billets invalide ('.$denomination.' '.$currency.').');
                if ($n === 0) continue;
                q('INSERT INTO cash_counts(session_id,currency,denomination,qty) VALUES(?,?,?,?)',[$id,$currency,$value,$n]);
                $total += cents($value*$n);
            }
            $counted[$currency] = $total;
        } else {
            $counted[$currency] = cents(round(number($d,strtolower($currency)),2));
        }
    }
    $gaps = [];
    foreach ($expected['cash'] as $currency=>$amount) {
        q('UPDATE cash_balances SET expected=?,counted=? WHERE session_id=? AND currency=?',[decimalCents($amount),decimalCents($counted[$currency]),$id,$currency]);
        if ($counted[$currency] !== $amount) $gaps['cash|'.$currency] = $counted[$currency]-$amount;
    }
    foreach ($expected['methods'] as $key=>$amount) {
        [$method,$currency] = explode('|',$key);
        $declared = isset($d['declared'][$key]) ? cents(round((float)$d['declared'][$key],2)) : $amount;
        q('INSERT INTO cash_method_totals(session_id,method,currency,expected,declared) VALUES(?,?,?,?,?)',[$id,$method,$currency,decimalCents($amount),decimalCents($declared)]);
        if ($declared !== $amount) $gaps[$key] = $declared-$amount;
    }
    $note = field($d,'note',255,true);
    if ($gaps && mb_strlen($note) < 5) fail('Écart de caisse : justifiez-le avant de clôturer (au moins 5 caractères).',422);
    $z = nextSequence('z');
    q('UPDATE cash_sessions SET closed_at=NOW(),closing_note=?,z_number=? WHERE id=?',[$note,$z,$id]);
    $report = cashReportData($id);
    q('UPDATE cash_sessions SET z_report=? WHERE id=?',[json_encode($report,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE),$id]);
    audit('cash.z',(string)$id,['z'=>$z,'gaps'=>$gaps,'note'=>$note]);
    return $z;
}

/** Données d'un rapport X (session ouverte, à la demande) ou Z (session clôturée). */
function cashReportData(int $id): array
{
    $session = one('SELECT c.*,u.email FROM cash_sessions c JOIN users u ON u.id=c.user_id WHERE c.id=? AND c.site_id=?',[$id,site()]);
    $expected = sessionExpected($id);
    $balances = rows('SELECT currency,opening,expected,counted FROM cash_balances WHERE session_id=? ORDER BY currency',[$id]);
    foreach ($balances as &$b) {
        $b['expected'] = decimalCents($expected['cash'][$b['currency']] ?? 0);
        $b['difference'] = $b['counted'] === null ? null : decimalCents(cents($b['counted'])-cents($b['expected']));
    }
    unset($b);
    $methods = rows('SELECT method,currency,expected,declared,declared-expected AS difference FROM cash_method_totals WHERE session_id=? ORDER BY method,currency',[$id]);
    if (!$methods) foreach ($expected['methods'] as $key=>$amount) {
        [$method,$currency] = explode('|',$key);
        $methods[] = ['method'=>$method,'currency'=>$currency,'expected'=>decimalCents($amount),'declared'=>null,'difference'=>null];
    }
    $payments = rows('SELECT kind,method,currency,COUNT(*) AS count,SUM(amount) AS amount,SUM(base_amount) AS base FROM payments WHERE session_id=? GROUP BY kind,method,currency ORDER BY kind,method,currency',[$id]);
    $sales = one("SELECT COUNT(DISTINCT p.order_id) AS count,COALESCE(SUM(p.base_amount),0) AS base FROM payments p WHERE p.session_id=? AND p.kind<>'refund'",[$id]);
    $refunds = one("SELECT COUNT(DISTINCT p.order_id) AS count,COALESCE(-SUM(p.base_amount),0) AS base FROM payments p WHERE p.session_id=? AND p.kind='refund'",[$id]);
    $credit = rows('SELECT method,currency,SUM(amount) AS amount FROM credit_receipts WHERE session_id=? GROUP BY method,currency',[$id]);
    $counts = rows('SELECT currency,denomination,qty,denomination*qty AS amount FROM cash_counts WHERE session_id=? ORDER BY currency,denomination DESC',[$id]);
    return [
        'type'=>$session['closed_at'] ? 'Z' : 'X', 'session_id'=>$id, 'z_number'=>$session['z_number'], 'cashier'=>$session['email'],
        'business_day'=>$session['business_day'], 'opened_at'=>$session['opened_at'], 'closed_at'=>$session['closed_at'],
        'note'=>$session['closing_note'], 'balances'=>$balances, 'methods'=>$methods, 'payments'=>$payments,
        'sales'=>$sales, 'refunds'=>$refunds, 'credit_receipts'=>$credit, 'counts'=>$counts,
        'establishment'=>one('SELECT name FROM sites WHERE id=?',[site()])['name'], 'printed_at'=>date('Y-m-d H:i:s'),
    ];
}

/** GET cash/report : X de la session ouverte (par défaut) ou Z figé d'une session clôturée. */
function cashReport(): array
{
    need('cash');
    if (empty($_GET['id'])) {
        $open = q('SELECT id FROM cash_sessions WHERE site_id=? AND user_id=? AND closed_at IS NULL ORDER BY id DESC LIMIT 1',[site(),actor()])->fetch();
        if (!$open) fail('Aucune caisse ouverte : choisissez une session clôturée pour son rapport Z.',409);
        $id = (int)$open['id'];
    } else {
        $id = id($_GET,'id');
    }
    $session = one('SELECT user_id,z_report FROM cash_sessions WHERE id=? AND site_id=?',[$id,site()]);
    if ((int)$session['user_id'] !== actor()) need('reports');
    if ($session['z_report']) return json_decode($session['z_report'],true,32,JSON_THROW_ON_ERROR) + ['reprint'=>true];
    return cashReportData($id);
}

/** Approbateur d'une opération sensible : l'utilisateur lui-même s'il a la permission, sinon un responsable qui saisit son PIN. */
function approver(array $d, string $permission): int
{
    $ctx = context();
    if ($ctx['role'] === 'admin' || in_array($permission,$ctx['permissions'],true)) return actor();
    $email = strtolower(field($d,'approver_email',190,true));
    $pin = (string)($d['approver_pin'] ?? '');
    if ($email === '' || $pin === '') fail('Un responsable doit approuver : saisissez son e-mail et son code PIN.',403);
    $user = q('SELECT u.id,u.role,u.pin_hash,us.site_id AS member,us.role AS site_role FROM users u LEFT JOIN user_sites us ON us.user_id=u.id AND us.site_id=?
        WHERE u.email=? AND u.company_id=? AND u.active=1',[site(),$email,company()])->fetch();
    $ok = $user && $user['pin_hash'] && preg_match('/^\d{4,6}$/D',$pin) && password_verify($pin,$user['pin_hash']) && (int)$user['id'] !== actor();
    $allowed = false;
    if ($ok) {
        $role = $user['role'] === 'admin' ? 'admin' : ($user['site_role'] ?: $user['role']);
        $member = $user['role'] === 'admin' || $user['member'] !== null;
        $allowed = $member && ($role === 'admin' || (bool)q('SELECT 1 FROM role_permissions WHERE company_id=? AND role=? AND permission=?',[company(),$role,$permission])->fetch());
    }
    if (!$ok || !$allowed) {
        audit('approval.denied',$email,['permission'=>$permission]);
        fail('Approbation refusée : e-mail, code PIN ou droits du responsable incorrects.',403);
    }
    return (int)$user['id'];
}

/** Retire du stock ce qu'une vente avait consommé (annulation ou remboursement avec remise en stock). */
function restoreOrderStock(array $order, string $reason): void
{
    $movements = rows("SELECT * FROM stock_movements WHERE warehouse_id IN (?,?) AND reference=? AND reason='sale' ORDER BY warehouse_id,product_id",
        [$order['warehouse_id'],$order['bar_warehouse_id'] ?? $order['warehouse_id'],'CMD-'.$order['id']]);
    foreach ($movements as $movement) {
        $warehouse = (int)$movement['warehouse_id'];
        $product = (int)$movement['product_id'];
        $restored = 0;
        foreach (rows('SELECT b.lot,b.expires_on,m.quantity FROM movement_batches m JOIN batches b ON b.id=m.batch_id WHERE m.movement_id=? ORDER BY b.id',[$movement['id']]) as $batch) {
            stockChange($warehouse,$product,(float)$batch['quantity'],$reason,'CMD-'.$order['id'],(float)$movement['unit_cost'],$batch['lot'],$batch['expires_on']);
            $restored += (float)$batch['quantity'];
        }
        $unallocated = round(-(float)$movement['delta'] - $restored,3);
        if ($unallocated > 0) stockChange($warehouse,$product,$unallocated,$reason,'CMD-'.$order['id'],(float)$movement['unit_cost']);
    }
}

/** Contrepasse les écritures produites par une source (vente, coût de la vente). */
function reverseLedgerSource(string $source, string $label): void
{
    foreach (rows('SELECT * FROM gl_entries WHERE site_id=? AND source=? AND reversed_id IS NULL',[site(),$source]) as $entry) {
        if (q('SELECT id FROM gl_entries WHERE reversed_id=?',[$entry['id']])->fetch()) continue;
        $lines = array_map(static fn($l)=>[$l['account'],cents($l['credit']),cents($l['debit'])],
            rows('SELECT account,debit,credit FROM gl_lines WHERE entry_id=?',[$entry['id']]));
        postLedger('OD',date('Y-m-d'),$label,$lines,'reverse:'.$entry['id'],(int)$entry['id']);
    }
}

/**
 * Remboursement d'une vente payée : la vente reste, un avoir numéroté est émis, les règlements sont inversés
 * dans la caisse ouverte, le stock est remis (sauf produits consommés), les écritures sont contrepassées.
 */
function refundOrder(array $d): array
{
    need('cash');
    one('SELECT id FROM users WHERE id=? FOR UPDATE',[actor()]);
    $session = cashSession();
    if (!$session) fail('Ouvrez votre caisse avant de rembourser.',409);
    $order = scoped('orders',id($d,'id'),true);
    if ($order['status'] !== 'paid') fail('Seule une vente payée peut être remboursée.',409);
    $reason = field($d,'reason',190);
    if (mb_strlen($reason) < 5) fail('Motif trop court.');
    $approverId = approver($d,'cancel');
    $restock = (int)choice($d + ['restock'=>'1'],'restock',['0','1']);
    if ($restock) restoreOrderStock($order,'refund');
    $credit = 0;
    foreach (rows("SELECT * FROM payments WHERE order_id=? AND kind<>'refund' ORDER BY id",[$order['id']]) as $p) {
        q("INSERT INTO payments(order_id,session_id,method,currency,amount,rate,base_amount,reference,kind) VALUES(?,?,?,?,?,?,?,?,'refund')",[
            $order['id'],$session['id'],$p['method'],$p['currency'],-(float)$p['amount'],$p['rate'],-(float)$p['base_amount'],'AV '.$p['reference'],
        ]);
        if ($p['method'] === 'credit') $credit += cents($p['base_amount']);
    }
    if ($order['customer_id']) {
        $paid = cents(one("SELECT COALESCE(SUM(base_amount),0) AS v FROM payments WHERE order_id=? AND kind<>'refund'",[$order['id']])['v']);
        q('UPDATE customers SET balance=GREATEST(0,balance-?),points=GREATEST(0,points-?) WHERE id=?',[$credit/100,intdiv($paid-$credit,100),$order['customer_id']]);
    }
    reverseLedgerSource('sale:'.$order['id'],'Avoir sur CMD-'.$order['id'].' · '.$reason);
    if ($restock) reverseLedgerSource('cogs:'.$order['id'],'Retour en stock CMD-'.$order['id']);
    $number = nextSequence('credit_note');
    q('INSERT INTO credit_notes(order_id,site_id,number,reason,actor_id,approver_id,restocked) VALUES(?,?,?,?,?,?,?)',[$order['id'],site(),$number,$reason,actor(),$approverId,$restock]);
    q("UPDATE orders SET status='refunded',refund_reason=?,refunded_by=?,refund_approved_by=?,refunded_at=NOW() WHERE id=?",[$reason,actor(),$approverId,$order['id']]);
    audit('order.refund',(string)$order['id'],['reason'=>$reason,'approver'=>$approverId,'credit_note'=>$number,'restock'=>$restock]);
    return ['status'=>'refunded','credit_note'=>$number];
}
