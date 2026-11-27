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
