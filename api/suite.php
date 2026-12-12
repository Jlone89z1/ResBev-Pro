<?php
declare(strict_types=1);

function lotDirectory(bool $expiryOnly = false): array
{
    need('stock');
    $paged = isset($_GET['paged']);
    $params = [site()];
    $where = 'w.site_id=? AND b.qty>0';
    if ($paged) {
        $page = isset($_GET['page']) ? id($_GET,'page') : 1;
        $size = directoryPageSize(25);
        if ($page > 100000) fail('Page hors limites.');
        $query = field($_GET,'q',150,true);
        if ($query !== '') {
            $where .= ' AND (INSTR(LOWER(b.lot),LOWER(?))>0 OR INSTR(LOWER(p.sku),LOWER(?))>0 OR INSTR(LOWER(p.name),LOWER(?))>0)';
            array_push($params,$query,$query,$query);
        }
        if (!empty($_GET['warehouse'])) {
            $where .= ' AND w.id=?';
            $params[] = id($_GET,'warehouse');
        }
        if ($expiryOnly) $where .= ' AND b.expires_on<=CURDATE()+INTERVAL 30 DAY';
        $status = field($_GET,'status',30,true);
        $where .= match ($status) {
            'expired' => ' AND b.expires_on<CURDATE()',
            'soon' => ' AND b.expires_on BETWEEN CURDATE() AND CURDATE()+INTERVAL 30 DAY',
            'ok' => ' AND b.expires_on>CURDATE()+INTERVAL 30 DAY',
            'undated' => ' AND b.expires_on IS NULL',
            '' => '',
            default => fail('Statut de lot inconnu.'),
        };
    }
    $base = ' FROM batches b JOIN products p ON p.id=b.product_id JOIN warehouses w ON w.id=b.warehouse_id WHERE '.$where;
    if ($paged) {
        $total = (int)q('SELECT COUNT(*)'.$base,$params)->fetchColumn();
        $page = min($page,max(1,(int)ceil($total/$size)));
    }
    $limit = $paged ? ' LIMIT '.$size.' OFFSET '.(($page-1)*$size) : '';
    $lots = rows('SELECT b.id,b.lot,b.qty,b.expires_on,p.id AS product_id,p.sku,p.name,w.name AS warehouse'
        .$base.' ORDER BY b.expires_on IS NULL,b.expires_on,b.id'.$limit,$params);
    return [
        'today'=>date('Y-m-d'),
        'warehouses'=>rows('SELECT id,name,kind FROM warehouses WHERE site_id=? ORDER BY name',[site()]),
        'lots'=>$lots,'total'=>$total??count($lots),'page'=>$page??1,
        'more'=>$paged && $page*$size<$total,
    ];
}

function customerDirectory(): array
{
    need('pos');
    if (isset($_GET['id'])) {
        $id = (int)scoped('customers',id($_GET,'id'))['id'];
        return ['purchases'=>rows("SELECT o.id AS order_id,i.number,i.issued_at,o.total,o.total_cdf,o.waiter_name
            FROM orders o JOIN invoices i ON i.order_id=o.id AND i.site_id=o.site_id
            WHERE o.site_id=? AND o.customer_id=? AND o.status='paid' ORDER BY i.issued_at DESC,i.id DESC LIMIT 100",[site(),$id])];
    }
    return ['customers'=>rows("SELECT c.*,COALESCE(h.purchase_count,0) AS purchase_count,
        COALESCE(h.spent_cdf,0) AS spent_cdf,h.last_purchase
        FROM customers c LEFT JOIN (
            SELECT o.customer_id,COUNT(*) AS purchase_count,SUM(o.total_cdf) AS spent_cdf,MAX(i.issued_at) AS last_purchase
            FROM orders o JOIN invoices i ON i.order_id=o.id AND i.site_id=o.site_id
            WHERE o.site_id=? AND o.status='paid' AND o.customer_id IS NOT NULL GROUP BY o.customer_id
        ) h ON h.customer_id=c.id WHERE c.site_id=? ORDER BY c.name,c.id",[site(),site()])];
}

function siteDirectory(): array
{
    need('stock');
    return ['establishment'=>one('SELECT name FROM sites WHERE id=?',[site()]),
        'warehouses'=>rows('SELECT id,name,kind FROM warehouses WHERE site_id=? ORDER BY name',[site()])];
}

function importKinshasaDrinks(): array
{
    need('catalog');
    $records = json_decode(file_get_contents(__DIR__.'/../database/boissons-kinshasa.json'),true,32,JSON_THROW_ON_ERROR);
    $added = 0;
    foreach ($records as $record) {
        $existing = q("SELECT id FROM products WHERE company_id=? AND (sku=? OR (name=? AND (brand='' OR brand=?))
            OR (supplier_barcode=? AND supplier_barcode IS NOT NULL)) LIMIT 1",[
            company(),$record['sku'],$record['name'],$record['brand'],$record['supplier_barcode'],
        ])->fetch();
        if ($existing) continue;
        master($record+['table'=>'products','station'=>'bar','min_stock'=>0,'lead_days'=>3,'active'=>'1']);
        $added++;
    }
    return ['added'=>$added,'skipped'=>count($records)-$added,'total'=>count($records)];
}
