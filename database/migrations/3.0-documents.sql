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
