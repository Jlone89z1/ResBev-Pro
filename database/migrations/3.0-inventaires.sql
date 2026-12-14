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
