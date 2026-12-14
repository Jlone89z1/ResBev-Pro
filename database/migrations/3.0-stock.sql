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
