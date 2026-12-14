<?php
declare(strict_types=1);

function chart(): array
{
    return [
        '101'=>['Capital','equity'],'120'=>['Résultat reporté','equity'],'311'=>['Stocks','asset'],
        '401'=>['Fournisseurs','liability'],'411'=>['Clients','asset'],'443'=>['Taxes collectées','liability'],
        '521'=>['Banque','asset'],'55'=>['Mobile Money','asset'],'57'=>['Caisse','asset'],
        '471'=>['Règlements à rapprocher','asset'],'601'=>['Coût des articles vendus','expense'],
        '62'=>['Services extérieurs','expense'],'70'=>['Ventes','income'],
        '658'=>['Pertes et écarts de stock','expense'],'758'=>['Gains de stock','income'],
    ];
}

function ledgerSiteLock(): void { one('SELECT id FROM sites WHERE id=? FOR UPDATE',[site()]); }

function ensureChart(): void
{
    foreach (chart() as $code=>[$label,$class]) {
        q('INSERT IGNORE INTO gl_accounts(site_id,account,label,class) VALUES(?,?,?,?)',[site(),$code,$label,$class]);
    }
}

function cents(mixed $value): int { return (int)round((float)$value*100); }
function decimalCents(int $value): string { return sprintf('%d.%02d',intdiv($value,100),$value%100); }

function postLedger(string $journal,string $day,string $label,array $lines,?string $source=null,?int $reversed=null): int
{
    ledgerSiteLock();
    $period = q('SELECT id,closed_at FROM gl_periods WHERE site_id=? AND starts_on<=? AND ends_on>=? LIMIT 1 FOR UPDATE',[site(),$day,$day])->fetch();
    if ($period && $period['closed_at']) fail('La période comptable est clôturée.',409);
    if (!$period && $source === null) fail('Ouvrez une période correspondant à la date de l’écriture.',409);
    if (!$period && $source !== null && q('SELECT id FROM gl_periods WHERE site_id=? LIMIT 1 FOR UPDATE',[site()])->fetch()) {
        fail('Ouvrez une période comptable pour cette date avant de comptabiliser.',409);
    }
    ensureChart();
    $accounts = [];
    $d = 0;
    $c = 0;
    foreach ($lines as [$account,$debit,$credit]) {
        if ($debit < 0 || $credit < 0 || ($debit && $credit)) fail('Une ligne doit porter soit un débit, soit un crédit.');
        if (!$debit && !$credit) continue;
        $accounts[$account] ??= [0,0];
        $accounts[$account][0] += $debit;
        $accounts[$account][1] += $credit;
        $d += $debit;
        $c += $credit;
    }
    if (!$d || $d!==$c || count($accounts)<2) fail('L’écriture doit équilibrer les débits et crédits sur au moins deux comptes.');
    foreach ($accounts as $account=>[$debit,$credit]) {
        $row = one('SELECT active FROM gl_accounts WHERE site_id=? AND account=?',[site(),$account]);
        if (!$row['active'] && !$reversed) fail('Compte inactif : '.$account);
        if ($debit && $credit) fail('Utilisez un seul sens par compte dans la même écriture.');
    }
    $key = insert('INSERT INTO gl_entries(site_id,period_id,journal,booked_on,label,source,reversed_id,actor_id) VALUES(?,?,?,?,?,?,?,?)',[
        site(),$period?$period['id']:null,$journal,$day,$label,$source,$reversed,actor(),
    ]);
    foreach ($accounts as $account=>[$debit,$credit]) q('INSERT INTO gl_lines VALUES(?,?,?,?,?)',[$key,site(),$account,decimalCents($debit),decimalCents($credit)]);
    return $key;
}

function ledgerMethod(string $method): string
{
    return match ($method) {
        'cash'=>'57','mpesa','airtel','orange'=>'55','card','transfer'=>'521','credit'=>'411',default=>'471',
    };
}

function ledgerSale(int $order): void
{
    $sale = one('SELECT cdf_rate,total FROM orders WHERE id=?',[$order]);
    $rows = rows('SELECT quantity,unit_price,unit_price_cdf,tax_pct,unit_cost FROM order_lines WHERE order_id=?',[$order]);
    $tax = $revenue = $cost = $netCdf = 0;
    foreach ($rows as $row) {
        $net = cents($row['quantity']*$row['unit_price']);
        $gross = cents($row['quantity']*$row['unit_price']*(1+$row['tax_pct']/100));
        $netCdf += cents($row['quantity']*($row['unit_price_cdf'] ?? 0));
        $revenue += $net;
        $tax += $gross-$net;
        $cost += cents($row['quantity']*$row['unit_cost']);
    }
    if ($sale['cdf_rate'] !== null) {
        $revenue = (int)round($netCdf/$sale['cdf_rate']);
        $tax = cents($sale['total'])-$revenue;
    }
    $lines = [['70',0,$revenue],['443',0,$tax]];
    $received = [];
    foreach (rows("SELECT method,base_amount FROM payments WHERE order_id=? AND kind<>'refund'",[$order]) as $payment) {
        $account = ledgerMethod($payment['method']);
        $received[$account] = ($received[$account] ?? 0) + cents($payment['base_amount']);
    }
    foreach ($received as $account=>$amount) if ($amount > 0) $lines[] = [$account,$amount,0];
    if ($revenue+$tax > 0) postLedger('VE',date('Y-m-d'),'Vente CMD-'.$order,$lines,'sale:'.$order);
    if ($cost > 0) postLedger('OD',date('Y-m-d'),'Coût de la vente CMD-'.$order,[['601',$cost,0],['311',0,$cost]],'cogs:'.$order);
}

function ledgerCredit(int $key,string $method,float $base): void
{
    postLedger($method==='cash'?'CA':'BQ',date('Y-m-d'),'Recouvrement client nº '.$key,[
        [ledgerMethod($method),cents($base),0],['411',0,cents($base)],
    ],'credit:'.$key);
}

function ledgerStockReceipt(int $key,int $movement,float $amount): void
{
    if (cents($amount) <= 0) return;
    postLedger('AC',date('Y-m-d'),'Réception fournisseur BC-'.$key,[
        ['311',cents($amount),0],['401',0,cents($amount)],
    ],'purchase:'.$movement);
}

function ledgerStockAdjustment(int $movement,int $amount,string $contra,string $label): void
{
    if (!$amount) return;
    $value = abs($amount);
    $lines = $amount > 0 ? [['311',$value,0],[$contra,0,$value]] : [[$contra,$value,0],['311',0,$value]];
    postLedger('OD',date('Y-m-d'),$label.' · mouvement '.$movement,$lines,'stock:'.$movement);
}

function supplierPosition(?int $purchase = null): array
{
    $params = $purchase ? [site(),$purchase] : [site()];
    $scope = $purchase ? ' AND b.id=?' : '';
    return rows("SELECT b.id,s.name AS supplier,
      COALESCE((SELECT SUM(l.credit) FROM stock_movements m JOIN gl_entries e ON e.source=CONCAT('purchase:',m.id) AND e.site_id=w.site_id
        JOIN gl_lines l ON l.entry_id=e.id AND l.account='401' WHERE m.warehouse_id=b.warehouse_id AND m.reference=CONCAT('BC-',b.id)
        AND NOT EXISTS (SELECT 1 FROM gl_entries r WHERE r.reversed_id=e.id)),0) AS booked,
      COALESCE((SELECT SUM(t.amount) FROM supplier_settlements t WHERE t.purchase_id=b.id
        AND NOT EXISTS (SELECT 1 FROM gl_entries r WHERE r.reversed_id=t.entry_id)),0) AS settled
      FROM purchase_orders b JOIN suppliers s ON s.id=b.supplier_id JOIN warehouses w ON w.id=b.warehouse_id
      WHERE w.site_id=? AND b.status IN ('partial','received')$scope ORDER BY b.id DESC LIMIT 250",$params);
}

function ledgerAction(array $d): array
{
    need('accounting');
    $action = choice($d,'action',['account','period','close','entry','reverse','book_expense','settle_supplier']);
    if ($action === 'book_expense') scoped('expenses',id($d,'id'),true);
    ledgerSiteLock();
    if ($action==='account') {
        ensureChart();
        $key = field($d,'account',16);
        if (!preg_match('/^[1-9][0-9.]{0,15}$/D',$key)) fail('Code de compte invalide.');
        $class = choice($d,'class',['asset','liability','equity','income','expense']);
        $old = q('SELECT class FROM gl_accounts WHERE site_id=? AND account=?',[site(),$key])->fetch();
        if ($old && $old['class']!==$class && (isset(chart()[$key]) || q('SELECT entry_id FROM gl_lines WHERE site_id=? AND account=? LIMIT 1',[site(),$key])->fetch())) fail('La classe de ce compte est verrouillée.');
        $active = choice($d,'active',['0','1']);
        if ($active==='0' && isset(chart()[$key])) fail('Ce compte est utilisé automatiquement.');
        q('INSERT INTO gl_accounts VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE label=VALUES(label),class=VALUES(class),active=VALUES(active)',[site(),$key,field($d,'label'),$class,(int)$active]);
    } elseif ($action==='period') {
        $from = dateField($d,'starts_on');
        $to = dateField($d,'ends_on');
        if ($to<$from || q('SELECT id FROM gl_periods WHERE site_id=? AND starts_on<=? AND ends_on>=? LIMIT 1 FOR UPDATE',[site(),$to,$from])->fetch()) fail('Période inversée ou chevauchante.',409);
        $key = insert('INSERT INTO gl_periods(site_id,title,starts_on,ends_on) VALUES(?,?,?,?)',[site(),field($d,'title',100),$from,$to]);
        q('UPDATE gl_entries SET period_id=? WHERE site_id=? AND period_id IS NULL AND booked_on BETWEEN ? AND ?',[$key,site(),$from,$to]);
    } elseif ($action==='close') {
        $key = id($d,'id');
        $period = scoped('gl_periods',$key,true);
        if ($period['closed_at']) fail('Période déjà clôturée.',409);
        if ($period['ends_on']>=date('Y-m-d')) fail('La période doit être terminée avant clôture.');
        q('UPDATE gl_periods SET closed_at=NOW() WHERE id=?',[$key]);
    } elseif ($action==='book_expense' || $action==='settle_supplier') {
        $day = dateField($d,'booked_on');
        if ($day>date('Y-m-d')) fail('Date future non autorisée.');
        one('SELECT id FROM gl_periods WHERE site_id=? AND starts_on<=? AND ends_on>=? LIMIT 1 FOR UPDATE',[site(),$day,$day]);
        $fund = choice($d,'fund',['521','55','57']);
        if ($action==='book_expense') {
            $expense = scoped('expenses',id($d,'id'),true);
            if ($day < $expense['incurred_on']) fail('La date comptable précède la dépense.');
            ensureChart();
            $account = field($d,'account',16);
            one("SELECT account FROM gl_accounts WHERE site_id=? AND account=? AND class='expense' AND active=1",[site(),$account]);
            $amount = cents($expense['amount']);
            $key = postLedger($fund==='57'?'CA':'BQ',$day,'Dépense #'.$expense['id'].' · '.field($d,'reference',100),[
                [$account,$amount,0],[$fund,0,$amount],
            ],'expense:'.$expense['id']);
        } else {
            $purchase = id($d,'id');
            $position = supplierPosition($purchase)[0] ?? null;
            if (!$position) fail('Bon fournisseur introuvable.',404);
            $amount = cents(number($d,'amount',0.01));
            if ($amount>cents($position['booked'])-cents($position['settled'])) fail('Montant supérieur à la dette de ce bon.',409);
            $reference = field($d,'reference',100);
            $settle = insert('INSERT INTO supplier_settlements(purchase_id,amount,paid_on,reference) VALUES(?,?,?,?)',[
                $purchase,decimalCents($amount),$day,$reference,
            ]);
            $key = postLedger($fund==='57'?'CA':'BQ',$day,'Fournisseur BC-'.$purchase.' · '.$reference,[['401',$amount,0],[$fund,0,$amount]],'supplier:'.$settle);
            q('UPDATE supplier_settlements SET entry_id=? WHERE id=?',[$key,$settle]);
        }
    } else {
        $day = dateField($d,'booked_on');
        if ($day > date('Y-m-d')) fail('Date future non autorisée.');
        if ($action==='reverse') {
            $original = scoped('gl_entries',id($d,'id'),true);
            if (str_starts_with($original['source'] ?? '','purchase:')) {
                $movement = (int)substr($original['source'],9);
                $receipt = one('SELECT reference FROM stock_movements WHERE id=?',[$movement]);
                $position = supplierPosition((int)substr($receipt['reference'],3))[0] ?? null;
                $originalValue = one("SELECT credit FROM gl_lines WHERE entry_id=? AND account='401'",[$original['id']]);
                if ($position && cents($position['booked'])-cents($originalValue['credit'])<cents($position['settled'])) {
                    fail('Contrepassez le règlement fournisseur concerné avant la réception.',409);
                }
            }
            if ($original['reversed_id'] || q('SELECT id FROM gl_entries WHERE reversed_id=?',[$original['id']])->fetch()) fail('Écriture déjà contrepassée ou de contrepassation.',409);
            if ($day < $original['booked_on']) fail('La date doit suivre l’écriture d’origine.');
            $lines = array_map(static fn($l)=>[$l['account'],cents($l['credit']),cents($l['debit'])],
                rows('SELECT account,debit,credit FROM gl_lines WHERE entry_id=?',[$original['id']]));
            $reason = field($d,'label',100);
            $key = postLedger('OD',$day,'Contrepassation '.$original['id'].' · '.$reason,$lines,null,(int)$original['id']);
        } else {
            $lines = [];
            foreach (items($d,'lines',60) as $line) {
                $lines[] = [field($line,'account',16),cents(number($line,'debit')),cents(number($line,'credit'))];
            }
            $key = postLedger(choice($d,'journal',['VE','CA','BQ','AC','OD','AN']),$day,field($d,'label'),$lines);
        }
    }
    audit('accounting.'.$action,(string)$key);
    return ['id'=>$key];
}

function ledgerView(): array
{
    need('accounting');
    $from = dateField($_GET,'from',true) ?? date('Y-01-01');
    $to = dateField($_GET,'to',true) ?? date('Y-m-d');
    if ($to < $from) fail('Période inversée.');
    $periods = rows('SELECT * FROM gl_periods WHERE site_id=? ORDER BY starts_on DESC',[site()]);
    $accounts = rows('SELECT account,label,class,active FROM gl_accounts WHERE site_id=? ORDER BY account',[site()]);
    if (!$accounts) foreach (chart() as $code=>[$label,$class]) $accounts[] = ['account'=>(string)$code,'label'=>$label,'class'=>$class,'active'=>1];
    $entries = rows('SELECT e.id,e.journal,e.booked_on,e.label,e.source,e.reversed_id,l.account,l.debit,l.credit FROM gl_entries e
        JOIN gl_lines l ON l.entry_id=e.id WHERE e.site_id=? AND e.booked_on BETWEEN ? AND ? ORDER BY e.booked_on,e.id,l.account',[site(),$from,$to]);
    $balances = rows('SELECT a.account,a.label,a.class,
        SUM(CASE WHEN e.booked_on<? THEN l.debit-l.credit ELSE 0 END) AS opening,
        SUM(CASE WHEN e.booked_on>=? THEN l.debit ELSE 0 END) AS debit,
        SUM(CASE WHEN e.booked_on>=? THEN l.credit ELSE 0 END) AS credit,
        SUM(l.debit-l.credit) AS balance FROM gl_accounts a JOIN gl_lines l ON l.account=a.account AND l.site_id=a.site_id
        JOIN gl_entries e ON e.id=l.entry_id WHERE a.site_id=? AND e.booked_on<=? GROUP BY a.account,a.label,a.class ORDER BY a.account',
        [$from,$from,$from,site(),$to]);
    $suppliers = supplierPosition();
    $expenses = rows("SELECT x.id,x.label,x.amount,x.incurred_on FROM expenses x WHERE x.site_id=? AND NOT EXISTS(
        SELECT 1 FROM gl_entries e WHERE e.site_id=x.site_id AND e.source=CONCAT('expense:',x.id)) ORDER BY x.incurred_on DESC LIMIT 200",[site()]);
    return compact('entries','accounts','periods','balances','from','to','suppliers','expenses');
}
