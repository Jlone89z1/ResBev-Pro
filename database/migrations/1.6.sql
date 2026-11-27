ALTER TABLE products
 ADD COLUMN supplier_barcode VARCHAR(64) NULL,
 ADD COLUMN brand VARCHAR(100) NOT NULL DEFAULT '',
 ADD COLUMN description VARCHAR(500) NOT NULL DEFAULT '',
 ADD UNIQUE KEY uq_products_supplier_barcode (supplier_barcode);
