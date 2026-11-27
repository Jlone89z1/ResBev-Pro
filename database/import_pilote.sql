-- À exécuter après setup dans la base cible resbev_pro. Adapter le préfixe restaurant_erp si besoin.
-- Les offres, prix et stocks sont à saisir après l'import.
START TRANSACTION;
INSERT INTO sites(name,allow_negative)
SELECT pilot.name,1 FROM restaurant_erp.sites pilot
WHERE NOT EXISTS (SELECT 1 FROM sites current_site WHERE current_site.name=pilot.name);
INSERT INTO warehouses(site_id,name)
SELECT s.id,'Dépôt principal' FROM sites s
JOIN restaurant_erp.sites pilot ON pilot.name=s.name
WHERE NOT EXISTS (SELECT 1 FROM warehouses w WHERE w.site_id=s.id AND w.name='Dépôt principal');
INSERT INTO products(sku,name,category,base_unit,station)
SELECT CONCAT('PILOTE-',pilot.id),pilot.name,CASE WHEN pilot.unit='repas' THEN 'Cuisine' ELSE 'Boissons' END,
       pilot.unit,CASE WHEN pilot.unit='repas' THEN 'kitchen' ELSE 'bar' END
FROM restaurant_erp.products pilot
WHERE NOT EXISTS (SELECT 1 FROM products p WHERE p.sku=CONCAT('PILOTE-',pilot.id));
COMMIT;
