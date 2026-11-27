<?php
declare(strict_types=1);

function canManageWaitstaff(): bool
{
    $ctx = context();
    return $ctx['role'] === 'admin' || in_array('waitstaff',$ctx['permissions'],true);
}

function waitstaffForPos(): array
{
    $where = canManageWaitstaff() ? '' : ' AND w.user_id=?';
    $params = $where ? [site(),actor()] : [site()];
    return rows("SELECT w.id,w.name,w.code FROM waitstaff w
        WHERE w.site_id=? AND w.active=1 AND (w.user_id IS NULL OR EXISTS(
            SELECT 1 FROM users u JOIN user_sites s ON s.user_id=u.id
            WHERE u.id=w.user_id AND u.active=1 AND s.site_id=w.site_id
        ))$where ORDER BY w.name,w.id",$params);
}

function staffForOrder(array $data): ?array
{
    $selected = empty($data['waiter_id']) ? null : id($data,'waiter_id');
    if ($selected !== null && canManageWaitstaff()) return activeWaiter($selected);
    $profile = q('SELECT id,name FROM waitstaff WHERE site_id=? AND user_id=? AND active=1 FOR UPDATE',[site(),actor()])->fetch();
    if ($selected !== null && (int)($profile['id'] ?? 0)!==$selected) fail('Vous pouvez uniquement utiliser votre fiche de salle.',403);
    return $profile ?: null;
}

function activeWaiter(int $id): array
{
    $staff = scoped('waitstaff',$id,true);
    if (!$staff['active'] || ($staff['user_id'] && !q(
        'SELECT u.id FROM users u JOIN user_sites s ON u.id=s.user_id WHERE u.id=? AND s.site_id=? AND u.active=1',
        [$staff['user_id'],site()]
    )->fetch())) fail('Cette fiche de salle est inactive ou son compte est indisponible.',409);
    return $staff;
}

function waitstaffSave(array $data): array
{
    need('waitstaff');
    $code = strtoupper(field($data,'code',32));
    if (!preg_match('/^[A-Z0-9][A-Z0-9_-]*$/D',$code)) fail('Le code accepte les lettres, chiffres, tirets et traits de soulignement.');
    $user = empty($data['user_id']) ? null : id($data,'user_id');
    if ($user !== null) one('SELECT u.id FROM users u JOIN user_sites s ON u.id=s.user_id WHERE u.id=? AND s.site_id=? AND u.active=1',[$user,site()]);
    $fields = [field($data,'name'),$code,field($data,'phone',60,true),$user,(int)choice($data,'active',['0','1'])];
    if (empty($data['id'])) {
        $id = insert('INSERT INTO waitstaff(name,code,phone,user_id,active,site_id) VALUES(?,?,?,?,?,?)',[...$fields,site()]);
    } else {
        $id = id($data,'id');
        scoped('waitstaff',$id,true);
        q('UPDATE waitstaff SET name=?,code=?,phone=?,user_id=?,active=? WHERE id=?',[...$fields,$id]);
    }
    audit('waitstaff.save',(string)$id,['active'=>$fields[4],'linked_user'=>$user]);
    return ['id'=>$id];
}

function waitstaffAssign(array $data): array
{
    need('waitstaff');
    $order = scoped('orders',id($data,'id'),true);
    if ($order['status']!=='open') fail('Seules les commandes ouvertes peuvent être réaffectées.',409);
    $reason = field($data,'reason',150);
    $selected = empty($data['waiter_id']) ? null : activeWaiter(id($data,'waiter_id'));
    q('UPDATE orders SET waiter_id=?,waiter_name=? WHERE id=?',[$selected['id'] ?? null,$selected['name'] ?? null,$order['id']]);
    audit('waitstaff.assign',(string)$order['id'],['previous'=>$order['waiter_id'],'new'=>$selected['id'] ?? null,'reason'=>$reason]);
    return ['id'=>$order['id']];
}

function waitstaffView(): array
{
    need('waitstaff');
    $from = dateField($_GET,'from',true) ?? date('Y-m-01');
    $to = dateField($_GET,'to',true) ?? date('Y-m-d');
    if ($from>$to || (new DateTimeImmutable($from))->diff(new DateTimeImmutable($to))->days>366) fail('Sélectionnez une période de 367 jours maximum.');
    $staff = rows('SELECT w.*,u.email FROM waitstaff w LEFT JOIN users u ON u.id=w.user_id WHERE w.site_id=? ORDER BY w.active DESC,w.name',[site()]);
    $accounts = rows('SELECT u.id,u.email,u.display_name FROM users u JOIN user_sites s ON s.user_id=u.id WHERE s.site_id=? AND u.active=1 ORDER BY u.email',[site()]);
    $summary = rows("SELECT w.id,w.name,w.code,COUNT(o.id) AS orders_count,
        SUM(CASE WHEN o.status='open' THEN 1 ELSE 0 END) AS open_count,
        SUM(CASE WHEN o.status='cancelled' THEN 1 ELSE 0 END) AS cancelled_count,
        SUM(CASE WHEN o.status='paid' THEN 1 ELSE 0 END) AS paid_count,
        SUM(CASE WHEN o.status='paid' THEN COALESCE(o.total_cdf,0) ELSE 0 END) AS revenue_cdf
        FROM waitstaff w LEFT JOIN orders o ON o.site_id=w.site_id AND o.waiter_id=w.id
        AND o.created_at>=? AND o.created_at<DATE_ADD(?,INTERVAL 1 DAY)
        WHERE w.site_id=? GROUP BY w.id,w.name,w.code ORDER BY revenue_cdf DESC,w.name",[$from,$to,site()]);
    return compact('staff','accounts','summary','from','to');
}
