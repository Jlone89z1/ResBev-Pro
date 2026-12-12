<?php
declare(strict_types=1);

function productHistoryPermissions(): array
{
    $ctx = context();
    $admin = $ctx['role'] === 'admin';
    $stock = $admin || in_array('stock',$ctx['permissions'],true);
    $sales = $admin || in_array('reports',$ctx['permissions'],true);
    if (!$stock && !$sales) fail('Accès réservé aux stocks et aux rapports.',403);
    return ['stock'=>$stock,'sales'=>$sales];
}

function productHistory(): array
{
    $access = productHistoryPermissions();
    $warehouses = rows('SELECT id,name,kind FROM warehouses WHERE site_id=? ORDER BY name',[site()]);
    $products = rows('SELECT id,name,sku,base_unit,active FROM products WHERE company_id=? ORDER BY active DESC,name,id',[company()]);
    $from = dateField($_GET,'from',true) ?? date('Y-m-01');
    $to = dateField($_GET,'to',true) ?? date('Y-m-d');
    if ($from>$to || $to>date('Y-m-d') || (new DateTimeImmutable($from))->diff(new DateTimeImmutable($to))->days>366) {
        fail('Choisissez une période de 367 jours maximum, sans date future.');
    }
    $response = compact('access','products','warehouses','from','to');
    if (!isset($_GET['product_id'])) return $response;
    $product = one('SELECT id,name,sku,base_unit,active FROM products WHERE id=? AND company_id=?',[id($_GET,'product_id'),company()]);
    $warehouse = empty($_GET['warehouse_id']) ? 0 : (int)scoped('warehouses',id($_GET,'warehouse_id'))['id'];
    $nextDay = (new DateTimeImmutable($to))->modify('+1 day')->format('Y-m-d');
    $movementPage = isset($_GET['movement_page']) ? id($_GET,'movement_page') : 1;
    $salesPage = isset($_GET['sales_page']) ? id($_GET,'sales_page') : 1;
    if ($movementPage>100000 || $salesPage>100000) fail('Numéro de page hors limites.');
    $movementSize = historyPageSize('movement_size');
    $salesSize = historyPageSize('sales_size');
    $response += ['movement_size'=>$movementSize,'sales_size'=>$salesSize,'product'=>$product,'warehouse_id'=>$warehouse,'movement_page'=>$movementPage,'sales_page'=>$salesPage];
    if ($access['stock']) $response = array_replace($response,productStockHistory((int)$product['id'],$warehouse,$from,$nextDay,$movementPage,$movementSize));
    if ($access['sales']) $response = array_replace($response,productSalesHistory((int)$product['id'],$warehouse,$from,$nextDay,$salesPage,$salesSize));
    return $response;
}

function historyPageSize(string $key): int
{
    $size = isset($_GET[$key]) ? id($_GET,$key) : 50;
    if (!in_array($size,[10,25,50,100],true)) fail('Taille de page invalide.');
    return $size;
}

function productStockHistory(int $product,int $warehouse,string $from,string $nextDay,int $page,int $size): array
{
    $balances = rows("SELECT w.id,w.name AS warehouse,COALESCE(l.qty,0) AS stock_now,
        COALESCE(l.qty,0)-COALESCE(SUM(CASE WHEN m.created_at>=? THEN m.delta ELSE 0 END),0) AS opening_qty,
        COALESCE(SUM(CASE WHEN m.created_at>=? AND m.created_at<? AND m.delta>0 THEN m.delta ELSE 0 END),0) AS in_qty,
        COALESCE(SUM(CASE WHEN m.created_at>=? AND m.created_at<? AND m.delta<0 THEN -m.delta ELSE 0 END),0) AS out_qty,
        COALESCE(l.qty,0)-COALESCE(SUM(CASE WHEN m.created_at>=? THEN m.delta ELSE 0 END),0) AS closing_qty
        FROM warehouses w LEFT JOIN stock_levels l ON l.warehouse_id=w.id AND l.product_id=?
        LEFT JOIN stock_movements m ON m.warehouse_id=w.id AND m.product_id=? AND m.created_at>=?
        WHERE w.site_id=? AND (?=0 OR w.id=?) GROUP BY w.id,w.name,l.qty ORDER BY w.name,w.id",[
        $from,$from,$nextDay,$from,$nextDay,$nextDay,$product,$product,$from,site(),$warehouse,$warehouse,
    ]);
    $args = [site(),$product,$from,$nextDay,$warehouse,$warehouse];
    $total = (int)q('SELECT COUNT(*) FROM stock_movements m JOIN warehouses w ON w.id=m.warehouse_id
        WHERE w.site_id=? AND m.product_id=? AND m.created_at>=? AND m.created_at<? AND (?=0 OR w.id=?)',$args)->fetchColumn();
    $page = min($page,max(1,(int)ceil($total/$size)));
    $offset = ($page-1)*$size;
    $movements = rows("SELECT m.id,m.created_at,w.name AS warehouse,m.reason,m.reference,m.delta,
        COALESCE(l.qty,0)-COALESCE((SELECT SUM(n.delta) FROM stock_movements n WHERE n.warehouse_id=m.warehouse_id
            AND n.product_id=m.product_id AND n.id>m.id),0) AS balance_after
        FROM stock_movements m JOIN warehouses w ON w.id=m.warehouse_id
        LEFT JOIN stock_levels l ON l.warehouse_id=m.warehouse_id AND l.product_id=m.product_id
        WHERE w.site_id=? AND m.product_id=? AND m.created_at>=? AND m.created_at<? AND (?=0 OR w.id=?)
        ORDER BY m.created_at DESC,m.id DESC LIMIT $size OFFSET $offset",$args);
    $lots = rows("SELECT b.lot,b.expires_on,b.qty,w.name AS warehouse,
        CASE WHEN b.expires_on<CURDATE() THEN 'Périmé' ELSE 'Disponible' END AS status
        FROM batches b JOIN warehouses w ON w.id=b.warehouse_id WHERE w.site_id=? AND b.product_id=? AND b.qty>0
        AND (?=0 OR w.id=?) ORDER BY b.expires_on IS NULL,b.expires_on,b.id LIMIT 101",[site(),$product,$warehouse,$warehouse]);
    return ['balances'=>$balances,'movements'=>$movements,'movement_total'=>$total,'movement_page'=>$page,'more_movements'=>$page*$size<$total,
        'lots'=>array_slice($lots,0,100),'more_lots'=>count($lots)>100];
}

function productSalesHistory(int $product,int $warehouse,string $from,string $nextDay,int $page,int $size): array
{
    $base = " FROM order_lines l JOIN offers f ON f.id=l.offer_id JOIN orders o ON o.id=l.order_id
        JOIN invoices i ON i.order_id=o.id AND i.site_id=o.site_id
        JOIN warehouses w ON w.id=CASE WHEN l.station='bar' THEN COALESCE(o.bar_warehouse_id,o.warehouse_id) ELSE o.warehouse_id END
        WHERE f.product_id=? AND o.site_id=? AND o.status='paid' AND i.issued_at>=? AND i.issued_at<? AND (?=0 OR w.id=?)";
    $args = [$product,site(),$from,$nextDay,$warehouse,$warehouse];
    $price = 'ROUND(l.quantity*COALESCE(l.unit_price_cdf,l.unit_price)*(1+l.tax_pct/100),2)';
    $currency = "CASE WHEN l.unit_price_cdf IS NULL THEN 'USD' ELSE 'CDF' END";
    $formats = rows("SELECT l.description,$currency AS currency,SUM(l.quantity) AS quantity,SUM($price) AS sales_total"
        .$base." GROUP BY l.offer_id,l.description,currency ORDER BY currency,l.description,l.offer_id",$args);
    $total = (int)q('SELECT COUNT(*)'.$base,$args)->fetchColumn();
    $page = min($page,max(1,(int)ceil($total/$size)));
    $offset = ($page-1)*$size;
    $sales = rows("SELECT i.issued_at,i.number AS ticket,o.id AS order_id,o.waiter_name,w.name AS warehouse,
        l.description,l.quantity,COALESCE(l.unit_price_cdf,l.unit_price) AS price,$currency AS currency,$price AS sales_total"
        .$base." ORDER BY i.issued_at DESC,i.id DESC,l.id DESC LIMIT $size OFFSET $offset",$args);
    return ['formats'=>$formats,'sales'=>$sales,'sales_total'=>$total,'sales_page'=>$page,'more_sales'=>$page*$size<$total];
}
