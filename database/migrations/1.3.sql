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
