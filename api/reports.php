<?php
declare(strict_types=1);

function smart(): array
{
    need('reports');
    $levels = rows('SELECT w.id AS warehouse_id,w.name AS warehouse,p.id AS product_id,p.name,p.min_stock,p.lead_days,s.qty,s.unit_cost
        FROM stock_levels s JOIN warehouses w ON w.id=s.warehouse_id JOIN products p ON p.id=s.product_id
        WHERE w.site_id=? AND p.active=1 ORDER BY w.name,p.name',[site()]);
    $usage = rows("SELECT m.warehouse_id,m.product_id,DATE(m.created_at) AS day,-SUM(m.delta) AS qty
        FROM stock_movements m JOIN warehouses w ON w.id=m.warehouse_id
        JOIN orders o ON m.reference=CONCAT('CMD-',o.id) AND m.warehouse_id IN (o.warehouse_id,o.bar_warehouse_id) AND o.status<>'cancelled'
        WHERE w.site_id=? AND m.reason='sale' AND m.created_at>=CURDATE()-INTERVAL 28 DAY AND m.created_at<CURDATE()
        GROUP BY m.warehouse_id,m.product_id,DATE(m.created_at)",[site()]);
    $lookup = [];
    foreach ($usage as $row) $lookup[$row['warehouse_id']][$row['product_id']][$row['day']] = (float)$row['qty'];
    $today = new DateTimeImmutable('today');
    $sumWeights = 0;
    $weights = [];
    for ($i=1;$i<=28;$i++) {
        $day = $today->modify("-$i days")->format('Y-m-d');
        $weights[$day] = 5 - (int)ceil($i/7);
        $sumWeights += $weights[$day];
    }
    foreach ($levels as &$level) {
        $daily = $lookup[$level['warehouse_id']][$level['product_id']] ?? [];
        $weighted = 0;
        foreach ($weights as $day=>$weight) $weighted += ($daily[$day] ?? 0) * $weight;
        $mean = $weighted / $sumWeights;
        $point = max((float)$level['min_stock'],$mean * ($level['lead_days']+2));
        $suggestion = $level['qty'] <= $point ? max(0,ceil($point + $mean*7 - $level['qty'])) : 0;
        $level += ['daily'=>round($mean,3),'weekly'=>round($mean*7,3),'monthly'=>round($mean*30,3),
            'coverage'=>$mean>0 ? round(max(0,$level['qty'])/$mean,1) : null,'reorder_point'=>round($point,3),
            'suggestion'=>$suggestion,'observed_days'=>count($daily)];
    }
    unset($level);
    return ['recommendations'=>$levels,
        'suppliers'=>rows('SELECT id,name FROM suppliers WHERE site_id=? ORDER BY name',[site()])];
}

function reports(): array
{
    need('reports');
    $from = dateField($_GET,'from',true) ?? date('Y-m-01');
    $to = dateField($_GET,'to',true) ?? date('Y-m-d');
    if ($to < $from || (new DateTimeImmutable($from))->diff(new DateTimeImmutable($to))->days > 366) fail('Période invalide ou supérieure à 367 jours.');
    $period = [site(),$from,$to];
    $sales = rows("SELECT DATE(i.issued_at) AS day,COUNT(*) AS orders,SUM(o.total) AS revenue,COALESCE(SUM(o.total_cdf),0) AS revenue_cdf
        FROM invoices i JOIN orders o ON o.id=i.order_id
        WHERE i.site_id=? AND o.status<>'refunded' AND i.issued_at>=? AND i.issued_at<DATE_ADD(?,INTERVAL 1 DAY) GROUP BY DATE(i.issued_at) ORDER BY day",$period);
    $products = rows("SELECT l.description,SUM(l.quantity) AS quantity,ROUND(SUM(COALESCE(l.unit_price_cdf/o.cdf_rate,l.unit_price)*l.quantity),2) AS sales_ex_tax,
        ROUND(SUM((COALESCE(l.unit_price_cdf/o.cdf_rate,l.unit_price)-l.unit_cost)*l.quantity),2) AS margin FROM invoices i JOIN orders o ON o.id=i.order_id JOIN order_lines l ON l.order_id=i.order_id
        WHERE i.site_id=? AND o.status<>'refunded' AND i.issued_at>=? AND i.issued_at<DATE_ADD(?,INTERVAL 1 DAY)
        GROUP BY l.description ORDER BY sales_ex_tax DESC",$period);
    $totalSales = array_sum(array_column($products,'sales_ex_tax'));
    $cumulative = 0.0;
    foreach ($products as &$product) {
        $share = $totalSales > 0 ? $cumulative / $totalSales : 0.0;
        $product['abc'] = $share < 0.8 ? 'A' : ($share < 0.95 ? 'B' : 'C');
        $cumulative += (float)$product['sales_ex_tax'];
    }
    unset($product);
    $expenses = rows('SELECT category,SUM(amount) AS amount FROM expenses WHERE site_id=? AND incurred_on BETWEEN ? AND ? GROUP BY category',$period);
    $losses = rows("SELECT p.name,m.reason,-SUM(m.delta) AS qty,ROUND(-SUM(m.delta*m.unit_cost),2) AS value
        FROM stock_movements m JOIN products p ON p.id=m.product_id JOIN warehouses w ON w.id=m.warehouse_id
        WHERE w.site_id=? AND m.created_at>=? AND m.created_at<DATE_ADD(?,INTERVAL 1 DAY) AND m.reason IN ('loss','internal')
        GROUP BY p.name,m.reason",$period);
    $team = rows("SELECT u.email,COUNT(*) AS orders,SUM(o.total) AS revenue,COALESCE(SUM(o.total_cdf),0) AS revenue_cdf FROM invoices i JOIN orders o ON o.id=i.order_id
        JOIN users u ON u.id=o.user_id WHERE i.site_id=? AND o.status<>'refunded' AND i.issued_at>=? AND i.issued_at<DATE_ADD(?,INTERVAL 1 DAY)
        GROUP BY u.email ORDER BY revenue DESC",$period);
    $anomalies = rows("SELECT DATE(a.created_at) AS day,u.email,COUNT(*) AS cancellations FROM audit_logs a JOIN users u ON u.id=a.user_id
        WHERE a.site_id=? AND a.created_at>=? AND a.created_at<DATE_ADD(?,INTERVAL 1 DAY) AND a.action='order.cancel'
        GROUP BY DATE(a.created_at),u.email HAVING COUNT(*)>=3 ORDER BY day DESC",$period);
    return compact('from','to','sales','products','expenses','losses','team','anomalies');
}

function screen(string $route): array
{
    $site = [site()];
    return match ($route) {
        'dashboard' => (function () use ($site) {
            $totals = one("SELECT COALESCE(SUM(CASE WHEN i.issued_at>=CURDATE() THEN o.total ELSE 0 END),0) AS today,
                COALESCE(SUM(CASE WHEN i.issued_at>=CURDATE()-INTERVAL 6 DAY THEN o.total ELSE 0 END),0) AS week,
                COALESCE(SUM(CASE WHEN i.issued_at>=DATE_FORMAT(CURDATE(),'%Y-%m-01') THEN o.total ELSE 0 END),0) AS month,
                COALESCE(SUM(CASE WHEN i.issued_at>=CURDATE() THEN o.total_cdf ELSE 0 END),0) AS today_cdf,
                COALESCE(SUM(CASE WHEN i.issued_at>=CURDATE()-INTERVAL 6 DAY THEN o.total_cdf ELSE 0 END),0) AS week_cdf,
                COALESCE(SUM(CASE WHEN i.issued_at>=DATE_FORMAT(CURDATE(),'%Y-%m-01') THEN o.total_cdf ELSE 0 END),0) AS month_cdf
                FROM invoices i JOIN orders o ON o.id=i.order_id WHERE i.site_id=? AND o.status<>'refunded' AND i.issued_at>=LEAST(CURDATE()-INTERVAL 6 DAY,DATE_FORMAT(CURDATE(),'%Y-%m-01'))",$site);
            $daily = rows('SELECT DATE(i.issued_at) AS day,SUM(o.total) AS total,COALESCE(SUM(o.total_cdf),0) AS total_cdf FROM invoices i JOIN orders o ON o.id=i.order_id
                WHERE i.site_id=? AND o.status<>\'refunded\' AND i.issued_at>=CURDATE()-INTERVAL 6 DAY GROUP BY DATE(i.issued_at) ORDER BY day',$site);
            $alerts = rows('SELECT w.name AS warehouse,p.name,s.qty,p.min_stock FROM stock_levels s JOIN warehouses w ON w.id=s.warehouse_id
                JOIN products p ON p.id=s.product_id WHERE w.site_id=? AND s.qty<=p.min_stock AND p.active=1 ORDER BY s.qty LIMIT 50',$site);
            $expiring = rows('SELECT w.name AS warehouse,p.name,b.lot,b.qty,b.expires_on FROM batches b JOIN warehouses w ON w.id=b.warehouse_id
                JOIN products p ON p.id=b.product_id WHERE w.site_id=? AND b.qty>0 AND b.expires_on<=CURDATE()+INTERVAL 30 DAY ORDER BY b.expires_on LIMIT 100',$site);
            $stock = one("SELECT COUNT(DISTINCT CASE WHEN s.qty>0 AND p.station='bar' THEN p.id END) AS beverages,
                COUNT(CASE WHEN s.qty<=p.min_stock THEN 1 END) AS critical
                FROM stock_levels s JOIN warehouses w ON w.id=s.warehouse_id
                JOIN products p ON p.id=s.product_id WHERE w.site_id=? AND p.active=1",$site);
            $pending = one("SELECT COUNT(*) AS count FROM orders WHERE site_id=? AND status='open'",$site)['count'];
            $monthly = rows("SELECT DATE_FORMAT(i.issued_at,'%Y-%m') AS month,SUM(o.total_cdf) AS total_cdf
                FROM invoices i JOIN orders o ON o.id=i.order_id
                WHERE i.site_id=? AND o.status<>'refunded' AND i.issued_at>=DATE_FORMAT(CURDATE()-INTERVAL 5 MONTH,'%Y-%m-01')
                AND o.total_cdf IS NOT NULL GROUP BY month ORDER BY month",$site);
            $categories = rows("SELECT COALESCE(NULLIF(p.category,''),'Sans catégorie') AS category,
                SUM(l.quantity) AS qty FROM invoices i JOIN orders o ON o.id=i.order_id AND o.status<>'refunded' JOIN order_lines l ON l.order_id=i.order_id
                JOIN offers f ON f.id=l.offer_id JOIN products p ON p.id=f.product_id
                WHERE i.site_id=? AND i.issued_at>=DATE_FORMAT(CURDATE(),'%Y-%m-01')
                GROUP BY category ORDER BY qty DESC,category LIMIT 8",$site);
            $outages = rows('SELECT w.name AS warehouse,p.name,s.qty,p.min_stock FROM stock_levels s JOIN warehouses w ON w.id=s.warehouse_id
                JOIN products p ON p.id=s.product_id WHERE w.site_id=? AND s.qty<=0 AND p.active=1 ORDER BY s.qty,p.name LIMIT 10',$site);
            $can = fn($permission) => context()['role']==='admin'||in_array($permission,context()['permissions'],true);
            $expenses = $can('master')||$can('accounting')
                ? one("SELECT COALESCE(SUM(amount),0) AS total FROM expenses WHERE site_id=? AND incurred_on>=DATE_FORMAT(CURDATE(),'%Y-%m-01') AND incurred_on<=CURDATE()",$site)['total']
                : null;
            $recent = $can('cash') ? rows("SELECT i.number,p.amount,p.currency,p.method,p.created_at
                FROM payments p JOIN invoices i ON i.order_id=p.order_id WHERE i.site_id=?
                AND p.method<>'credit' ORDER BY p.id DESC LIMIT 10",$site) : null;
            $notices = $can('master') ? rows("SELECT id,label,detail,created_at FROM operations
                WHERE site_id=? AND kind='message' AND status<>'closed' ORDER BY id DESC LIMIT 5",$site) : null;
            $pilotage = pilotage();
            return compact('totals','daily','alerts','expiring','stock','pending','monthly','categories','outages','expenses','recent','notices','pilotage');
        })(),
        'catalog' => ['products'=>rows('SELECT * FROM products WHERE company_id=? ORDER BY name',[company()]),'offers'=>menu(true),
            'units'=>companyUnits(),'packagings'=>companyPackagings(),
            'catalog_stock'=>context()['role']==='admin'||in_array('stock',context()['permissions'],true)
                ? rows('SELECT l.product_id,SUM(l.qty) AS qty FROM stock_levels l JOIN warehouses w ON w.id=l.warehouse_id WHERE w.site_id=? GROUP BY l.product_id',$site)
                : [],
            'recipes'=>rows('SELECT r.*,p.name AS product,i.name AS ingredient FROM recipe_items r JOIN products p ON p.id=r.product_id JOIN products i ON i.id=r.ingredient_id WHERE p.company_id=? ORDER BY p.name,i.name',[company()]),
            'promotions'=>rows('SELECT m.*,o.label,p.name FROM promotions m JOIN offers o ON o.id=m.offer_id JOIN products p ON p.id=o.product_id WHERE o.site_id=? ORDER BY m.starts_at DESC LIMIT 200',$site)],
        'stock' => ['warehouses'=>rows('SELECT * FROM warehouses WHERE site_id=? ORDER BY name',$site),'products'=>rows('SELECT id,name,base_unit FROM products WHERE active=1 AND company_id=? ORDER BY name',[company()]),
            'levels'=>rows('SELECT w.name AS warehouse,p.name,p.base_unit,s.qty,s.unit_cost FROM stock_levels s JOIN warehouses w ON w.id=s.warehouse_id JOIN products p ON p.id=s.product_id WHERE w.site_id=? ORDER BY w.name,p.name',$site),
            'movements'=>rows('SELECT m.*,p.name,w.name AS warehouse FROM stock_movements m JOIN warehouses w ON w.id=m.warehouse_id JOIN products p ON p.id=m.product_id WHERE w.site_id=? ORDER BY m.id DESC LIMIT 200',$site),
            'counts'=>rows('SELECT i.id,i.counted,i.status,p.name,w.name AS warehouse FROM inventories i JOIN warehouses w ON w.id=i.warehouse_id JOIN products p ON p.id=i.product_id WHERE w.site_id=? ORDER BY i.id DESC LIMIT 100',$site),
            'batches'=>rows('SELECT b.*,p.name,w.name AS warehouse FROM batches b JOIN warehouses w ON w.id=b.warehouse_id JOIN products p ON p.id=b.product_id WHERE w.site_id=? AND b.qty>0 ORDER BY b.expires_on IS NULL,b.expires_on LIMIT 300',$site)],
        'purchase' => ['receipts'=>purchaseReceiptRows(),'packagings'=>companyPackagings(),'supplier_products'=>supplierProducts(),'suppliers'=>rows('SELECT * FROM suppliers WHERE site_id=? ORDER BY name',$site),
            'warehouses'=>rows('SELECT * FROM warehouses WHERE site_id=? ORDER BY name',$site),'products'=>rows('SELECT id,name,base_unit FROM products WHERE active=1 AND company_id=? ORDER BY name',[company()]),
            'orders'=>rows('SELECT b.*,s.name AS supplier,w.name AS warehouse FROM purchase_orders b JOIN suppliers s ON s.id=b.supplier_id JOIN warehouses w ON w.id=b.warehouse_id WHERE w.site_id=? ORDER BY b.id DESC LIMIT 150',$site),
            'lines'=>rows("SELECT l.*,p.name FROM purchase_lines l JOIN purchase_orders b ON b.id=l.purchase_id JOIN warehouses w ON w.id=b.warehouse_id JOIN products p ON p.id=l.product_id WHERE w.site_id=? AND b.status IN ('approved','partial') AND l.received<l.qty ORDER BY l.id LIMIT 300",$site)],
        'pos' => ['site_name'=>scopedSite()['name'],'operator'=>one('SELECT email FROM users WHERE id=?',[actor()])['email'],'cdf_rate'=>cdfRate(),'checkout_ready'=>(bool)q('SELECT id FROM cash_sessions WHERE site_id=? AND user_id=? AND closed_at IS NULL',[site(),actor()])->fetch(),
            'ticket_preferences'=>one('SELECT auto_print FROM sites WHERE id=?',$site),'waitstaff'=>waitstaffForPos(),'pos_stock'=>rows("SELECT l.warehouse_id,l.product_id,l.qty,
            COALESCE(SUM(b.qty),0) AS usable,MIN(b.expires_on) AS next_expiry FROM stock_levels l JOIN warehouses w ON w.id=l.warehouse_id
            LEFT JOIN batches b ON b.warehouse_id=l.warehouse_id AND b.product_id=l.product_id AND b.qty>0
            AND (b.expires_on IS NULL OR b.expires_on>=CURDATE())
            WHERE w.site_id=? GROUP BY l.warehouse_id,l.product_id,l.qty",$site),
            'recipe_products'=>array_column(rows('SELECT DISTINCT r.product_id FROM recipe_items r JOIN products p ON p.id=r.product_id WHERE p.company_id=?',[company()]),'product_id'),'defaults'=>one('SELECT default_service_id,default_bar_id FROM sites WHERE id=?',$site),'offers'=>menu(),
            'unconfigured_products'=>rows('SELECT p.id,p.name,p.sku,p.category,p.supplier_barcode
                FROM products p WHERE p.active=1 AND p.company_id=? AND NOT EXISTS (
                    SELECT 1 FROM offers o WHERE o.product_id=p.id AND o.site_id=? AND o.active=1
                ) ORDER BY p.category,p.name,p.id',[company(),site()]),
            'warehouses'=>rows("SELECT id,name,kind FROM warehouses WHERE site_id=? ORDER BY id",$site),
            'tables'=>rows("SELECT t.*,CASE WHEN EXISTS(SELECT 1 FROM orders o WHERE o.table_id=t.id AND o.status='open') THEN 'occupée'
              WHEN EXISTS(SELECT 1 FROM reservations r WHERE r.table_id=t.id AND r.status='confirmed' AND NOW() BETWEEN r.starts_at AND r.ends_at) THEN 'réservée'
              ELSE 'libre' END AS state FROM dining_tables t WHERE t.site_id=? ORDER BY t.room,t.name",$site),
            'customers'=>rows('SELECT * FROM customers WHERE site_id=? ORDER BY name LIMIT 500',$site),
            'orders'=>rows('SELECT o.*,t.name AS table_name,i.number FROM orders o LEFT JOIN dining_tables t ON t.id=o.table_id LEFT JOIN invoices i ON i.order_id=o.id WHERE o.site_id=? ORDER BY o.id DESC LIMIT 200',$site),
            'reservations'=>rows('SELECT r.*,t.name AS table_name FROM reservations r JOIN dining_tables t ON t.id=r.table_id WHERE t.site_id=? ORDER BY r.starts_at DESC LIMIT 200',$site)],
        'bar','kitchen' => ['tickets'=>rows("SELECT l.id,l.order_id,o.waiter_name,l.description,l.quantity,l.note,l.state,o.channel,o.created_at,t.name AS table_name,
            TIMESTAMPDIFF(MINUTE,o.created_at,NOW()) AS minutes FROM order_lines l JOIN orders o ON o.id=l.order_id
            LEFT JOIN dining_tables t ON t.id=o.table_id WHERE o.site_id=? AND l.station=? AND o.status<>'cancelled'
            AND l.state<>'served' ORDER BY o.id,l.id LIMIT 300",[$site[0],$route])],
        'cash' => ['ticket'=>one('SELECT auto_print FROM sites WHERE id=?',$site),'debtors'=>rows('SELECT id,name,balance FROM customers WHERE site_id=? AND balance>0 ORDER BY name',$site),
            'credit_receipts'=>rows('SELECT c.name,r.* FROM credit_receipts r JOIN customers c ON c.id=r.customer_id WHERE c.site_id=? ORDER BY r.id DESC LIMIT 100',$site),
            'orders'=>rows("SELECT id,total,total_cdf,cdf_rate,created_at FROM orders WHERE site_id=? AND status='open' ORDER BY id LIMIT 400",$site),
            'rates'=>rows('SELECT r.* FROM exchange_rates r JOIN (SELECT currency,MAX(day) AS day FROM exchange_rates WHERE site_id=? AND day<=CURDATE() GROUP BY currency) active ON active.currency=r.currency AND active.day=r.day WHERE r.site_id=? ORDER BY r.currency',[site(),site()]),
            'rate_history'=>rows('SELECT currency,day,rate FROM exchange_rates WHERE site_id=? ORDER BY day DESC,currency LIMIT 60',$site),
            'sessions'=>rows('SELECT id,site_id,user_id,opening,opened_at,closed_at,business_day,closing_note,z_number FROM cash_sessions WHERE site_id=? AND user_id=? ORDER BY id DESC LIMIT 30',[site(),actor()]),
            'payment_summary'=>rows('SELECT p.session_id,p.currency,p.method,SUM(p.amount) AS amount
                FROM payments p JOIN cash_sessions c ON c.id=p.session_id
                WHERE c.site_id=? AND c.user_id=? GROUP BY p.session_id,p.currency,p.method
                ORDER BY p.session_id DESC,p.currency,p.method LIMIT 300',[site(),actor()]),
            'balances'=>rows('SELECT b.*,b.counted-b.expected AS difference FROM cash_balances b JOIN cash_sessions c ON c.id=b.session_id WHERE c.site_id=? AND c.user_id=? ORDER BY c.id DESC,b.currency LIMIT 90',[site(),actor()]),
            'invoices'=>rows('SELECT i.*,o.total,o.total_cdf,o.status FROM invoices i JOIN orders o ON o.id=i.order_id WHERE i.site_id=? ORDER BY i.id DESC LIMIT 100',$site)],
        'office' => ['expenses'=>rows('SELECT * FROM expenses WHERE site_id=? ORDER BY incurred_on DESC,id DESC LIMIT 200',$site),
            'employees'=>rows('SELECT * FROM employees WHERE site_id=? ORDER BY name',$site),
            'shifts'=>rows('SELECT s.*,e.name FROM shifts s JOIN employees e ON e.id=s.employee_id WHERE e.site_id=? ORDER BY s.starts_at DESC LIMIT 200',$site),
            'operations'=>rows('SELECT * FROM operations WHERE site_id=? ORDER BY id DESC LIMIT 300',$site)],
        'admin' => ['roleDirectory'=>rows('SELECT code,label,builtin FROM role_directory WHERE company_id=? ORDER BY label',[company()]),
            'directory'=>rows("SELECT id,email,display_name,role,active,totp_secret IS NOT NULL AS mfa,mfa_required,pin_hash IS NOT NULL AS pin FROM users WHERE role<>'admin' AND company_id=? ORDER BY email",[company()]),'users'=>rows('SELECT u.id,u.email,u.role,s.role AS site_role,u.active FROM users u JOIN user_sites s ON s.user_id=u.id WHERE s.site_id=? AND u.company_id=? ORDER BY u.email',[site(),company()]),
            'audit'=>rows('SELECT a.*,u.email FROM audit_logs a JOIN users u ON u.id=a.user_id WHERE a.site_id=? ORDER BY a.id DESC LIMIT 250',$site),
            'roles'=>rows('SELECT role,permission FROM role_permissions WHERE company_id=? ORDER BY role,permission',[company()]),
            'site'=>scopedSite()],
        default => fail('Route inconnue.',404),
    };
}

function scopedSite(): array { return one('SELECT * FROM sites WHERE id=?',[site()]); }

function invoiceView(): array
{
    need('cash');
    $invoice = one('SELECT i.*,o.total,o.total_cdf,o.cdf_rate,o.channel,o.waiter_name,o.status AS order_status,s.name AS establishment,u.email AS operator FROM invoices i JOIN orders o ON o.id=i.order_id JOIN users u ON u.id=o.user_id JOIN sites s ON s.id=i.site_id WHERE i.site_id=? AND i.order_id=?',[site(),id($_GET,'id')]);
    $lines = rows('SELECT description,quantity,unit_price,unit_price_cdf,tax_pct FROM order_lines WHERE order_id=? ORDER BY id',[$invoice['order_id']]);
    foreach ($lines as &$line) {
        $price = $line['unit_price_cdf'] ?? $line['unit_price'];
        $line['line_total'] = round($line['quantity']*$price*(1+$line['tax_pct']/100),2);
    }
    unset($line);
    $invoice['receipt_profile'] = $invoice['receipt_profile'] !== null ? json_decode($invoice['receipt_profile'],true,16,JSON_THROW_ON_ERROR) : null;
    $invoice['display_number'] = documentNumber('FA',(int)$invoice['site_id'],(int)$invoice['number']);
    return ['invoice'=>$invoice,'lines'=>$lines]+invoiceDocument($invoice,$lines)+[
        'payments'=>rows('SELECT id,order_id,kind,method,currency,amount,rate,base_amount,reference,created_at FROM payments WHERE order_id=? ORDER BY id',[$invoice['order_id']])];
}

/** Journal d'audit filtré côté serveur, paginé, limité à l'établissement actif. */
function auditView(): array
{
    need('admin');
    $where = ['a.site_id=?'];
    $params = [site()];
    $action = field($_GET,'action',80,true);
    if ($action !== '') { $where[] = 'a.action=?'; $params[] = $action; }
    if (!empty($_GET['user_id'])) { $where[] = 'a.user_id=?'; $params[] = id($_GET,'user_id'); }
    $from = dateField($_GET,'from',true);
    $to = dateField($_GET,'to',true);
    if ($from) { $where[] = 'a.created_at>=?'; $params[] = $from; }
    if ($to) { $where[] = 'a.created_at<?'; $params[] = (new DateTimeImmutable($to))->modify('+1 day')->format('Y-m-d'); }
    $text = field($_GET,'q',80,true);
    if ($text !== '') { $where[] = '(a.entity LIKE ? OR a.payload LIKE ?)'; $like = '%'.addcslashes($text,'%_\\').'%'; array_push($params,$like,$like); }
    $size = directoryPageSize(50);
    $page = isset($_GET['page']) ? id($_GET,'page') : 1;
    $condition = implode(' AND ',$where);
    $total = (int)q("SELECT COUNT(*) FROM audit_logs a WHERE $condition",$params)->fetchColumn();
    $offset = ($page-1)*$size;
    $audit = rows("SELECT a.id,a.created_at,a.action,a.entity,a.payload,a.ip,u.email FROM audit_logs a JOIN users u ON u.id=a.user_id
        WHERE $condition ORDER BY a.id DESC LIMIT $size OFFSET $offset",$params);
    return ['audit'=>$audit,'total'=>$total,'page'=>$page,'size'=>$size,
        'actions'=>array_column(rows('SELECT DISTINCT action FROM audit_logs WHERE site_id=? ORDER BY action',[site()]),'action'),
        'users'=>rows('SELECT DISTINCT u.id,u.email FROM audit_logs a JOIN users u ON u.id=a.user_id WHERE a.site_id=? ORDER BY u.email',[site()])];
}
