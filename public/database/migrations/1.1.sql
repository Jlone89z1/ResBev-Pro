-- Exécuter une seule fois sur une base 1.0. Le schéma neuf inclut cette migration.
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
