SET default_storage_engine=InnoDB;
SET NAMES utf8mb4;
CREATE TABLE sites (id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(150) NOT NULL UNIQUE, allow_negative BOOLEAN NOT NULL DEFAULT FALSE);
CREATE TABLE users (id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, email VARCHAR(190) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL, role VARCHAR(30) NOT NULL, auth_version INT UNSIGNED NOT NULL DEFAULT 1, active BOOLEAN NOT NULL DEFAULT TRUE);
CREATE TABLE user_sites (user_id INT UNSIGNED, site_id INT UNSIGNED, PRIMARY KEY(user_id,site_id), FOREIGN KEY (user_id) REFERENCES users(id), FOREIGN KEY (site_id) REFERENCES sites(id));
CREATE TABLE role_permissions (role VARCHAR(30), permission VARCHAR(40), PRIMARY KEY(role,permission));
INSERT INTO role_permissions VALUES
('gerant','catalog'),('gerant','stock'),('gerant','stock.validate'),('gerant','purchase'),('gerant','pos'),('gerant','cancel'),('gerant','kitchen'),('gerant','bar'),('gerant','cash'),('gerant','reports'),('gerant','master'),
('comptable','reports'),('comptable','master'),('magasinier','stock'),('magasinier','purchase'),
('caissier','pos'),('caissier','cash'),('serveur','pos'),('barman','bar'),('cuisinier','kitchen');
CREATE TABLE login_limits (identity CHAR(64) PRIMARY KEY, attempts INT NOT NULL DEFAULT 0, last_attempt DATETIME NOT NULL);
CREATE TABLE audit_logs (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, site_id INT UNSIGNED NOT NULL, user_id INT UNSIGNED NOT NULL, action VARCHAR(80) NOT NULL, entity VARCHAR(90) NOT NULL, payload TEXT NOT NULL, ip VARCHAR(45) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX audit_site(site_id,id), FOREIGN KEY (site_id) REFERENCES sites(id), FOREIGN KEY (user_id) REFERENCES users(id));
CREATE TABLE warehouses (id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, site_id INT UNSIGNED NOT NULL, name VARCHAR(120) NOT NULL, UNIQUE(site_id,name), FOREIGN KEY (site_id) REFERENCES sites(id));
CREATE TABLE products (id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, sku VARCHAR(80) NOT NULL UNIQUE, name VARCHAR(150) NOT NULL, category VARCHAR(80) NOT NULL, base_unit VARCHAR(30) NOT NULL, station ENUM('bar','kitchen') NOT NULL, min_stock DECIMAL(16,3) NOT NULL DEFAULT 0, lead_days INT NOT NULL DEFAULT 3, active BOOLEAN NOT NULL DEFAULT TRUE);
CREATE TABLE offers (id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, site_id INT UNSIGNED NOT NULL, product_id INT UNSIGNED NOT NULL, label VARCHAR(100) NOT NULL, factor DECIMAL(16,3) NOT NULL, price DECIMAL(14,2) NOT NULL, tax_pct DECIMAL(6,2) NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT TRUE, UNIQUE(site_id,product_id,label), FOREIGN KEY (site_id) REFERENCES sites(id), FOREIGN KEY (product_id) REFERENCES products(id));
CREATE TABLE recipe_items (product_id INT UNSIGNED, ingredient_id INT UNSIGNED, quantity DECIMAL(16,3) NOT NULL, PRIMARY KEY(product_id,ingredient_id), FOREIGN KEY (product_id) REFERENCES products(id), FOREIGN KEY (ingredient_id) REFERENCES products(id));
CREATE TABLE promotions (id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, offer_id INT UNSIGNED NOT NULL, price DECIMAL(14,2) NOT NULL, starts_at DATETIME NOT NULL, ends_at DATETIME NOT NULL, FOREIGN KEY (offer_id) REFERENCES offers(id));
CREATE TABLE stock_levels (warehouse_id INT UNSIGNED, product_id INT UNSIGNED, qty DECIMAL(16,3) NOT NULL DEFAULT 0, unit_cost DECIMAL(16,6) NOT NULL DEFAULT 0, PRIMARY KEY(warehouse_id,product_id), FOREIGN KEY (warehouse_id) REFERENCES warehouses(id), FOREIGN KEY (product_id) REFERENCES products(id));
CREATE TABLE batches (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, warehouse_id INT UNSIGNED NOT NULL, product_id INT UNSIGNED NOT NULL, lot VARCHAR(80) NOT NULL, expires_on DATE NULL, qty DECIMAL(16,3) NOT NULL, INDEX batch_pick(warehouse_id,product_id,expires_on,id), FOREIGN KEY (warehouse_id) REFERENCES warehouses(id), FOREIGN KEY (product_id) REFERENCES products(id));
CREATE TABLE stock_movements (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, warehouse_id INT UNSIGNED NOT NULL, product_id INT UNSIGNED NOT NULL, delta DECIMAL(16,3) NOT NULL, unit_cost DECIMAL(16,6) NOT NULL, reason VARCHAR(100) NOT NULL, reference VARCHAR(100) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX usage_idx(warehouse_id,reason,created_at,product_id), FOREIGN KEY (warehouse_id) REFERENCES warehouses(id), FOREIGN KEY (product_id) REFERENCES products(id));
CREATE TABLE movement_batches (movement_id BIGINT UNSIGNED, batch_id BIGINT UNSIGNED, quantity DECIMAL(16,3) NOT NULL, PRIMARY KEY(movement_id,batch_id), FOREIGN KEY (movement_id) REFERENCES stock_movements(id), FOREIGN KEY (batch_id) REFERENCES batches(id));
CREATE TABLE suppliers (id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, site_id INT UNSIGNED NOT NULL, name VARCHAR(150) NOT NULL, contact VARCHAR(190) NOT NULL, lead_days INT NOT NULL DEFAULT 3, FOREIGN KEY (site_id) REFERENCES sites(id));
CREATE TABLE purchase_orders (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, supplier_id INT UNSIGNED NOT NULL, warehouse_id INT UNSIGNED NOT NULL, status ENUM('draft','approved','partial','received') NOT NULL DEFAULT 'draft', created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (supplier_id) REFERENCES suppliers(id), FOREIGN KEY (warehouse_id) REFERENCES warehouses(id));
CREATE TABLE purchase_lines (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, purchase_id BIGINT UNSIGNED NOT NULL, product_id INT UNSIGNED NOT NULL, qty DECIMAL(16,3) NOT NULL, received DECIMAL(16,3) NOT NULL DEFAULT 0, cost DECIMAL(16,6) NOT NULL, UNIQUE(purchase_id,product_id), FOREIGN KEY (purchase_id) REFERENCES purchase_orders(id), FOREIGN KEY (product_id) REFERENCES products(id));
CREATE TABLE inventories (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, warehouse_id INT UNSIGNED NOT NULL, product_id INT UNSIGNED NOT NULL, counted DECIMAL(16,3) NOT NULL, expected DECIMAL(16,3) NOT NULL, movement_id BIGINT UNSIGNED NOT NULL, status ENUM('pending','approved','stale') NOT NULL DEFAULT 'pending', created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (warehouse_id) REFERENCES warehouses(id), FOREIGN KEY (product_id) REFERENCES products(id));
CREATE TABLE customers (id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, site_id INT UNSIGNED NOT NULL, name VARCHAR(150) NOT NULL, phone VARCHAR(60) NOT NULL, credit_limit DECIMAL(14,2) NOT NULL DEFAULT 0, balance DECIMAL(14,2) NOT NULL DEFAULT 0, points INT NOT NULL DEFAULT 0, FOREIGN KEY (site_id) REFERENCES sites(id));
CREATE TABLE dining_tables (id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, site_id INT UNSIGNED NOT NULL, room VARCHAR(90) NOT NULL, name VARCHAR(90) NOT NULL, seats INT NOT NULL, x INT NOT NULL DEFAULT 0, y INT NOT NULL DEFAULT 0, UNIQUE(site_id,room,name), FOREIGN KEY (site_id) REFERENCES sites(id));
CREATE TABLE reservations (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, table_id INT UNSIGNED NOT NULL, guest VARCHAR(150) NOT NULL, starts_at DATETIME NOT NULL, ends_at DATETIME NOT NULL, guests INT NOT NULL, status ENUM('confirmed','seated','cancelled','no_show') NOT NULL DEFAULT 'confirmed', INDEX reservation_table(table_id,starts_at,ends_at), FOREIGN KEY (table_id) REFERENCES dining_tables(id));
CREATE TABLE orders (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, site_id INT UNSIGNED NOT NULL, warehouse_id INT UNSIGNED NOT NULL, user_id INT UNSIGNED NOT NULL, customer_id INT UNSIGNED NULL, table_id INT UNSIGNED NULL, channel ENUM('table','takeout','delivery','counter') NOT NULL, status ENUM('open','paid','cancelled') NOT NULL DEFAULT 'open', total DECIMAL(14,2) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX order_site(site_id,created_at), FOREIGN KEY (site_id) REFERENCES sites(id), FOREIGN KEY (warehouse_id) REFERENCES warehouses(id), FOREIGN KEY (user_id) REFERENCES users(id), FOREIGN KEY (customer_id) REFERENCES customers(id), FOREIGN KEY (table_id) REFERENCES dining_tables(id));
CREATE TABLE order_lines (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, order_id BIGINT UNSIGNED NOT NULL, offer_id INT UNSIGNED NOT NULL, description VARCHAR(230) NOT NULL, quantity INT NOT NULL, unit_price DECIMAL(14,2) NOT NULL, tax_pct DECIMAL(6,2) NOT NULL, unit_cost DECIMAL(16,6) NOT NULL, station ENUM('bar','kitchen') NOT NULL, note VARCHAR(190) NOT NULL DEFAULT '', state ENUM('new','preparing','ready','served') NOT NULL DEFAULT 'new', INDEX kitchen_queue(station,state,id), FOREIGN KEY (order_id) REFERENCES orders(id), FOREIGN KEY (offer_id) REFERENCES offers(id));
CREATE TABLE exchange_rates (site_id INT UNSIGNED, currency CHAR(3), day DATE, rate DECIMAL(16,6) NOT NULL, PRIMARY KEY(site_id,currency,day), FOREIGN KEY (site_id) REFERENCES sites(id));
CREATE TABLE cash_sessions (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, site_id INT UNSIGNED NOT NULL, user_id INT UNSIGNED NOT NULL, opening DECIMAL(14,2) NOT NULL, expected DECIMAL(14,2) NULL, counted DECIMAL(14,2) NULL, opened_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, closed_at DATETIME NULL, FOREIGN KEY (site_id) REFERENCES sites(id), FOREIGN KEY (user_id) REFERENCES users(id));
CREATE TABLE cash_balances (session_id BIGINT UNSIGNED, currency CHAR(3), opening DECIMAL(14,2) NOT NULL, expected DECIMAL(14,2) NULL, counted DECIMAL(14,2) NULL, PRIMARY KEY(session_id,currency), FOREIGN KEY (session_id) REFERENCES cash_sessions(id));
CREATE TABLE payments (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, order_id BIGINT UNSIGNED NOT NULL, session_id BIGINT UNSIGNED NOT NULL, method ENUM('cash','card','mpesa','airtel','orange','transfer','credit','cheque','gift') NOT NULL, currency CHAR(3) NOT NULL, amount DECIMAL(14,2) NOT NULL, rate DECIMAL(16,6) NOT NULL, base_amount DECIMAL(14,2) NOT NULL, reference VARCHAR(100) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (order_id) REFERENCES orders(id), FOREIGN KEY (session_id) REFERENCES cash_sessions(id));
CREATE TABLE invoice_sequences (site_id INT UNSIGNED PRIMARY KEY, next_number BIGINT UNSIGNED NOT NULL, FOREIGN KEY (site_id) REFERENCES sites(id));
CREATE TABLE invoices (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, order_id BIGINT UNSIGNED NOT NULL UNIQUE REFERENCES orders(id), site_id INT UNSIGNED NOT NULL, number BIGINT UNSIGNED NOT NULL, issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(site_id,number), FOREIGN KEY (site_id) REFERENCES sites(id));
CREATE TABLE expenses (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, site_id INT UNSIGNED NOT NULL, label VARCHAR(150) NOT NULL, category VARCHAR(80) NOT NULL, amount DECIMAL(14,2) NOT NULL, incurred_on DATE NOT NULL, FOREIGN KEY (site_id) REFERENCES sites(id));
CREATE TABLE employees (id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, site_id INT UNSIGNED NOT NULL, name VARCHAR(150) NOT NULL, position VARCHAR(100) NOT NULL, contract VARCHAR(80) NOT NULL, FOREIGN KEY (site_id) REFERENCES sites(id));
CREATE TABLE shifts (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, employee_id INT UNSIGNED NOT NULL, starts_at DATETIME NOT NULL, ends_at DATETIME NOT NULL, FOREIGN KEY (employee_id) REFERENCES employees(id));
CREATE TABLE operations (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, site_id INT UNSIGNED NOT NULL, kind ENUM('delivery','event','equipment','message','returnable','supplier_invoice','supplier_payment','attendance','waste','open_bottle','review') NOT NULL, label VARCHAR(150) NOT NULL, detail VARCHAR(500) NOT NULL, status ENUM('open','progress','closed') NOT NULL DEFAULT 'open', due_on DATE NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (site_id) REFERENCES sites(id));
CREATE TABLE requests (user_id INT UNSIGNED, site_id INT UNSIGNED, request_key CHAR(36), fingerprint CHAR(64) NOT NULL, response TEXT NULL, PRIMARY KEY(user_id,site_id,request_key), FOREIGN KEY (user_id) REFERENCES users(id), FOREIGN KEY (site_id) REFERENCES sites(id));
CREATE TABLE credit_receipts (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, customer_id INT UNSIGNED NOT NULL, session_id BIGINT UNSIGNED NOT NULL, method ENUM('cash','card','mpesa','airtel','orange','transfer','cheque') NOT NULL, currency CHAR(3) NOT NULL, amount DECIMAL(14,2) NOT NULL, rate DECIMAL(16,6) NOT NULL, base_amount DECIMAL(14,2) NOT NULL, reference VARCHAR(100) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (customer_id) REFERENCES customers(id), FOREIGN KEY (session_id) REFERENCES cash_sessions(id));
-- Tables et colonnes de la version 1.1.
ALTER TABLE users ADD COLUMN display_name VARCHAR(150) NOT NULL DEFAULT '',
  ADD COLUMN totp_secret VARCHAR(255) NULL, ADD COLUMN totp_step BIGINT NOT NULL DEFAULT -1;
CREATE TABLE auth_sessions (
 id CHAR(64) PRIMARY KEY, user_id INT UNSIGNED NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 last_seen DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, ip VARCHAR(45) NOT NULL, revoked_at DATETIME NULL,
 INDEX (user_id,last_seen), FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;
CREATE TABLE stock_campaigns (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, warehouse_id INT UNSIGNED NOT NULL,
 title VARCHAR(150) NOT NULL, state ENUM('counting','submitted','posted','cancelled') NOT NULL DEFAULT 'counting',
 created_by INT UNSIGNED NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 posted_at DATETIME NULL, FOREIGN KEY (warehouse_id) REFERENCES warehouses(id), FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB;
CREATE TABLE stock_campaign_lines (
 campaign_id BIGINT UNSIGNED NOT NULL, product_id INT UNSIGNED NOT NULL, expected DECIMAL(16,3) NOT NULL,
 counted DECIMAL(16,3) NULL, revision BIGINT UNSIGNED NOT NULL, PRIMARY KEY(campaign_id,product_id),
 FOREIGN KEY (campaign_id) REFERENCES stock_campaigns(id), FOREIGN KEY (product_id) REFERENCES products(id)
) ENGINE=InnoDB;
CREATE TABLE gl_accounts (
 site_id INT UNSIGNED NOT NULL, account VARCHAR(16) NOT NULL, label VARCHAR(150) NOT NULL,
 class ENUM('asset','liability','equity','income','expense') NOT NULL, active BOOLEAN DEFAULT TRUE,
 PRIMARY KEY(site_id,account), FOREIGN KEY (site_id) REFERENCES sites(id)
) ENGINE=InnoDB;
CREATE TABLE gl_periods (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, site_id INT UNSIGNED NOT NULL, title VARCHAR(100) NOT NULL,
 starts_on DATE NOT NULL, ends_on DATE NOT NULL, closed_at DATETIME NULL, INDEX(site_id,starts_on,ends_on),
 FOREIGN KEY (site_id) REFERENCES sites(id)
) ENGINE=InnoDB;
CREATE TABLE gl_entries (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, site_id INT UNSIGNED NOT NULL, period_id BIGINT UNSIGNED NULL,
 journal ENUM('VE','CA','BQ','AC','OD','AN') NOT NULL, booked_on DATE NOT NULL, label VARCHAR(150) NOT NULL,
 source VARCHAR(80) NULL, reversed_id BIGINT UNSIGNED NULL, actor_id INT UNSIGNED NOT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(site_id,source), UNIQUE(reversed_id), UNIQUE(site_id,id),
 INDEX(site_id,booked_on,journal), FOREIGN KEY (site_id) REFERENCES sites(id),
 FOREIGN KEY (period_id) REFERENCES gl_periods(id), FOREIGN KEY (actor_id) REFERENCES users(id), FOREIGN KEY (reversed_id) REFERENCES gl_entries(id)
) ENGINE=InnoDB;
CREATE TABLE gl_lines (
 entry_id BIGINT UNSIGNED NOT NULL, site_id INT UNSIGNED NOT NULL, account VARCHAR(16) NOT NULL,
 debit DECIMAL(16,2) NOT NULL, credit DECIMAL(16,2) NOT NULL, PRIMARY KEY(entry_id,account),
 FOREIGN KEY (site_id,entry_id) REFERENCES gl_entries(site_id,id), FOREIGN KEY (site_id,account) REFERENCES gl_accounts(site_id,account)
) ENGINE=InnoDB;
INSERT INTO role_permissions VALUES ('gerant','accounting'),('comptable','accounting');
CREATE TABLE role_directory (
 code VARCHAR(30) PRIMARY KEY, label VARCHAR(100) NOT NULL, builtin BOOLEAN NOT NULL DEFAULT FALSE
) ENGINE=InnoDB;
INSERT INTO role_directory VALUES ('gerant','Gérant',1),('comptable','Comptable',1),('magasinier','Magasinier',1),
 ('caissier','Caissier',1),('serveur','Serveur',1),('barman','Barman',1),('cuisinier','Cuisinier',1);
CREATE INDEX movement_revision ON stock_movements(warehouse_id,product_id,id);
CREATE TABLE auth_recovery_codes (
 user_id INT UNSIGNED NOT NULL, digest CHAR(64) NOT NULL, used_at DATETIME NULL,
 PRIMARY KEY(user_id,digest), FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;
CREATE TABLE supplier_settlements (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, purchase_id BIGINT UNSIGNED NOT NULL,
 entry_id BIGINT UNSIGNED NULL UNIQUE, amount DECIMAL(16,2) NOT NULL, paid_on DATE NOT NULL,
 reference VARCHAR(100) NOT NULL, INDEX(purchase_id), FOREIGN KEY (purchase_id) REFERENCES purchase_orders(id),
 FOREIGN KEY (entry_id) REFERENCES gl_entries(id)
) ENGINE=InnoDB;
ALTER TABLE offers ADD COLUMN price_cdf DECIMAL(16,2) NULL;
ALTER TABLE promotions ADD COLUMN price_cdf DECIMAL(16,2) NULL;
ALTER TABLE orders ADD COLUMN total_cdf DECIMAL(16,2) NULL, ADD COLUMN cdf_rate DECIMAL(16,6) NULL;
ALTER TABLE order_lines ADD COLUMN unit_price_cdf DECIMAL(16,2) NULL;
ALTER TABLE warehouses ADD COLUMN kind ENUM('depot','bar','kitchen','room','office','other') NOT NULL DEFAULT 'depot';
CREATE TABLE asset_items (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, site_id INT UNSIGNED NOT NULL, code VARCHAR(80) NOT NULL,
 name VARCHAR(150) NOT NULL, category ENUM('empty_bottle','notebook','glass','tray','chair','table','other') NOT NULL,
 min_qty INT UNSIGNED NOT NULL DEFAULT 0, UNIQUE(site_id,code), FOREIGN KEY(site_id) REFERENCES sites(id)
) ENGINE=InnoDB;
CREATE TABLE asset_levels (
 item_id INT UNSIGNED NOT NULL, warehouse_id INT UNSIGNED NOT NULL, qty INT UNSIGNED NOT NULL DEFAULT 0,
 PRIMARY KEY(item_id,warehouse_id), FOREIGN KEY(item_id) REFERENCES asset_items(id), FOREIGN KEY(warehouse_id) REFERENCES warehouses(id)
) ENGINE=InnoDB;
CREATE TABLE asset_movements (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, site_id INT UNSIGNED NOT NULL,
 item_id INT UNSIGNED NOT NULL, warehouse_id INT UNSIGNED NOT NULL, target_id INT UNSIGNED NULL,
 kind ENUM('entry','transfer','return','breakage','loss','count','consume') NOT NULL, qty INT UNSIGNED NOT NULL,
 delta INT NOT NULL, balance INT UNSIGNED NOT NULL, target_balance INT UNSIGNED NULL,
 reference VARCHAR(150) NOT NULL, actor_id INT UNSIGNED NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX(site_id,id), FOREIGN KEY(site_id) REFERENCES sites(id), FOREIGN KEY(item_id) REFERENCES asset_items(id),
 FOREIGN KEY(warehouse_id) REFERENCES warehouses(id), FOREIGN KEY(target_id) REFERENCES warehouses(id),
 FOREIGN KEY(actor_id) REFERENCES users(id)
) ENGINE=InnoDB;
CREATE TABLE depot_transfers (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, site_id INT UNSIGNED NOT NULL, source_id INT UNSIGNED NOT NULL,
 target_id INT UNSIGNED NOT NULL, actor_id INT UNSIGNED NOT NULL, reference VARCHAR(70) NOT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX(site_id,id),
 FOREIGN KEY(site_id) REFERENCES sites(id), FOREIGN KEY(source_id) REFERENCES warehouses(id),
 FOREIGN KEY(target_id) REFERENCES warehouses(id), FOREIGN KEY(actor_id) REFERENCES users(id)
) ENGINE=InnoDB;
CREATE TABLE depot_transfer_lines (
 transfer_id BIGINT UNSIGNED NOT NULL, product_id INT UNSIGNED NOT NULL, qty DECIMAL(16,3) NOT NULL,
 PRIMARY KEY(transfer_id,product_id), FOREIGN KEY(transfer_id) REFERENCES depot_transfers(id),
 FOREIGN KEY(product_id) REFERENCES products(id)
) ENGINE=InnoDB;
CREATE TABLE purchase_receipts (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, purchase_id BIGINT UNSIGNED NOT NULL,
 movement_id BIGINT UNSIGNED NOT NULL UNIQUE, received_by INT UNSIGNED NOT NULL,
 lot VARCHAR(100) NOT NULL, expires_on DATE NULL,
 INDEX(purchase_id,id), FOREIGN KEY(purchase_id) REFERENCES purchase_orders(id),
 FOREIGN KEY(movement_id) REFERENCES stock_movements(id), FOREIGN KEY(received_by) REFERENCES users(id)
) ENGINE=InnoDB;
ALTER TABLE orders ADD COLUMN bar_warehouse_id INT UNSIGNED NULL,
 ADD CONSTRAINT fk_orders_bar_warehouse FOREIGN KEY(bar_warehouse_id) REFERENCES warehouses(id);
ALTER TABLE sites
 ADD COLUMN receipt_name VARCHAR(150) NOT NULL DEFAULT '',
 ADD COLUMN receipt_address VARCHAR(190) NOT NULL DEFAULT '',
 ADD COLUMN receipt_phone VARCHAR(60) NOT NULL DEFAULT '',
 ADD COLUMN receipt_footer VARCHAR(190) NOT NULL DEFAULT '',
 ADD COLUMN paper_width ENUM('58','80') NOT NULL DEFAULT '80',
 ADD COLUMN auto_print BOOLEAN NOT NULL DEFAULT TRUE,
 ADD COLUMN public_menu BOOLEAN NOT NULL DEFAULT TRUE,
 ADD COLUMN default_service_id INT UNSIGNED NULL,
 ADD COLUMN default_bar_id INT UNSIGNED NULL,
 ADD COLUMN settings_revision INT UNSIGNED NOT NULL DEFAULT 0,
 ADD FOREIGN KEY(default_service_id) REFERENCES warehouses(id),
 ADD FOREIGN KEY(default_bar_id) REFERENCES warehouses(id);
ALTER TABLE invoices ADD COLUMN receipt_profile JSON NULL;
INSERT INTO role_permissions VALUES ('gerant','settings');
CREATE TABLE waitstaff (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, site_id INT UNSIGNED NOT NULL,
 name VARCHAR(150) NOT NULL, code VARCHAR(32) NOT NULL, phone VARCHAR(60) NOT NULL DEFAULT '',
 user_id INT UNSIGNED NULL, active BOOLEAN NOT NULL DEFAULT TRUE,
 UNIQUE(site_id,code), UNIQUE(site_id,user_id), UNIQUE(site_id,id),
 FOREIGN KEY(site_id) REFERENCES sites(id), FOREIGN KEY(user_id) REFERENCES users(id)
) ENGINE=InnoDB;
ALTER TABLE orders ADD COLUMN waiter_id INT UNSIGNED NULL, ADD COLUMN waiter_name VARCHAR(150) NULL,
 ADD INDEX staff_orders(site_id,waiter_id,created_at),
 ADD FOREIGN KEY(site_id,waiter_id) REFERENCES waitstaff(site_id,id);
INSERT INTO role_permissions VALUES ('gerant','waitstaff');
ALTER TABLE products
 ADD COLUMN supplier_barcode VARCHAR(64) NULL,
 ADD COLUMN brand VARCHAR(100) NOT NULL DEFAULT '',
 ADD COLUMN description VARCHAR(500) NOT NULL DEFAULT '',
 ADD UNIQUE KEY uq_products_supplier_barcode (supplier_barcode);
CREATE TABLE IF NOT EXISTS user_preferences (
  user_id INT UNSIGNED PRIMARY KEY,
  theme ENUM('light','dark') NOT NULL,
  preferred_site_id INT UNSIGNED NULL,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (preferred_site_id) REFERENCES sites(id) ON DELETE SET NULL
) ENGINE=InnoDB;
CREATE INDEX invoices_site_issued ON invoices(site_id,issued_at,id);
CREATE INDEX orders_site_recent ON orders(site_id,id);
CREATE TABLE IF NOT EXISTS maintenance_gate (
 id TINYINT UNSIGNED PRIMARY KEY
) ENGINE=InnoDB;
INSERT IGNORE INTO maintenance_gate VALUES(1);

CREATE TABLE IF NOT EXISTS maintenance_backups (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 actor_id INT UNSIGNED NOT NULL,
 kind VARCHAR(20) NOT NULL,
 payload MEDIUMTEXT NOT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(actor_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS fiscal_closures (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 site_id INT UNSIGNED NOT NULL,
 starts_on DATE NOT NULL,
 ends_on DATE NOT NULL,
 period_count INT UNSIGNED NOT NULL,
 entry_count BIGINT UNSIGNED NOT NULL,
 debit DECIMAL(24,2) NOT NULL,
 credit DECIMAL(24,2) NOT NULL,
 net_result DECIMAL(24,2) NOT NULL,
 closed_by INT UNSIGNED NOT NULL,
 closed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(site_id,starts_on,ends_on),
 FOREIGN KEY(site_id) REFERENCES sites(id),
 FOREIGN KEY(closed_by) REFERENCES users(id)
) ENGINE=InnoDB;

-- 3.0 socle (Phase 3 lot A)
CREATE TABLE IF NOT EXISTS companies (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 name VARCHAR(150) NOT NULL,
 legal_name VARCHAR(190) NOT NULL DEFAULT '',
 rccm VARCHAR(60) NOT NULL DEFAULT '',
 id_nat VARCHAR(60) NOT NULL DEFAULT '',
 nif VARCHAR(60) NOT NULL DEFAULT '',
 address VARCHAR(190) NOT NULL DEFAULT '',
 phone VARCHAR(60) NOT NULL DEFAULT '',
 email VARCHAR(190) NOT NULL DEFAULT '',
 mfa_required_admin BOOLEAN NOT NULL DEFAULT FALSE,
 active BOOLEAN NOT NULL DEFAULT TRUE,
 settings_revision INT UNSIGNED NOT NULL DEFAULT 0,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
INSERT IGNORE INTO companies(id,name) VALUES(1,'Entreprise principale');

ALTER TABLE sites
 ADD COLUMN company_id INT UNSIGNED NOT NULL DEFAULT 1 AFTER id,
 ADD COLUMN pos_lock_minutes TINYINT UNSIGNED NOT NULL DEFAULT 0,
 DROP INDEX name,
 ADD UNIQUE KEY site_company_name(company_id,name),
 ADD CONSTRAINT site_company FOREIGN KEY(company_id) REFERENCES companies(id);

ALTER TABLE users
 ADD COLUMN company_id INT UNSIGNED NOT NULL DEFAULT 1 AFTER id,
 ADD COLUMN pin_hash VARCHAR(255) NULL,
 ADD COLUMN pin_failures TINYINT UNSIGNED NOT NULL DEFAULT 0,
 ADD INDEX user_company(company_id),
 ADD CONSTRAINT user_company_fk FOREIGN KEY(company_id) REFERENCES companies(id);

ALTER TABLE role_directory
 ADD COLUMN company_id INT UNSIGNED NOT NULL DEFAULT 1 FIRST,
 DROP PRIMARY KEY,
 ADD PRIMARY KEY(company_id,code),
 ADD CONSTRAINT role_company FOREIGN KEY(company_id) REFERENCES companies(id);

ALTER TABLE role_permissions
 ADD COLUMN company_id INT UNSIGNED NOT NULL DEFAULT 1 FIRST,
 DROP PRIMARY KEY,
 ADD PRIMARY KEY(company_id,role,permission);

-- Rôle par établissement : NULL = rôle principal du compte.
ALTER TABLE user_sites ADD COLUMN role VARCHAR(30) NULL;

ALTER TABLE audit_logs ADD INDEX audit_user(user_id,id), ADD INDEX audit_action(site_id,action,id);

-- Catalogue partagé par les établissements d'une même entreprise, isolé entre entreprises.
ALTER TABLE products
 ADD COLUMN company_id INT UNSIGNED NOT NULL DEFAULT 1 AFTER id,
 DROP INDEX sku,
 DROP INDEX uq_products_supplier_barcode,
 ADD UNIQUE KEY product_company_sku(company_id,sku),
 ADD UNIQUE KEY product_company_barcode(company_id,supplier_barcode),
 ADD CONSTRAINT product_company FOREIGN KEY(company_id) REFERENCES companies(id);

-- 3.0 catalogue (Phase 3 lot B)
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

-- 3.0 stock (Phase 3 lot C)
-- ResBev Pro ERP V3.0 — Phase 3, lot C : stock et achats.
-- À appliquer une fois, après 3.0-catalogue.sql.

-- Emplacements : un emplacement peut être mis hors service sans perdre son historique.
ALTER TABLE warehouses ADD COLUMN active BOOLEAN NOT NULL DEFAULT TRUE;

-- Registre des mouvements : auteur et note, et registre non modifiable.
ALTER TABLE stock_movements
 ADD COLUMN actor_id INT UNSIGNED NULL,
 ADD COLUMN note VARCHAR(190) NOT NULL DEFAULT '',
 ADD INDEX ledger_idx(warehouse_id,created_at,id),
 ADD CONSTRAINT fk_movement_actor FOREIGN KEY(actor_id) REFERENCES users(id);

DELIMITER //
CREATE TRIGGER stock_movements_immutable BEFORE UPDATE ON stock_movements FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Registre des mouvements : une ligne ne se modifie pas, passez un mouvement inverse.';
END//
CREATE TRIGGER stock_movements_no_delete BEFORE DELETE ON stock_movements FOR EACH ROW
BEGIN
  IF COALESCE(@resbev_maintenance,0) <> 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Registre des mouvements : une ligne ne se supprime pas.';
  END IF;
END//
DELIMITER ;

-- Transferts en trois étapes : demandé, expédié (en transit), réceptionné.
ALTER TABLE depot_transfers
 ADD COLUMN status ENUM('requested','shipped','received','cancelled') NOT NULL DEFAULT 'received',
 ADD COLUMN note VARCHAR(190) NOT NULL DEFAULT '',
 ADD COLUMN shipped_by INT UNSIGNED NULL, ADD COLUMN shipped_at DATETIME NULL,
 ADD COLUMN received_by INT UNSIGNED NULL, ADD COLUMN received_at DATETIME NULL,
 ADD COLUMN cancelled_by INT UNSIGNED NULL, ADD COLUMN cancelled_at DATETIME NULL,
 ADD INDEX transfer_status(site_id,status,id),
 ADD CONSTRAINT fk_transfer_shipper FOREIGN KEY(shipped_by) REFERENCES users(id),
 ADD CONSTRAINT fk_transfer_receiver FOREIGN KEY(received_by) REFERENCES users(id),
 ADD CONSTRAINT fk_transfer_canceller FOREIGN KEY(cancelled_by) REFERENCES users(id);
ALTER TABLE depot_transfer_lines
 ADD COLUMN shipped DECIMAL(16,3) NULL,
 ADD COLUMN received DECIMAL(16,3) NULL;
UPDATE depot_transfers SET shipped_by=actor_id,shipped_at=created_at,received_by=actor_id,received_at=created_at;
UPDATE depot_transfer_lines SET shipped=qty,received=qty;
-- Lots et coûts sortis du dépôt source, recréés à l'identique à la réception.
CREATE TABLE depot_transfer_batches (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, transfer_id BIGINT UNSIGNED NOT NULL, product_id INT UNSIGNED NOT NULL,
 lot VARCHAR(80) NOT NULL, expires_on DATE NULL, qty DECIMAL(16,3) NOT NULL, unit_cost DECIMAL(16,6) NOT NULL,
 INDEX(transfer_id,product_id), FOREIGN KEY(transfer_id) REFERENCES depot_transfers(id), FOREIGN KEY(product_id) REFERENCES products(id)
) ENGINE=InnoDB;

-- Bons de commande : date prévue, note, auteur, approbation, annulation et solde.
ALTER TABLE purchase_orders
 MODIFY status ENUM('draft','approved','partial','received','closed','cancelled') NOT NULL DEFAULT 'draft',
 ADD COLUMN expected_on DATE NULL,
 ADD COLUMN note VARCHAR(190) NOT NULL DEFAULT '',
 ADD COLUMN created_by INT UNSIGNED NULL,
 ADD COLUMN approved_by INT UNSIGNED NULL, ADD COLUMN approved_at DATETIME NULL,
 ADD COLUMN closed_by INT UNSIGNED NULL, ADD COLUMN closed_at DATETIME NULL,
 ADD COLUMN close_reason VARCHAR(190) NOT NULL DEFAULT '',
 ADD CONSTRAINT fk_purchase_creator FOREIGN KEY(created_by) REFERENCES users(id),
 ADD CONSTRAINT fk_purchase_approver FOREIGN KEY(approved_by) REFERENCES users(id),
 ADD CONSTRAINT fk_purchase_closer FOREIGN KEY(closed_by) REFERENCES users(id);

-- 3.0 inventaires (Phase 3 lot D)
-- ResBev Pro ERP V3.0 — Phase 3, lot D : inventaires.
-- À appliquer une fois, après 3.0-stock.sql.

-- Contrôle à quatre yeux : l'ajustement d'inventaire est approuvé par un autre utilisateur que le compteur.
ALTER TABLE sites ADD COLUMN inventory_second_approval BOOLEAN NOT NULL DEFAULT TRUE;

-- Campagnes : double comptage, auteurs de chaque étape, valeur des écarts.
ALTER TABLE stock_campaigns
 ADD COLUMN double_count BOOLEAN NOT NULL DEFAULT FALSE,
 ADD COLUMN submitted_by INT UNSIGNED NULL, ADD COLUMN submitted_at DATETIME NULL,
 ADD COLUMN posted_by INT UNSIGNED NULL,
 ADD COLUMN gain_value DECIMAL(16,2) NULL, ADD COLUMN loss_value DECIMAL(16,2) NULL,
 ADD CONSTRAINT fk_campaign_submitter FOREIGN KEY(submitted_by) REFERENCES users(id),
 ADD CONSTRAINT fk_campaign_poster FOREIGN KEY(posted_by) REFERENCES users(id);
ALTER TABLE stock_campaign_lines
 ADD COLUMN count1 DECIMAL(16,3) NULL, ADD COLUMN count1_by INT UNSIGNED NULL,
 ADD COLUMN count2 DECIMAL(16,3) NULL, ADD COLUMN count2_by INT UNSIGNED NULL,
 ADD COLUMN counted_by INT UNSIGNED NULL,
 ADD COLUMN unit_cost DECIMAL(16,6) NULL,
 ADD COLUMN value DECIMAL(16,2) NULL,
 ADD CONSTRAINT fk_line_count1 FOREIGN KEY(count1_by) REFERENCES users(id),
 ADD CONSTRAINT fk_line_count2 FOREIGN KEY(count2_by) REFERENCES users(id),
 ADD CONSTRAINT fk_line_counter FOREIGN KEY(counted_by) REFERENCES users(id);

-- Comptage rapide (écran Stock) : auteur et approbateur.
ALTER TABLE inventories
 ADD COLUMN created_by INT UNSIGNED NULL, ADD COLUMN approved_by INT UNSIGNED NULL,
 ADD CONSTRAINT fk_inventory_creator FOREIGN KEY(created_by) REFERENCES users(id),
 ADD CONSTRAINT fk_inventory_approver FOREIGN KEY(approved_by) REFERENCES users(id);

-- 3.0 caisse (Phase 3 lot E)
-- ResBev Pro ERP V3.0 — Phase 3, lot E : caisse et POS.
-- À appliquer une fois, après 3.0-inventaires.sql.

-- Journée commerciale : les ventes entre minuit et l'heure de bascule appartiennent à la veille.
ALTER TABLE sites ADD COLUMN day_cutoff_hour TINYINT UNSIGNED NOT NULL DEFAULT 6;

-- Ventes : journée commerciale, remboursement (annulation compensatoire d'une vente payée).
ALTER TABLE orders
 MODIFY status ENUM('open','paid','cancelled','refunded') NOT NULL DEFAULT 'open',
 ADD COLUMN business_day DATE NULL,
 ADD COLUMN refund_reason VARCHAR(190) NULL,
 ADD COLUMN refunded_by INT UNSIGNED NULL, ADD COLUMN refund_approved_by INT UNSIGNED NULL, ADD COLUMN refunded_at DATETIME NULL,
 ADD INDEX order_business_day(site_id,business_day),
 ADD CONSTRAINT fk_order_refunder FOREIGN KEY(refunded_by) REFERENCES users(id),
 ADD CONSTRAINT fk_order_refund_approver FOREIGN KEY(refund_approved_by) REFERENCES users(id);
UPDATE orders SET business_day=DATE(DATE_SUB(created_at,INTERVAL 6 HOUR));

-- Règlements : monnaie rendue et remboursements sont des lignes négatives, jamais des suppressions.
ALTER TABLE payments ADD COLUMN kind ENUM('payment','change','refund') NOT NULL DEFAULT 'payment';

-- Avoirs : numérotation continue par établissement.
CREATE TABLE credit_notes (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, order_id BIGINT UNSIGNED NOT NULL UNIQUE, site_id INT UNSIGNED NOT NULL,
 number BIGINT UNSIGNED NOT NULL, reason VARCHAR(190) NOT NULL, actor_id INT UNSIGNED NOT NULL, approver_id INT UNSIGNED NOT NULL,
 restocked BOOLEAN NOT NULL, issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(site_id,number),
 FOREIGN KEY(order_id) REFERENCES orders(id), FOREIGN KEY(site_id) REFERENCES sites(id),
 FOREIGN KEY(actor_id) REFERENCES users(id), FOREIGN KEY(approver_id) REFERENCES users(id)
) ENGINE=InnoDB;

-- Sessions de caisse : journée, note de clôture, rapport Z numéroté et figé.
ALTER TABLE cash_sessions
 ADD COLUMN business_day DATE NULL,
 ADD COLUMN closing_note VARCHAR(255) NOT NULL DEFAULT '',
 ADD COLUMN z_number BIGINT UNSIGNED NULL,
 ADD COLUMN z_report MEDIUMTEXT NULL,
 ADD UNIQUE z_unique(site_id,z_number);
UPDATE cash_sessions SET business_day=DATE(DATE_SUB(opened_at,INTERVAL 6 HOUR));
CREATE TABLE cash_counts (
 session_id BIGINT UNSIGNED NOT NULL, currency CHAR(3) NOT NULL, denomination DECIMAL(12,2) NOT NULL, qty INT UNSIGNED NOT NULL,
 PRIMARY KEY(session_id,currency,denomination), FOREIGN KEY(session_id) REFERENCES cash_sessions(id)
) ENGINE=InnoDB;
CREATE TABLE cash_method_totals (
 session_id BIGINT UNSIGNED NOT NULL, method VARCHAR(20) NOT NULL, currency CHAR(3) NOT NULL,
 expected DECIMAL(14,2) NOT NULL, declared DECIMAL(14,2) NOT NULL,
 PRIMARY KEY(session_id,method,currency), FOREIGN KEY(session_id) REFERENCES cash_sessions(id)
) ENGINE=InnoDB;
CREATE TABLE report_sequences (
 site_id INT UNSIGNED NOT NULL, kind VARCHAR(20) NOT NULL, next_number BIGINT UNSIGNED NOT NULL,
 PRIMARY KEY(site_id,kind), FOREIGN KEY(site_id) REFERENCES sites(id)
) ENGINE=InnoDB;

-- 3.0 documents (Phase 3 lot F)
-- Documents (Phase 3 lot F) : code de vérification des factures, client facturé, numérotation non modifiable.
ALTER TABLE invoices
  ADD COLUMN verification_code CHAR(20) NULL,
  ADD COLUMN bill_to_name VARCHAR(190) NULL,
  ADD COLUMN bill_to_nif VARCHAR(60) NULL,
  ADD COLUMN bill_to_address VARCHAR(190) NULL,
  ADD COLUMN billed_by INT UNSIGNED NULL,
  ADD COLUMN billed_at DATETIME NULL;
UPDATE invoices SET verification_code=UPPER(SUBSTRING(SHA2(CONCAT(id,'-',order_id,'-',UUID(),'-',RAND()),256),1,20)) WHERE verification_code IS NULL;
ALTER TABLE invoices MODIFY verification_code CHAR(20) NOT NULL, ADD UNIQUE KEY invoice_verification(verification_code);

DELIMITER //
CREATE TRIGGER invoices_controlled BEFORE UPDATE ON invoices FOR EACH ROW
BEGIN
  IF NEW.number <> OLD.number OR NEW.site_id <> OLD.site_id OR NEW.order_id <> OLD.order_id
     OR NEW.issued_at <> OLD.issued_at OR NEW.verification_code <> OLD.verification_code
     OR (OLD.bill_to_name IS NOT NULL AND (NOT (NEW.bill_to_name <=> OLD.bill_to_name) OR NOT (NEW.bill_to_nif <=> OLD.bill_to_nif) OR NOT (NEW.bill_to_address <=> OLD.bill_to_address))) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Numérotation contrôlée : une facture émise ne se modifie pas.';
  END IF;
END//
CREATE TRIGGER invoices_no_delete BEFORE DELETE ON invoices FOR EACH ROW
BEGIN
  IF COALESCE(@resbev_maintenance,0) <> 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Numérotation contrôlée : une facture émise ne se supprime pas.';
  END IF;
END//
CREATE TRIGGER credit_notes_controlled BEFORE UPDATE ON credit_notes FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Numérotation contrôlée : un avoir émis ne se modifie pas.';
END//
CREATE TRIGGER credit_notes_no_delete BEFORE DELETE ON credit_notes FOR EACH ROW
BEGIN
  IF COALESCE(@resbev_maintenance,0) <> 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Numérotation contrôlée : un avoir émis ne se supprime pas.';
  END IF;
END//
DELIMITER ;

-- 3.0 : double authentification exigée par utilisateur (après 3.0-documents.sql).
ALTER TABLE users ADD COLUMN mfa_required BOOLEAN NOT NULL DEFAULT FALSE;
