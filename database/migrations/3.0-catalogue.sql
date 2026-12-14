-- ResBev Pro ERP V3.0, Phase 3 lot B (catalogue). À exécuter une seule fois, après 3.0-socle.sql.
-- Le schéma neuf (schema.sql) inclut cette migration.
CREATE TABLE IF NOT EXISTS units (
 company_id INT UNSIGNED NOT NULL,
 code VARCHAR(30) NOT NULL,
 label VARCHAR(60) NOT NULL,
 kind ENUM('count','volume','weight') NOT NULL DEFAULT 'count',
 PRIMARY KEY(company_id,code),
 CONSTRAINT unit_company FOREIGN KEY(company_id) REFERENCES companies(id)
) ENGINE=InnoDB;
INSERT IGNORE INTO units(company_id,code,label,kind)
 SELECT c.id,u.code,u.label,u.kind FROM companies c CROSS JOIN (
  SELECT 'bouteille' AS code,'Bouteille' AS label,'count' AS kind UNION ALL SELECT 'canette','Canette','count'
  UNION ALL SELECT 'verre','Verre','count' UNION ALL SELECT 'unité','Unité','count' UNION ALL SELECT 'portion','Portion','count'
  UNION ALL SELECT 'repas','Repas','count' UNION ALL SELECT 'cl','Centilitre','volume' UNION ALL SELECT 'l','Litre','volume'
  UNION ALL SELECT 'ml','Millilitre','volume' UNION ALL SELECT 'g','Gramme','weight' UNION ALL SELECT 'kg','Kilogramme','weight'
 ) u;
-- Les unités déjà utilisées par les articles existants sont reprises telles quelles.
INSERT IGNORE INTO units(company_id,code,label,kind) SELECT DISTINCT company_id,base_unit,base_unit,'count' FROM products;

ALTER TABLE products
 ADD COLUMN volume_ml INT UNSIGNED NULL,
 ADD COLUMN abv_pct DECIMAL(5,2) NULL,
 ADD COLUMN tracks_expiry BOOLEAN NOT NULL DEFAULT FALSE;

-- Conditionnements d'achat et de stockage (casier de 24, carton de 12…) avec leur propre code-barres.
CREATE TABLE IF NOT EXISTS product_packagings (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 product_id INT UNSIGNED NOT NULL,
 label VARCHAR(60) NOT NULL,
 factor DECIMAL(16,3) NOT NULL,
 barcode VARCHAR(64) NULL,
 for_purchase BOOLEAN NOT NULL DEFAULT TRUE,
 active BOOLEAN NOT NULL DEFAULT TRUE,
 UNIQUE KEY packaging_label(product_id,label),
 INDEX packaging_barcode(barcode),
 CONSTRAINT packaging_product FOREIGN KEY(product_id) REFERENCES products(id)
) ENGINE=InnoDB;

-- Historique des tarifs : une ligne par changement de prix, de TVA ou de statut d'un format de vente.
CREATE TABLE IF NOT EXISTS offer_price_history (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 offer_id INT UNSIGNED NOT NULL,
 price DECIMAL(14,2) NOT NULL,
 price_cdf DECIMAL(16,2) NULL,
 tax_pct DECIMAL(6,2) NOT NULL,
 active BOOLEAN NOT NULL,
 changed_by INT UNSIGNED NULL,
 changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX price_offer(offer_id,id),
 CONSTRAINT price_offer_fk FOREIGN KEY(offer_id) REFERENCES offers(id),
 CONSTRAINT price_user_fk FOREIGN KEY(changed_by) REFERENCES users(id)
) ENGINE=InnoDB;
INSERT INTO offer_price_history(offer_id,price,price_cdf,tax_pct,active,changed_by)
 SELECT id,price,price_cdf,tax_pct,active,NULL FROM offers;

ALTER TABLE suppliers
 ADD COLUMN phone VARCHAR(60) NOT NULL DEFAULT '',
 ADD COLUMN email VARCHAR(190) NOT NULL DEFAULT '',
 ADD COLUMN address VARCHAR(190) NOT NULL DEFAULT '',
 ADD COLUMN nif VARCHAR(60) NOT NULL DEFAULT '',
 ADD COLUMN rccm VARCHAR(60) NOT NULL DEFAULT '',
 ADD COLUMN payment_days INT UNSIGNED NOT NULL DEFAULT 0,
 ADD COLUMN currency ENUM('CDF','USD') NOT NULL DEFAULT 'CDF',
 ADD COLUMN active BOOLEAN NOT NULL DEFAULT TRUE;

-- Articles référencés chez un fournisseur, avec sa référence, son conditionnement et le dernier coût reçu.
CREATE TABLE IF NOT EXISTS product_suppliers (
 supplier_id INT UNSIGNED NOT NULL,
 product_id INT UNSIGNED NOT NULL,
 supplier_ref VARCHAR(80) NOT NULL DEFAULT '',
 packaging_id INT UNSIGNED NULL,
 preferred BOOLEAN NOT NULL DEFAULT FALSE,
 last_cost DECIMAL(16,6) NULL,
 last_cost_at DATETIME NULL,
 PRIMARY KEY(supplier_id,product_id),
 INDEX supplier_product(product_id),
 CONSTRAINT ps_supplier FOREIGN KEY(supplier_id) REFERENCES suppliers(id),
 CONSTRAINT ps_product FOREIGN KEY(product_id) REFERENCES products(id),
 CONSTRAINT ps_packaging FOREIGN KEY(packaging_id) REFERENCES product_packagings(id)
) ENGINE=InnoDB;

-- Lignes d'achat saisies par conditionnement : la quantité reste stockée en unité de base.
ALTER TABLE purchase_lines
 ADD COLUMN packaging_id INT UNSIGNED NULL,
 ADD COLUMN packaging_qty DECIMAL(16,3) NULL,
 ADD CONSTRAINT purchase_line_packaging FOREIGN KEY(packaging_id) REFERENCES product_packagings(id);
