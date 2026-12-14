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
