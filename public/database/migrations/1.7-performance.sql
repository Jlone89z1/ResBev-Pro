CREATE INDEX invoices_site_issued ON invoices(site_id,issued_at,id);
CREATE INDEX orders_site_recent ON orders(site_id,id);
