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
