<?php
declare(strict_types=1);
require __DIR__.'/../api/bootstrap.php';
require __DIR__.'/../api/stock.php';
if (PHP_SAPI !== 'cli') exit(1);
$site = filter_var($argv[1] ?? null,FILTER_VALIDATE_INT);
if (!$site || ($argv[2] ?? '') !== '--demo') exit("Usage : php bin/demo.php SITE_ID --demo (base de démonstration uniquement)\n");
transaction(function () use ($site) {
    $warehouse = (int)one('SELECT id FROM warehouses WHERE site_id=? ORDER BY id LIMIT 1',[$site])['id'];
    $company = (int)one('SELECT company_id FROM sites WHERE id=?',[$site])['company_id'];
    foreach ([
        ['DEMO-EAU','Eau minérale','Boissons','cl','bar',500,'Bouteille 50 cl',50,1.50,0.012,1750],
        ['DEMO-JUS','Jus de mangue','Boissons','cl','bar',400,'Verre 25 cl',25,3.00,0.04,1200],
        ['DEMO-PLAT','Poulet braisé','Cuisine','repas','kitchen',5,'Portion',1,9.50,4.10,35],
        ['DEMO-BIERE','Bière blonde','Boissons','bouteille','bar',10,'Bouteille',1,3.50,1.10,9],
    ] as [$sku,$name,$category,$unit,$station,$min,$label,$factor,$price,$cost,$quantity]) {
        $product = insert('INSERT INTO products(company_id,sku,name,category,base_unit,station,min_stock) VALUES(?,?,?,?,?,?,?)',[$company,$sku,$name,$category,$unit,$station,$min]);
        $offer = insert('INSERT INTO offers(site_id,product_id,label,factor,price) VALUES(?,?,?,?,?)',[$site,$product,$label,$factor,$price]);
        q('INSERT INTO offer_price_history(offer_id,price,price_cdf,tax_pct,active) SELECT id,price,price_cdf,tax_pct,active FROM offers WHERE id=?',[$offer]);
        stockChange($warehouse,$product,$quantity,'receipt','DEMO-'.$sku,$cost,'LOT-'.$sku,(new DateTimeImmutable('+18 days'))->format('Y-m-d'));
    }
    foreach (['T01','T02','T03','T04'] as $name) q("INSERT INTO dining_tables(site_id,room,name,seats) VALUES(?,'Salle principale',?,4)",[$site,$name]);
    q("INSERT INTO customers(site_id,name,phone,credit_limit) VALUES(?,'Client Démo','',100)",[$site]);
    q("INSERT INTO suppliers(site_id,name,contact,lead_days) VALUES(?,'Boissons Démo','',3)",[$site]);
    q("INSERT INTO exchange_rates VALUES(?,'CDF',CURDATE(),2800)",[$site]);
});
echo "Données de démonstration chargées.\n";
