<?php
declare(strict_types=1);

/*
 * Phase 3, lot F : documents (ticket, facture A4 vérifiable), numérotation contrôlée, pilotage.
 */

/** Code de vérification d'une facture : 20 caractères hexadécimaux aléatoires (80 bits), imprimé en QR. */
function verificationCode(): string
{
    return strtoupper(bin2hex(random_bytes(10)));
}

/** Ventilation hors taxes / TVA / TTC par taux, en centimes, dans la devise de la vente. */
function taxBreakdown(array $lines): array
{
    $rates = [];
    foreach ($lines as $line) {
        $price = $line['unit_price_cdf'] ?? $line['unit_price'];
        $net = (int)round((float)$line['quantity']*(float)$price*100);
        $tax = (int)round($net*(float)$line['tax_pct']/100);
        $key = rtrim(rtrim(number_format((float)$line['tax_pct'],2,'.',''),'0'),'.');
        $rates[$key] ??= ['rate'=>$key,'net'=>0,'tax'=>0];
        $rates[$key]['net'] += $net;
        $rates[$key]['tax'] += $tax;
    }
    ksort($rates,SORT_NUMERIC);
    $net = array_sum(array_column($rates,'net'));
    $tax = array_sum(array_column($rates,'tax'));
    return [
        'rates'=>array_map(static fn($r)=>['rate'=>$r['rate'],'net'=>$r['net']/100,'tax'=>$r['tax']/100,'gross'=>($r['net']+$r['tax'])/100],array_values($rates)),
        'net'=>$net/100,'tax'=>$tax/100,'gross'=>($net+$tax)/100,
    ];
}

/** Informations légales de l'entreprise et état (remboursée, avoir) ajoutées à une facture. */
function invoiceDocument(array $invoice, array $lines): array
{
    $company = one('SELECT c.name,c.legal_name,c.rccm,c.id_nat,c.nif,c.address,c.phone,c.email FROM companies c JOIN sites s ON s.company_id=c.id WHERE s.id=?',[$invoice['site_id']]);
    $credit = q('SELECT number,reason,issued_at FROM credit_notes WHERE order_id=?',[$invoice['order_id']])->fetch();
    return ['company'=>$company,'breakdown'=>taxBreakdown($lines),'credit_note'=>$credit ?: null];
}

/** Client facturé d'une facture A4 : renseigné une seule fois, puis figé (déclencheur invoices_controlled). */
function invoiceBilling(array $d): array
{
    need('cash');
    $invoice = one('SELECT * FROM invoices WHERE site_id=? AND order_id=? FOR UPDATE',[site(),id($d,'order_id')]);
    if ($invoice['bill_to_name'] !== null) fail('Le client de cette facture est déjà renseigné : une facture émise ne se modifie pas.',409);
    $name = field($d,'name',190);
    if (mb_strlen($name) < 2) fail('Nom du client requis.');
    $nif = field($d,'nif',60,true);
    $address = field($d,'address',190,true);
    q('UPDATE invoices SET bill_to_name=?,bill_to_nif=?,bill_to_address=?,billed_by=?,billed_at=NOW() WHERE id=?',[$name,$nif,$address,actor(),$invoice['id']]);
    audit('invoice.billing',(string)$invoice['number'],['order'=>$invoice['order_id'],'name'=>$name,'nif'=>$nif]);
    return ['number'=>(int)$invoice['number']];
}

/** Vérification publique d'une facture par son code (QR). Ne renvoie aucune donnée du client. */
function publicVerify(): void
{
    $code = strtoupper(trim((string)($_GET['code'] ?? '')));
    if (!preg_match('/^[0-9A-F]{20}$/',$code)) fail('Code de vérification invalide.',404);
    $row = q('SELECT i.number,i.site_id,i.issued_at,o.status,o.total,o.total_cdf,o.cdf_rate,s.name AS site,
        COALESCE(NULLIF(c.legal_name,\'\'),c.name) AS company,c.nif,cn.number AS credit_note,cn.issued_at AS refunded_at
        FROM invoices i JOIN orders o ON o.id=i.order_id JOIN sites s ON s.id=i.site_id JOIN companies c ON c.id=s.company_id
        LEFT JOIN credit_notes cn ON cn.order_id=i.order_id WHERE i.verification_code=?',[$code])->fetch();
    if (!$row) fail('Aucune facture ne correspond à ce code.',404);
    response(['data'=>[
        'valid'=>true,
        'status'=>$row['status']==='refunded' ? 'refunded' : 'issued',
        'company'=>$row['company'],'nif'=>$row['nif'],'site'=>$row['site'],
        'number'=>documentNumber('FA',(int)$row['site_id'],(int)$row['number']),'issued_at'=>$row['issued_at'],
        'total'=>$row['total_cdf'] !== null ? (float)$row['total_cdf'] : (float)$row['total'],
        'currency'=>$row['total_cdf'] !== null ? 'CDF' : 'USD',
        'credit_note'=>$row['credit_note'] !== null ? documentNumber('AV',(int)$row['site_id'],(int)$row['credit_note']) : null,
        'refunded_at'=>$row['refunded_at'],
    ]]);
}

/** Numéro affiché d'un document : préfixe, établissement, numéro sur 6 chiffres (FA-1-000042). */
function documentNumber(string $prefix, int $site, int $number): string
{
    return sprintf('%s-%d-%06d',$prefix,$site,$number);
}

/** Contrôle d'une série numérotée : premier, dernier, nombre, trous, cohérence avec le compteur. */
function sequenceCheck(string $table, string $column, ?int $next, string $label, string $extra = ''): array
{
    $stats = one("SELECT COUNT(*) AS count,COALESCE(MIN($column),0) AS first,COALESCE(MAX($column),0) AS last FROM $table WHERE site_id=? AND $column IS NOT NULL $extra",[site()]);
    $gaps = rows("SELECT a.$column+1 AS gap_from,(SELECT MIN(b.$column) FROM $table b WHERE b.site_id=a.site_id AND b.$column>a.$column $extra)-1 AS gap_to
        FROM $table a WHERE a.site_id=? AND a.$column IS NOT NULL $extra AND a.$column<?
        AND NOT EXISTS(SELECT 1 FROM $table c WHERE c.site_id=a.site_id AND c.$column=a.$column+1) ORDER BY a.$column LIMIT 50",[site(),(int)$stats['last']]);
    if ((int)$stats['count'] > 0 && (int)$stats['first'] > 1) array_unshift($gaps,['gap_from'=>1,'gap_to'=>(int)$stats['first']-1]);
    $missing = array_sum(array_map(static fn($g)=>(int)$g['gap_to']-(int)$g['gap_from']+1,$gaps));
    $expectedNext = (int)$stats['last']+1;
    $counterOk = $next === null || (int)$stats['count'] === 0 || $next === $expectedNext;
    return ['document'=>$label,'count'=>(int)$stats['count'],'first'=>(int)$stats['first'],'last'=>(int)$stats['last'],
        'missing'=>$missing,'gaps'=>$gaps,'next'=>$next,'counter_ok'=>$counterOk,'ok'=>$missing===0 && $counterOk];
}

/** GET documents/numbering : contrôle des factures, avoirs et rapports Z de l'établissement. */
function numberingCheck(): array
{
    need('reports');
    $sequence = static fn(string $kind) => ($v = q('SELECT next_number FROM report_sequences WHERE site_id=? AND kind=?',[site(),$kind])->fetchColumn()) === false ? null : (int)$v;
    $invoiceNext = q('SELECT next_number FROM invoice_sequences WHERE site_id=?',[site()])->fetchColumn();
    $series = [
        sequenceCheck('invoices','number',$invoiceNext === false ? null : (int)$invoiceNext,'Factures et tickets'),
        sequenceCheck('credit_notes','number',$sequence('credit_note'),'Avoirs'),
        sequenceCheck('cash_sessions','z_number',$sequence('z'),'Rapports Z'),
    ];
    return ['series'=>$series,'ok'=>!in_array(false,array_column($series,'ok'),true)];
}

/** Indicateurs de pilotage du tableau de bord 1.0 (journée commerciale, caisse, stock, contrôles). */
function pilotage(): array
{
    $can = static fn($p) => context()['role']==='admin' || in_array($p,context()['permissions'],true);
    $day = businessDay();
    $site = site();
    $out = ['business_day'=>$day];
    if ($can('reports') || $can('cash')) {
        $out['sales'] = one("SELECT COUNT(*) AS tickets,COALESCE(SUM(total_cdf),0) AS total_cdf,COALESCE(SUM(total),0) AS total
            FROM orders WHERE site_id=? AND business_day=? AND status='paid'",[$site,$day]);
        $out['refunds'] = one("SELECT COUNT(*) AS count,COALESCE(SUM(total_cdf),0) AS total_cdf FROM orders WHERE site_id=? AND business_day=? AND status='refunded'",[$site,$day]);
        $out['open_sessions'] = (int)q("SELECT COUNT(*) FROM cash_sessions WHERE site_id=? AND closed_at IS NULL",[$site])->fetchColumn();
        $out['cash_gaps'] = rows("SELECT s.z_number,s.business_day,u.email,g.method,g.currency,g.difference,s.closing_note FROM (
                SELECT session_id,'cash' AS method,currency,counted-expected AS difference FROM cash_balances WHERE counted IS NOT NULL AND counted<>expected
                UNION ALL SELECT session_id,method,currency,declared-expected FROM cash_method_totals WHERE declared<>expected) g
            JOIN cash_sessions s ON s.id=g.session_id JOIN users u ON u.id=s.user_id
            WHERE s.site_id=? AND s.closed_at>=NOW()-INTERVAL 7 DAY ORDER BY s.z_number DESC,g.method,g.currency LIMIT 20",[$site]);
    }
    if ($can('stock')) {
        $out['inventories_pending'] = (int)q("SELECT COUNT(*) FROM stock_campaigns c JOIN warehouses w ON w.id=c.warehouse_id WHERE w.site_id=? AND c.state='submitted'",[$site])->fetchColumn();
        $out['transfers_in_transit'] = (int)q("SELECT COUNT(*) FROM depot_transfers t JOIN warehouses w ON w.id=t.source_id WHERE w.site_id=? AND t.status='shipped'",[$site])->fetchColumn();
    }
    if ($can('reports')) {
        $check = numberingCheck();
        $out['numbering'] = ['ok'=>$check['ok'],'missing'=>array_sum(array_column($check['series'],'missing'))];
        if (!$check['ok']) $out['numbering_series'] = $check['series'];
    }
    return $out;
}
