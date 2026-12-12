-- ResBev Pro ERP V3.0, Phase 3 lot A (socle). À exécuter une seule fois sur une base 1.7.
-- Le schéma neuf (schema.sql) inclut cette migration.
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
