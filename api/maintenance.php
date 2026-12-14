<?php
declare(strict_types=1);

const MAINTENANCE_MAX_BYTES = 4 * 1024 * 1024;

// Parent tables precede children. This list is also the exact scope of a reset.
const OPERATIONAL_TABLES = [
    'stock_levels','batches','stock_movements','movement_batches',
    'purchase_orders','purchase_lines','inventories','stock_campaigns','stock_campaign_lines',
    'reservations','orders','order_lines','cash_sessions','cash_balances','payments','invoices',
    'credit_receipts','expenses','shifts','operations','gl_periods','gl_entries','gl_lines',
    'supplier_settlements','asset_levels','asset_movements','depot_transfers','depot_transfer_lines','depot_transfer_batches',
    'purchase_receipts','fiscal_closures','credit_notes','cash_counts','cash_method_totals','report_sequences',
];

function isSuperAdmin(array $account): bool
{
    $ids = array_map('strval',config()['superadmin_user_ids'] ?? []);
    return $account['role'] === 'admin' && in_array((string)$account['id'],$ids,true);
}

function needSuperAdmin(): void
{
    if (!isSuperAdmin(['id'=>actor(),'role'=>context()['role']])) fail('Accès réservé au SuperAdmin.',403);
}

function maintenanceLock(bool $exclusive): void
{
    one('SELECT id FROM maintenance_gate WHERE id=1 '.($exclusive?'FOR UPDATE':'LOCK IN SHARE MODE'));
}

function maintenanceKey(): string
{
    $key = config()['maintenance_backup_key'] ?? '';
    if (!is_string($key) || !preg_match('/^[a-f0-9]{64}$/iD',$key)) {
        fail('Configurez la clé de sauvegarde dans config.php.',409);
    }
    return hex2bin($key);
}

function confirmMaintenance(array $data, string $expected): void
{
    if (field($data,'confirmation',40)!==$expected) fail('Texte de confirmation incorrect.');
    $account = one('SELECT id,role,password_hash FROM users WHERE id=? AND active=1',[actor()]);
    $password = $data['password'] ?? null;
    if (!isSuperAdmin($account) || !is_string($password) || strlen($password)>72
        || !password_verify($password,$account['password_hash'])) fail('Réauthentification refusée.',403);
}

function fiscalPreview(string $from,string $to): array
{
    if ($from>$to || $to>=date('Y-m-d')) fail('Choisissez un exercice terminé et des dates valides.');
    $periods = rows('SELECT id,starts_on,ends_on FROM gl_periods WHERE site_id=? AND starts_on<=? AND ends_on>=? ORDER BY starts_on',[site(),$to,$from]);
    $next = $from;
    foreach ($periods as $period) {
        if ($period['starts_on']!==$next || $period['ends_on']>$to) fail('Les périodes doivent couvrir exactement l’exercice, sans interruption.',409);
        $next = (new DateTimeImmutable($period['ends_on']))->modify('+1 day')->format('Y-m-d');
    }
    if (!$periods || $next!==(new DateTimeImmutable($to))->modify('+1 day')->format('Y-m-d')) {
        fail('Créez toutes les périodes de l’exercice en comptabilité.',409);
    }
    $totals = one("SELECT COUNT(DISTINCT e.id) AS entry_count, COALESCE(SUM(l.debit),0) AS debit,
        COALESCE(SUM(l.credit),0) AS credit, COALESCE(SUM(l.debit),0)=COALESCE(SUM(l.credit),0) AS balanced,
        COALESCE(SUM(CASE WHEN a.class IN ('income','expense') THEN l.credit-l.debit ELSE 0 END),0) AS net_result
        FROM gl_entries e LEFT JOIN gl_lines l ON l.site_id=e.site_id AND l.entry_id=e.id
        LEFT JOIN gl_accounts a ON a.site_id=l.site_id AND a.account=l.account
        WHERE e.site_id=? AND e.booked_on BETWEEN ? AND ?",[site(),$from,$to]);
    return ['period_count'=>count($periods),'starts_on'=>$from,'ends_on'=>$to]+$totals;
}

function fiscalAction(array $data): array
{
    needSuperAdmin();
    $from = dateField($data,'starts_on');
    $to = dateField($data,'ends_on');
    if (choice($data,'action',['preview','close'])==='preview') {
        ledgerSiteLock();
        $preview = fiscalPreview($from,$to);
        return $preview+['preview_key'=>hash('sha256',json_encode($preview,JSON_THROW_ON_ERROR))];
    }
    confirmMaintenance($data,'CLOTURER');
    ledgerSiteLock();
    if (q('SELECT id FROM fiscal_closures WHERE site_id=? AND starts_on<=? AND ends_on>=?',[site(),$to,$from])->fetchColumn()) {
        fail('Un exercice déjà clôturé chevauche ces dates.',409);
    }
    $totals = fiscalPreview($from,$to);
    if (!$totals['balanced']) fail('Le journal est déséquilibré.',409);
    if (!hash_equals(hash('sha256',json_encode($totals,JSON_THROW_ON_ERROR)),field($data,'preview_key',64))) {
        fail('Les totaux ont changé. Relancez l’aperçu.',409);
    }
    q('UPDATE gl_periods SET closed_at=COALESCE(closed_at,NOW()) WHERE site_id=? AND starts_on>=? AND ends_on<=?',[site(),$from,$to]);
    $id = insert('INSERT INTO fiscal_closures(site_id,starts_on,ends_on,period_count,entry_count,debit,credit,net_result,closed_by)
        VALUES(?,?,?,?,?,?,?,?,?)',[site(),$from,$to,$totals['period_count'],$totals['entry_count'],$totals['debit'],$totals['credit'],$totals['net_result'],actor()]);
    audit('fiscal.close',(string)$id,$totals);
    return ['id'=>$id];
}

function fiscalView(): array
{
    needSuperAdmin();
    return ['closures'=>rows('SELECT starts_on,ends_on,period_count,entry_count,debit,credit,net_result,closed_at
        FROM fiscal_closures WHERE site_id=? ORDER BY starts_on DESC',[site()])];
}

function maintenanceView(): array
{
    needSuperAdmin();
    return [
        'connection'=>one('SELECT DATABASE() AS name, VERSION() AS version'),
        'backups'=>rows('SELECT id,kind,created_at,OCTET_LENGTH(payload) AS bytes FROM maintenance_backups ORDER BY id DESC LIMIT 100'),
        'backup_configured'=>preg_match('/^[a-f0-9]{64}$/iD',(string)(config()['maintenance_backup_key'] ?? ''))===1,
    ];
}

function maintenanceSnapshot(string $kind): int
{
    $key = maintenanceKey();
    $tables = [];
    $size = 0;
    foreach (OPERATIONAL_TABLES as $table) {
        $stmt = q('SELECT * FROM '.$table.($table==='gl_entries'?' ORDER BY id':'').' LIMIT 20001');
        $data = $stmt->fetchAll();
        if (count($data)>20000) fail('Volume trop important pour cette sauvegarde. Utilisez un export MySQL hors application.',413);
        $size += strlen(json_encode($data,JSON_THROW_ON_ERROR));
        if ($size>MAINTENANCE_MAX_BYTES) fail('Sauvegarde trop volumineuse. Utilisez un export MySQL hors application.',413);
        $tables[$table] = $data;
    }
    $customers = rows('SELECT id,balance,points FROM customers LIMIT 20001');
    if (count($customers)>20000) fail('Volume trop important pour cette sauvegarde.',413);
    $payload = json_encode(['format'=>'resbev-operations-v1','tables'=>$tables,'customers'=>$customers],JSON_THROW_ON_ERROR);
    if (strlen($payload)>MAINTENANCE_MAX_BYTES) fail('Sauvegarde trop volumineuse.',413);
    $envelope = json_encode(['payload'=>base64_encode($payload),'signature'=>hash_hmac('sha256',$payload,$key)],JSON_THROW_ON_ERROR);
    return insert('INSERT INTO maintenance_backups(actor_id,kind,payload) VALUES(?,?,?)',[actor(),$kind,$envelope]);
}

function maintenanceDownload(): never
{
    needSuperAdmin();
    $id = id($_GET,'id');
    $file = one('SELECT payload FROM maintenance_backups WHERE id=?',[$id]);
    header('Content-Type: application/json');
    header('Content-Disposition: attachment; filename="resbev-sauvegarde-'.$id.'.json"');
    echo $file['payload'];
    exit;
}

function maintenanceRead(array $data): array
{
    if (!empty($data['backup_id'])) {
        $file = one('SELECT payload FROM maintenance_backups WHERE id=?',[id($data,'backup_id')]);
        $data = json_decode($file['payload'],true,32,JSON_THROW_ON_ERROR);
    }
    $encoded = field($data,'payload',6*1024*1024);
    $signature = field($data,'signature',64);
    $payload = base64_decode($encoded,true);
    if ($payload===false || strlen($payload)>MAINTENANCE_MAX_BYTES
        || !hash_equals(hash_hmac('sha256',$payload,maintenanceKey()),$signature)) fail('Sauvegarde invalide ou signature incorrecte.');
    $snapshot = json_decode($payload,true,32,JSON_THROW_ON_ERROR);
    if (($snapshot['format'] ?? null)!=='resbev-operations-v1'
        || array_keys($snapshot['tables'] ?? [])!==OPERATIONAL_TABLES
        || !is_array($snapshot['customers'] ?? null)) fail('Format de sauvegarde incompatible.');
    foreach (OPERATIONAL_TABLES as $table) {
        $columns = array_column(rows('SHOW COLUMNS FROM '.$table),'Field');
        foreach ($snapshot['tables'][$table] as $row) {
            if (array_keys($row)!==$columns) fail('Le schéma de la sauvegarde diffère du schéma installé.',409);
        }
    }
    return $snapshot;
}

function maintenanceAction(array $data): array
{
    needSuperAdmin();
    $action = choice($data,'action',['backup','restore','purge']);
    $phrase = ['backup'=>'SAUVEGARDER','restore'=>'RESTAURER','purge'=>'VIDER'][$action];
    confirmMaintenance($data,$phrase);
    if ($action==='backup') {
        $id = maintenanceSnapshot('manuel');
        audit('maintenance.backup',(string)$id);
        return ['backup_id'=>$id];
    }
    if (q('SELECT id FROM cash_sessions WHERE closed_at IS NULL LIMIT 1')->fetchColumn()) {
        fail('Clôturez les caisses ouvertes avant la maintenance.',409);
    }
    $snapshot = $action==='restore' ? maintenanceRead($data) : null;
    $safety = maintenanceSnapshot('avant-'.$action);
    q('UPDATE gl_entries SET reversed_id=NULL WHERE reversed_id IS NOT NULL');
    // Le registre des mouvements refuse toute suppression hors maintenance (déclencheur 3.0-stock).
    q('SET @resbev_maintenance=1');
    foreach (array_reverse(OPERATIONAL_TABLES) as $table) q('DELETE FROM '.$table);
    q('SET @resbev_maintenance=0');
    q('UPDATE customers SET balance=0,points=0');
    if ($snapshot !== null) {
        foreach ($snapshot['tables'] as $table=>$records) {
            if (!$records) continue;
            $columns = implode(',',array_map(static fn($name)=>'`'.$name.'`',array_keys($records[0])));
            $params = implode(',',array_fill(0,count($records[0]),'?'));
            $insert = db()->prepare("INSERT INTO $table ($columns) VALUES ($params)");
            foreach ($records as $row) $insert->execute(array_values($row));
        }
        q('INSERT INTO invoice_sequences(site_id,next_number)
            SELECT site_id,MAX(number)+1 FROM invoices GROUP BY site_id
            ON DUPLICATE KEY UPDATE next_number=GREATEST(next_number,VALUES(next_number))');
        foreach ($snapshot['customers'] as $customer) {
            q('UPDATE customers SET balance=?,points=? WHERE id=?',[$customer['balance'],$customer['points'],$customer['id']]);
        }
    }
    audit('maintenance.'.$action,(string)$safety,['scope'=>'all_sites_operations']);
    return ['backup_id'=>$safety];
}
