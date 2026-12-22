-- Double authentification exigée par utilisateur (après 3.0-documents.sql).
ALTER TABLE users ADD COLUMN mfa_required BOOLEAN NOT NULL DEFAULT FALSE;
