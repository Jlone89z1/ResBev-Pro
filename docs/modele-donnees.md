# Modèle de données ResBev Pro ERP V3.0

> Document généré par `php bin/datadict.php` depuis la base `resbev_pro` le 22/12/2026. Ne pas modifier à la main : régénérer après chaque migration.

67 tables, MySQL/MariaDB InnoDB, utf8mb4. Montants en `DECIMAL`, jamais en flottant. Les données métier sont rattachées à un établissement (`site_id`), chaque établissement appartient à une entreprise (`companies`). Le catalogue d’articles (`products`) est partagé par les établissements d’une même entreprise ; tarifs (`offers`), stock, ventes et comptabilité restent propres à chaque établissement.

## 1. MCD simplifié (socle et flux principaux)

```mermaid
erDiagram
  companies ||--o{ sites : "possède"
  companies ||--o{ users : "emploie"
  companies ||--o{ role_directory : "définit"
  companies ||--o{ products : "catalogue"
  role_directory ||--o{ role_permissions : "accorde"
  users ||--o{ user_sites : "accède"
  sites ||--o{ user_sites : "autorise"
  sites ||--o{ warehouses : "comprend"
  sites ||--o{ offers : "tarife"
  products ||--o{ offers : "se vend en"
  warehouses ||--o{ stock_levels : "stocke"
  products ||--o{ stock_movements : "mouvemente"
  warehouses ||--o{ batches : "lots"
  sites ||--o{ orders : "vend"
  orders ||--|{ order_lines : "contient"
  offers ||--o{ order_lines : "vendu"
  cash_sessions ||--o{ payments : "encaisse"
  orders ||--o{ payments : "réglée par"
  orders ||--o| invoices : "facturée"
  suppliers ||--o{ purchase_orders : "reçoit"
  purchase_orders ||--|{ purchase_lines : "détaille"
  depot_transfers ||--o{ depot_transfer_batches : "transporte"
  users ||--o{ stock_movements : "auteur"
  products ||--o{ product_packagings : "se conditionne"
  offers ||--o{ offer_price_history : "historise"
  suppliers ||--o{ product_suppliers : "référence"
  products ||--o{ product_suppliers : "fourni par"
  sites ||--o{ audit_logs : "trace"
  users ||--o{ audit_logs : "auteur"
  sites ||--o{ gl_entries : "comptabilise"
  gl_entries ||--|{ gl_lines : "équilibre"
```

## 2. MLD par domaine

### Organisation et sécurité

- **companies** (<u>id</u>, name, legal_name, rccm, id_nat, nif, address, phone, email, mfa_required_admin, active, settings_revision, created_at)
- **sites** (<u>id</u>, #company_id, name, allow_negative, receipt_name, receipt_address, receipt_phone, receipt_footer, paper_width, auto_print, public_menu, #default_service_id, #default_bar_id, settings_revision, pos_lock_minutes, inventory_second_approval, day_cutoff_hour)
- **users** (<u>id</u>, #company_id, email, password_hash, role, auth_version, active, display_name, totp_secret, totp_step, pin_hash, pin_failures, mfa_required)
- **user_sites** (<u>user_id</u>, <u>site_id</u>, role)
- **role_directory** (<u>company_id</u>, <u>code</u>, label, builtin)
- **role_permissions** (<u>company_id</u>, <u>role</u>, <u>permission</u>)
- **user_preferences** (<u>user_id</u>, theme, #preferred_site_id)
- **auth_sessions** (<u>id</u>, #user_id, created_at, last_seen, ip, revoked_at)
- **auth_recovery_codes** (<u>user_id</u>, <u>digest</u>, used_at)
- **login_limits** (<u>identity</u>, attempts, last_attempt)
- **audit_logs** (<u>id</u>, #site_id, #user_id, action, entity, payload, ip, created_at)

### Catalogue

- **units** (<u>company_id</u>, <u>code</u>, label, kind)
- **products** (<u>id</u>, #company_id, sku, name, category, base_unit, station, min_stock, lead_days, active, supplier_barcode, brand, description, volume_ml, abv_pct, tracks_expiry)
- **product_packagings** (<u>id</u>, #product_id, label, factor, barcode, for_purchase, active)
- **offers** (<u>id</u>, #site_id, #product_id, label, factor, price, tax_pct, active, price_cdf)
- **offer_price_history** (<u>id</u>, #offer_id, price, price_cdf, tax_pct, active, #changed_by, changed_at)
- **recipe_items** (<u>product_id</u>, <u>ingredient_id</u>, quantity)
- **promotions** (<u>id</u>, #offer_id, price, starts_at, ends_at, price_cdf)

### Stock et dépôts

- **warehouses** (<u>id</u>, #site_id, name, kind, active)
- **stock_levels** (<u>warehouse_id</u>, <u>product_id</u>, qty, unit_cost)
- **batches** (<u>id</u>, #warehouse_id, #product_id, lot, expires_on, qty)
- **stock_movements** (<u>id</u>, #warehouse_id, #product_id, delta, unit_cost, reason, reference, created_at, #actor_id, note)
- **movement_batches** (<u>movement_id</u>, <u>batch_id</u>, quantity)
- **inventories** (<u>id</u>, #warehouse_id, #product_id, counted, expected, movement_id, status, created_at, #created_by, #approved_by)
- **stock_campaigns** (<u>id</u>, #warehouse_id, title, state, #created_by, created_at, posted_at, double_count, #submitted_by, submitted_at, #posted_by, gain_value, loss_value)
- **stock_campaign_lines** (<u>campaign_id</u>, <u>product_id</u>, expected, counted, revision, count1, #count1_by, count2, #count2_by, #counted_by, unit_cost, value)
- **depot_transfers** (<u>id</u>, #site_id, #source_id, #target_id, #actor_id, reference, created_at, status, note, #shipped_by, shipped_at, #received_by, received_at, #cancelled_by, cancelled_at)
- **depot_transfer_lines** (<u>transfer_id</u>, <u>product_id</u>, qty, shipped, received)
- **depot_transfer_batches** (<u>id</u>, #transfer_id, #product_id, lot, expires_on, qty, unit_cost)
- **asset_items** (<u>id</u>, #site_id, code, name, category, min_qty)
- **asset_levels** (<u>item_id</u>, <u>warehouse_id</u>, qty)
- **asset_movements** (<u>id</u>, #site_id, #item_id, #warehouse_id, #target_id, kind, qty, delta, balance, target_balance, reference, #actor_id, created_at)

### Achats

- **suppliers** (<u>id</u>, #site_id, name, contact, lead_days, phone, email, address, nif, rccm, payment_days, currency, active)
- **product_suppliers** (<u>supplier_id</u>, <u>product_id</u>, supplier_ref, #packaging_id, preferred, last_cost, last_cost_at)
- **purchase_orders** (<u>id</u>, #supplier_id, #warehouse_id, status, created_at, expected_on, note, #created_by, #approved_by, approved_at, #closed_by, closed_at, close_reason)
- **purchase_lines** (<u>id</u>, #purchase_id, #product_id, qty, received, cost, #packaging_id, packaging_qty)
- **purchase_receipts** (<u>id</u>, #purchase_id, #movement_id, #received_by, lot, expires_on)
- **supplier_settlements** (<u>id</u>, #purchase_id, #entry_id, amount, paid_on, reference)

### Ventes, salle et caisse

- **customers** (<u>id</u>, #site_id, name, phone, credit_limit, balance, points)
- **dining_tables** (<u>id</u>, #site_id, room, name, seats, x, y)
- **reservations** (<u>id</u>, #table_id, guest, starts_at, ends_at, guests, status)
- **orders** (<u>id</u>, #site_id, #warehouse_id, #user_id, #customer_id, #table_id, channel, status, total, created_at, total_cdf, cdf_rate, #bar_warehouse_id, #waiter_id, waiter_name, business_day, refund_reason, #refunded_by, #refund_approved_by, refunded_at)
- **order_lines** (<u>id</u>, #order_id, #offer_id, description, quantity, unit_price, tax_pct, unit_cost, station, note, state, unit_price_cdf)
- **waitstaff** (<u>id</u>, #site_id, name, code, phone, #user_id, active)
- **exchange_rates** (<u>site_id</u>, <u>currency</u>, <u>day</u>, rate)
- **cash_sessions** (<u>id</u>, #site_id, #user_id, opening, expected, counted, opened_at, closed_at, business_day, closing_note, z_number, z_report)
- **cash_balances** (<u>session_id</u>, <u>currency</u>, opening, expected, counted)
- **cash_counts** (<u>session_id</u>, <u>currency</u>, <u>denomination</u>, qty)
- **cash_method_totals** (<u>session_id</u>, <u>method</u>, <u>currency</u>, expected, declared)
- **report_sequences** (<u>site_id</u>, <u>kind</u>, next_number)
- **payments** (<u>id</u>, #order_id, #session_id, method, currency, amount, rate, base_amount, reference, created_at, kind)
- **credit_notes** (<u>id</u>, #order_id, #site_id, number, reason, #actor_id, #approver_id, restocked, issued_at)
- **credit_receipts** (<u>id</u>, #customer_id, #session_id, method, currency, amount, rate, base_amount, reference, created_at)
- **invoice_sequences** (<u>site_id</u>, next_number)
- **invoices** (<u>id</u>, #order_id, #site_id, number, issued_at, receipt_profile, verification_code, bill_to_name, bill_to_nif, bill_to_address, billed_by, billed_at)

### Comptabilité

- **gl_accounts** (<u>site_id</u>, <u>account</u>, label, class, active)
- **gl_periods** (<u>id</u>, #site_id, title, starts_on, ends_on, closed_at)
- **gl_entries** (<u>id</u>, #site_id, #period_id, journal, booked_on, label, source, #reversed_id, #actor_id, created_at)
- **gl_lines** (<u>entry_id</u>, #site_id, <u>account</u>, debit, credit)
- **fiscal_closures** (<u>id</u>, #site_id, starts_on, ends_on, period_count, entry_count, debit, credit, net_result, #closed_by, closed_at)
- **expenses** (<u>id</u>, #site_id, label, category, amount, incurred_on)

### Personnel et bureau

- **employees** (<u>id</u>, #site_id, name, position, contract)
- **shifts** (<u>id</u>, #employee_id, starts_at, ends_at)
- **operations** (<u>id</u>, #site_id, kind, label, detail, status, due_on, created_at)
- **requests** (<u>user_id</u>, <u>site_id</u>, <u>request_key</u>, fingerprint, response)

### Maintenance

- **maintenance_gate** (<u>id</u>)
- **maintenance_backups** (<u>id</u>, #actor_id, kind, payload, created_at)

Légende : <u>clé primaire</u>, #clé étrangère.

## 3. Dictionnaire des données

### Organisation et sécurité

#### `companies`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `int(10) unsigned` | non |  | PK auto |  |
| `name` | `varchar(150)` | non |  |  |  |
| `legal_name` | `varchar(190)` | non | vide |  |  |
| `rccm` | `varchar(60)` | non | vide |  |  |
| `id_nat` | `varchar(60)` | non | vide |  |  |
| `nif` | `varchar(60)` | non | vide |  |  |
| `address` | `varchar(190)` | non | vide |  |  |
| `phone` | `varchar(60)` | non | vide |  |  |
| `email` | `varchar(190)` | non | vide |  |  |
| `mfa_required_admin` | `tinyint(1)` | non | `0` |  |  |
| `active` | `tinyint(1)` | non | `1` |  |  |
| `settings_revision` | `int(10) unsigned` | non | `0` |  |  |
| `created_at` | `datetime` | non | `current_timestamp()` |  |  |

#### `sites`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `int(10) unsigned` | non |  | PK auto |  |
| `company_id` | `int(10) unsigned` | non | `1` | Index | companies.id |
| `name` | `varchar(150)` | non |  |  |  |
| `allow_negative` | `tinyint(1)` | non | `0` |  |  |
| `receipt_name` | `varchar(150)` | non | vide |  |  |
| `receipt_address` | `varchar(190)` | non | vide |  |  |
| `receipt_phone` | `varchar(60)` | non | vide |  |  |
| `receipt_footer` | `varchar(190)` | non | vide |  |  |
| `paper_width` | `enum('58','80')` | non | `80` |  |  |
| `auto_print` | `tinyint(1)` | non | `1` |  |  |
| `public_menu` | `tinyint(1)` | non | `1` |  |  |
| `default_service_id` | `int(10) unsigned` | oui | `NULL` | Index | warehouses.id |
| `default_bar_id` | `int(10) unsigned` | oui | `NULL` | Index | warehouses.id |
| `settings_revision` | `int(10) unsigned` | non | `0` |  |  |
| `pos_lock_minutes` | `tinyint(3) unsigned` | non | `0` |  |  |
| `inventory_second_approval` | `tinyint(1)` | non | `1` |  |  |
| `day_cutoff_hour` | `tinyint(3) unsigned` | non | `6` |  |  |

#### `users`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `int(10) unsigned` | non |  | PK auto |  |
| `company_id` | `int(10) unsigned` | non | `1` | Index | companies.id |
| `email` | `varchar(190)` | non |  | Unique |  |
| `password_hash` | `varchar(255)` | non |  |  |  |
| `role` | `varchar(30)` | non |  |  |  |
| `auth_version` | `int(10) unsigned` | non | `1` |  |  |
| `active` | `tinyint(1)` | non | `1` |  |  |
| `display_name` | `varchar(150)` | non | vide |  |  |
| `totp_secret` | `varchar(255)` | oui | `NULL` |  |  |
| `totp_step` | `bigint(20)` | non | `-1` |  |  |
| `pin_hash` | `varchar(255)` | oui | `NULL` |  |  |
| `pin_failures` | `tinyint(3) unsigned` | non | `0` |  |  |
| `mfa_required` | `tinyint(1)` | non | `0` |  |  |

#### `user_sites`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `user_id` | `int(10) unsigned` | non |  | PK | users.id |
| `site_id` | `int(10) unsigned` | non |  | PK | sites.id |
| `role` | `varchar(30)` | oui | `NULL` |  |  |

#### `role_directory`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `company_id` | `int(10) unsigned` | non | `1` | PK | companies.id |
| `code` | `varchar(30)` | non |  | PK |  |
| `label` | `varchar(100)` | non |  |  |  |
| `builtin` | `tinyint(1)` | non | `0` |  |  |

#### `role_permissions`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `company_id` | `int(10) unsigned` | non | `1` | PK |  |
| `role` | `varchar(30)` | non |  | PK |  |
| `permission` | `varchar(40)` | non |  | PK |  |

#### `user_preferences`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `user_id` | `int(10) unsigned` | non |  | PK | users.id |
| `theme` | `enum('light','dark')` | non |  |  |  |
| `preferred_site_id` | `int(10) unsigned` | oui | `NULL` | Index | sites.id |

#### `auth_sessions`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `char(64)` | non |  | PK |  |
| `user_id` | `int(10) unsigned` | non |  | Index | users.id |
| `created_at` | `datetime` | non | `current_timestamp()` |  |  |
| `last_seen` | `datetime` | non | `current_timestamp()` |  |  |
| `ip` | `varchar(45)` | non |  |  |  |
| `revoked_at` | `datetime` | oui | `NULL` |  |  |

#### `auth_recovery_codes`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `user_id` | `int(10) unsigned` | non |  | PK | users.id |
| `digest` | `char(64)` | non |  | PK |  |
| `used_at` | `datetime` | oui | `NULL` |  |  |

#### `login_limits`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `identity` | `char(64)` | non |  | PK |  |
| `attempts` | `int(11)` | non | `0` |  |  |
| `last_attempt` | `datetime` | non |  |  |  |

#### `audit_logs`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `site_id` | `int(10) unsigned` | non |  | Index | sites.id |
| `user_id` | `int(10) unsigned` | non |  | Index | users.id |
| `action` | `varchar(80)` | non |  |  |  |
| `entity` | `varchar(90)` | non |  |  |  |
| `payload` | `text` | non |  |  |  |
| `ip` | `varchar(45)` | non |  |  |  |
| `created_at` | `datetime` | non | `current_timestamp()` |  |  |

### Catalogue

#### `units`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `company_id` | `int(10) unsigned` | non |  | PK | companies.id |
| `code` | `varchar(30)` | non |  | PK |  |
| `label` | `varchar(60)` | non |  |  |  |
| `kind` | `enum('count','volume','weight')` | non | `count` |  |  |

#### `products`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `int(10) unsigned` | non |  | PK auto |  |
| `company_id` | `int(10) unsigned` | non | `1` | Index | companies.id |
| `sku` | `varchar(80)` | non |  |  |  |
| `name` | `varchar(150)` | non |  |  |  |
| `category` | `varchar(80)` | non |  |  |  |
| `base_unit` | `varchar(30)` | non |  |  |  |
| `station` | `enum('bar','kitchen')` | non |  |  |  |
| `min_stock` | `decimal(16,3)` | non | `0.000` |  |  |
| `lead_days` | `int(11)` | non | `3` |  |  |
| `active` | `tinyint(1)` | non | `1` |  |  |
| `supplier_barcode` | `varchar(64)` | oui | `NULL` |  |  |
| `brand` | `varchar(100)` | non | vide |  |  |
| `description` | `varchar(500)` | non | vide |  |  |
| `volume_ml` | `int(10) unsigned` | oui | `NULL` |  |  |
| `abv_pct` | `decimal(5,2)` | oui | `NULL` |  |  |
| `tracks_expiry` | `tinyint(1)` | non | `0` |  |  |

#### `product_packagings`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `int(10) unsigned` | non |  | PK auto |  |
| `product_id` | `int(10) unsigned` | non |  | Index | products.id |
| `label` | `varchar(60)` | non |  |  |  |
| `factor` | `decimal(16,3)` | non |  |  |  |
| `barcode` | `varchar(64)` | oui | `NULL` | Index |  |
| `for_purchase` | `tinyint(1)` | non | `1` |  |  |
| `active` | `tinyint(1)` | non | `1` |  |  |

#### `offers`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `int(10) unsigned` | non |  | PK auto |  |
| `site_id` | `int(10) unsigned` | non |  | Index | sites.id |
| `product_id` | `int(10) unsigned` | non |  | Index | products.id |
| `label` | `varchar(100)` | non |  |  |  |
| `factor` | `decimal(16,3)` | non |  |  |  |
| `price` | `decimal(14,2)` | non |  |  |  |
| `tax_pct` | `decimal(6,2)` | non | `0.00` |  |  |
| `active` | `tinyint(1)` | non | `1` |  |  |
| `price_cdf` | `decimal(16,2)` | oui | `NULL` |  |  |

#### `offer_price_history`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `offer_id` | `int(10) unsigned` | non |  | Index | offers.id |
| `price` | `decimal(14,2)` | non |  |  |  |
| `price_cdf` | `decimal(16,2)` | oui | `NULL` |  |  |
| `tax_pct` | `decimal(6,2)` | non |  |  |  |
| `active` | `tinyint(1)` | non |  |  |  |
| `changed_by` | `int(10) unsigned` | oui | `NULL` | Index | users.id |
| `changed_at` | `datetime` | non | `current_timestamp()` |  |  |

#### `recipe_items`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `product_id` | `int(10) unsigned` | non |  | PK | products.id |
| `ingredient_id` | `int(10) unsigned` | non |  | PK | products.id |
| `quantity` | `decimal(16,3)` | non |  |  |  |

#### `promotions`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `int(10) unsigned` | non |  | PK auto |  |
| `offer_id` | `int(10) unsigned` | non |  | Index | offers.id |
| `price` | `decimal(14,2)` | non |  |  |  |
| `starts_at` | `datetime` | non |  |  |  |
| `ends_at` | `datetime` | non |  |  |  |
| `price_cdf` | `decimal(16,2)` | oui | `NULL` |  |  |

### Stock et dépôts

#### `warehouses`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `int(10) unsigned` | non |  | PK auto |  |
| `site_id` | `int(10) unsigned` | non |  | Index | sites.id |
| `name` | `varchar(120)` | non |  |  |  |
| `kind` | `enum('depot','bar','kitchen','room','office','other')` | non | `depot` |  |  |
| `active` | `tinyint(1)` | non | `1` |  |  |

#### `stock_levels`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `warehouse_id` | `int(10) unsigned` | non |  | PK | warehouses.id |
| `product_id` | `int(10) unsigned` | non |  | PK | products.id |
| `qty` | `decimal(16,3)` | non | `0.000` |  |  |
| `unit_cost` | `decimal(16,6)` | non | `0.000000` |  |  |

#### `batches`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `warehouse_id` | `int(10) unsigned` | non |  | Index | warehouses.id |
| `product_id` | `int(10) unsigned` | non |  | Index | products.id |
| `lot` | `varchar(80)` | non |  |  |  |
| `expires_on` | `date` | oui | `NULL` |  |  |
| `qty` | `decimal(16,3)` | non |  |  |  |

#### `stock_movements`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `warehouse_id` | `int(10) unsigned` | non |  | Index | warehouses.id |
| `product_id` | `int(10) unsigned` | non |  | Index | products.id |
| `delta` | `decimal(16,3)` | non |  |  |  |
| `unit_cost` | `decimal(16,6)` | non |  |  |  |
| `reason` | `varchar(100)` | non |  |  |  |
| `reference` | `varchar(100)` | non |  |  |  |
| `created_at` | `datetime` | non | `current_timestamp()` |  |  |
| `actor_id` | `int(10) unsigned` | oui | `NULL` | Index | users.id |
| `note` | `varchar(190)` | non | vide |  |  |

#### `movement_batches`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `movement_id` | `bigint(20) unsigned` | non |  | PK | stock_movements.id |
| `batch_id` | `bigint(20) unsigned` | non |  | PK | batches.id |
| `quantity` | `decimal(16,3)` | non |  |  |  |

#### `inventories`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `warehouse_id` | `int(10) unsigned` | non |  | Index | warehouses.id |
| `product_id` | `int(10) unsigned` | non |  | Index | products.id |
| `counted` | `decimal(16,3)` | non |  |  |  |
| `expected` | `decimal(16,3)` | non |  |  |  |
| `movement_id` | `bigint(20) unsigned` | non |  |  |  |
| `status` | `enum('pending','approved','stale')` | non | `pending` |  |  |
| `created_at` | `datetime` | non | `current_timestamp()` |  |  |
| `created_by` | `int(10) unsigned` | oui | `NULL` | Index | users.id |
| `approved_by` | `int(10) unsigned` | oui | `NULL` | Index | users.id |

#### `stock_campaigns`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `warehouse_id` | `int(10) unsigned` | non |  | Index | warehouses.id |
| `title` | `varchar(150)` | non |  |  |  |
| `state` | `enum('counting','submitted','posted','cancelled')` | non | `counting` |  |  |
| `created_by` | `int(10) unsigned` | non |  | Index | users.id |
| `created_at` | `datetime` | non | `current_timestamp()` |  |  |
| `posted_at` | `datetime` | oui | `NULL` |  |  |
| `double_count` | `tinyint(1)` | non | `0` |  |  |
| `submitted_by` | `int(10) unsigned` | oui | `NULL` | Index | users.id |
| `submitted_at` | `datetime` | oui | `NULL` |  |  |
| `posted_by` | `int(10) unsigned` | oui | `NULL` | Index | users.id |
| `gain_value` | `decimal(16,2)` | oui | `NULL` |  |  |
| `loss_value` | `decimal(16,2)` | oui | `NULL` |  |  |

#### `stock_campaign_lines`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `campaign_id` | `bigint(20) unsigned` | non |  | PK | stock_campaigns.id |
| `product_id` | `int(10) unsigned` | non |  | PK | products.id |
| `expected` | `decimal(16,3)` | non |  |  |  |
| `counted` | `decimal(16,3)` | oui | `NULL` |  |  |
| `revision` | `bigint(20) unsigned` | non |  |  |  |
| `count1` | `decimal(16,3)` | oui | `NULL` |  |  |
| `count1_by` | `int(10) unsigned` | oui | `NULL` | Index | users.id |
| `count2` | `decimal(16,3)` | oui | `NULL` |  |  |
| `count2_by` | `int(10) unsigned` | oui | `NULL` | Index | users.id |
| `counted_by` | `int(10) unsigned` | oui | `NULL` | Index | users.id |
| `unit_cost` | `decimal(16,6)` | oui | `NULL` |  |  |
| `value` | `decimal(16,2)` | oui | `NULL` |  |  |

#### `depot_transfers`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `site_id` | `int(10) unsigned` | non |  | Index | sites.id |
| `source_id` | `int(10) unsigned` | non |  | Index | warehouses.id |
| `target_id` | `int(10) unsigned` | non |  | Index | warehouses.id |
| `actor_id` | `int(10) unsigned` | non |  | Index | users.id |
| `reference` | `varchar(70)` | non |  |  |  |
| `created_at` | `datetime` | non | `current_timestamp()` |  |  |
| `status` | `enum('requested','shipped','received','cancelled')` | non | `received` |  |  |
| `note` | `varchar(190)` | non | vide |  |  |
| `shipped_by` | `int(10) unsigned` | oui | `NULL` | Index | users.id |
| `shipped_at` | `datetime` | oui | `NULL` |  |  |
| `received_by` | `int(10) unsigned` | oui | `NULL` | Index | users.id |
| `received_at` | `datetime` | oui | `NULL` |  |  |
| `cancelled_by` | `int(10) unsigned` | oui | `NULL` | Index | users.id |
| `cancelled_at` | `datetime` | oui | `NULL` |  |  |

#### `depot_transfer_lines`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `transfer_id` | `bigint(20) unsigned` | non |  | PK | depot_transfers.id |
| `product_id` | `int(10) unsigned` | non |  | PK | products.id |
| `qty` | `decimal(16,3)` | non |  |  |  |
| `shipped` | `decimal(16,3)` | oui | `NULL` |  |  |
| `received` | `decimal(16,3)` | oui | `NULL` |  |  |

#### `depot_transfer_batches`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `transfer_id` | `bigint(20) unsigned` | non |  | Index | depot_transfers.id |
| `product_id` | `int(10) unsigned` | non |  | Index | products.id |
| `lot` | `varchar(80)` | non |  |  |  |
| `expires_on` | `date` | oui | `NULL` |  |  |
| `qty` | `decimal(16,3)` | non |  |  |  |
| `unit_cost` | `decimal(16,6)` | non |  |  |  |

#### `asset_items`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `int(10) unsigned` | non |  | PK auto |  |
| `site_id` | `int(10) unsigned` | non |  | Index | sites.id |
| `code` | `varchar(80)` | non |  |  |  |
| `name` | `varchar(150)` | non |  |  |  |
| `category` | `enum('empty_bottle','notebook','glass','tray','chair','table','other')` | non |  |  |  |
| `min_qty` | `int(10) unsigned` | non | `0` |  |  |

#### `asset_levels`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `item_id` | `int(10) unsigned` | non |  | PK | asset_items.id |
| `warehouse_id` | `int(10) unsigned` | non |  | PK | warehouses.id |
| `qty` | `int(10) unsigned` | non | `0` |  |  |

#### `asset_movements`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `site_id` | `int(10) unsigned` | non |  | Index | sites.id |
| `item_id` | `int(10) unsigned` | non |  | Index | asset_items.id |
| `warehouse_id` | `int(10) unsigned` | non |  | Index | warehouses.id |
| `target_id` | `int(10) unsigned` | oui | `NULL` | Index | warehouses.id |
| `kind` | `enum('entry','transfer','return','breakage','loss','count','consume')` | non |  |  |  |
| `qty` | `int(10) unsigned` | non |  |  |  |
| `delta` | `int(11)` | non |  |  |  |
| `balance` | `int(10) unsigned` | non |  |  |  |
| `target_balance` | `int(10) unsigned` | oui | `NULL` |  |  |
| `reference` | `varchar(150)` | non |  |  |  |
| `actor_id` | `int(10) unsigned` | non |  | Index | users.id |
| `created_at` | `datetime` | non | `current_timestamp()` |  |  |

### Achats

#### `suppliers`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `int(10) unsigned` | non |  | PK auto |  |
| `site_id` | `int(10) unsigned` | non |  | Index | sites.id |
| `name` | `varchar(150)` | non |  |  |  |
| `contact` | `varchar(190)` | non |  |  |  |
| `lead_days` | `int(11)` | non | `3` |  |  |
| `phone` | `varchar(60)` | non | vide |  |  |
| `email` | `varchar(190)` | non | vide |  |  |
| `address` | `varchar(190)` | non | vide |  |  |
| `nif` | `varchar(60)` | non | vide |  |  |
| `rccm` | `varchar(60)` | non | vide |  |  |
| `payment_days` | `int(10) unsigned` | non | `0` |  |  |
| `currency` | `enum('CDF','USD')` | non | `CDF` |  |  |
| `active` | `tinyint(1)` | non | `1` |  |  |

#### `product_suppliers`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `supplier_id` | `int(10) unsigned` | non |  | PK | suppliers.id |
| `product_id` | `int(10) unsigned` | non |  | PK | products.id |
| `supplier_ref` | `varchar(80)` | non | vide |  |  |
| `packaging_id` | `int(10) unsigned` | oui | `NULL` | Index | product_packagings.id |
| `preferred` | `tinyint(1)` | non | `0` |  |  |
| `last_cost` | `decimal(16,6)` | oui | `NULL` |  |  |
| `last_cost_at` | `datetime` | oui | `NULL` |  |  |

#### `purchase_orders`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `supplier_id` | `int(10) unsigned` | non |  | Index | suppliers.id |
| `warehouse_id` | `int(10) unsigned` | non |  | Index | warehouses.id |
| `status` | `enum('draft','approved','partial','received','closed','cancelled')` | non | `draft` |  |  |
| `created_at` | `datetime` | non | `current_timestamp()` |  |  |
| `expected_on` | `date` | oui | `NULL` |  |  |
| `note` | `varchar(190)` | non | vide |  |  |
| `created_by` | `int(10) unsigned` | oui | `NULL` | Index | users.id |
| `approved_by` | `int(10) unsigned` | oui | `NULL` | Index | users.id |
| `approved_at` | `datetime` | oui | `NULL` |  |  |
| `closed_by` | `int(10) unsigned` | oui | `NULL` | Index | users.id |
| `closed_at` | `datetime` | oui | `NULL` |  |  |
| `close_reason` | `varchar(190)` | non | vide |  |  |

#### `purchase_lines`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `purchase_id` | `bigint(20) unsigned` | non |  | Index | purchase_orders.id |
| `product_id` | `int(10) unsigned` | non |  | Index | products.id |
| `qty` | `decimal(16,3)` | non |  |  |  |
| `received` | `decimal(16,3)` | non | `0.000` |  |  |
| `cost` | `decimal(16,6)` | non |  |  |  |
| `packaging_id` | `int(10) unsigned` | oui | `NULL` | Index | product_packagings.id |
| `packaging_qty` | `decimal(16,3)` | oui | `NULL` |  |  |

#### `purchase_receipts`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `purchase_id` | `bigint(20) unsigned` | non |  | Index | purchase_orders.id |
| `movement_id` | `bigint(20) unsigned` | non |  | Unique | stock_movements.id |
| `received_by` | `int(10) unsigned` | non |  | Index | users.id |
| `lot` | `varchar(100)` | non |  |  |  |
| `expires_on` | `date` | oui | `NULL` |  |  |

#### `supplier_settlements`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `purchase_id` | `bigint(20) unsigned` | non |  | Index | purchase_orders.id |
| `entry_id` | `bigint(20) unsigned` | oui | `NULL` | Unique | gl_entries.id |
| `amount` | `decimal(16,2)` | non |  |  |  |
| `paid_on` | `date` | non |  |  |  |
| `reference` | `varchar(100)` | non |  |  |  |

### Ventes, salle et caisse

#### `customers`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `int(10) unsigned` | non |  | PK auto |  |
| `site_id` | `int(10) unsigned` | non |  | Index | sites.id |
| `name` | `varchar(150)` | non |  |  |  |
| `phone` | `varchar(60)` | non |  |  |  |
| `credit_limit` | `decimal(14,2)` | non | `0.00` |  |  |
| `balance` | `decimal(14,2)` | non | `0.00` |  |  |
| `points` | `int(11)` | non | `0` |  |  |

#### `dining_tables`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `int(10) unsigned` | non |  | PK auto |  |
| `site_id` | `int(10) unsigned` | non |  | Index | sites.id |
| `room` | `varchar(90)` | non |  |  |  |
| `name` | `varchar(90)` | non |  |  |  |
| `seats` | `int(11)` | non |  |  |  |
| `x` | `int(11)` | non | `0` |  |  |
| `y` | `int(11)` | non | `0` |  |  |

#### `reservations`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `table_id` | `int(10) unsigned` | non |  | Index | dining_tables.id |
| `guest` | `varchar(150)` | non |  |  |  |
| `starts_at` | `datetime` | non |  |  |  |
| `ends_at` | `datetime` | non |  |  |  |
| `guests` | `int(11)` | non |  |  |  |
| `status` | `enum('confirmed','seated','cancelled','no_show')` | non | `confirmed` |  |  |

#### `orders`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `site_id` | `int(10) unsigned` | non |  | Index | sites.id |
| `warehouse_id` | `int(10) unsigned` | non |  | Index | warehouses.id |
| `user_id` | `int(10) unsigned` | non |  | Index | users.id |
| `customer_id` | `int(10) unsigned` | oui | `NULL` | Index | customers.id |
| `table_id` | `int(10) unsigned` | oui | `NULL` | Index | dining_tables.id |
| `channel` | `enum('table','takeout','delivery','counter')` | non |  |  |  |
| `status` | `enum('open','paid','cancelled','refunded')` | non | `open` |  |  |
| `total` | `decimal(14,2)` | non |  |  |  |
| `created_at` | `datetime` | non | `current_timestamp()` |  |  |
| `total_cdf` | `decimal(16,2)` | oui | `NULL` |  |  |
| `cdf_rate` | `decimal(16,6)` | oui | `NULL` |  |  |
| `bar_warehouse_id` | `int(10) unsigned` | oui | `NULL` | Index | warehouses.id |
| `waiter_id` | `int(10) unsigned` | oui | `NULL` |  | waitstaff.id |
| `waiter_name` | `varchar(150)` | oui | `NULL` |  |  |
| `business_day` | `date` | oui | `NULL` |  |  |
| `refund_reason` | `varchar(190)` | oui | `NULL` |  |  |
| `refunded_by` | `int(10) unsigned` | oui | `NULL` | Index | users.id |
| `refund_approved_by` | `int(10) unsigned` | oui | `NULL` | Index | users.id |
| `refunded_at` | `datetime` | oui | `NULL` |  |  |

#### `order_lines`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `order_id` | `bigint(20) unsigned` | non |  | Index | orders.id |
| `offer_id` | `int(10) unsigned` | non |  | Index | offers.id |
| `description` | `varchar(230)` | non |  |  |  |
| `quantity` | `int(11)` | non |  |  |  |
| `unit_price` | `decimal(14,2)` | non |  |  |  |
| `tax_pct` | `decimal(6,2)` | non |  |  |  |
| `unit_cost` | `decimal(16,6)` | non |  |  |  |
| `station` | `enum('bar','kitchen')` | non |  | Index |  |
| `note` | `varchar(190)` | non | vide |  |  |
| `state` | `enum('new','preparing','ready','served')` | non | `new` |  |  |
| `unit_price_cdf` | `decimal(16,2)` | oui | `NULL` |  |  |

#### `waitstaff`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `int(10) unsigned` | non |  | PK auto |  |
| `site_id` | `int(10) unsigned` | non |  | Index | sites.id |
| `name` | `varchar(150)` | non |  |  |  |
| `code` | `varchar(32)` | non |  |  |  |
| `phone` | `varchar(60)` | non | vide |  |  |
| `user_id` | `int(10) unsigned` | oui | `NULL` | Index | users.id |
| `active` | `tinyint(1)` | non | `1` |  |  |

#### `exchange_rates`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `site_id` | `int(10) unsigned` | non |  | PK | sites.id |
| `currency` | `char(3)` | non |  | PK |  |
| `day` | `date` | non |  | PK |  |
| `rate` | `decimal(16,6)` | non |  |  |  |

#### `cash_sessions`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `site_id` | `int(10) unsigned` | non |  | Index | sites.id |
| `user_id` | `int(10) unsigned` | non |  | Index | users.id |
| `opening` | `decimal(14,2)` | non |  |  |  |
| `expected` | `decimal(14,2)` | oui | `NULL` |  |  |
| `counted` | `decimal(14,2)` | oui | `NULL` |  |  |
| `opened_at` | `datetime` | non | `current_timestamp()` |  |  |
| `closed_at` | `datetime` | oui | `NULL` |  |  |
| `business_day` | `date` | oui | `NULL` |  |  |
| `closing_note` | `varchar(255)` | non | vide |  |  |
| `z_number` | `bigint(20) unsigned` | oui | `NULL` |  |  |
| `z_report` | `mediumtext` | oui | `NULL` |  |  |

#### `cash_balances`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `session_id` | `bigint(20) unsigned` | non |  | PK | cash_sessions.id |
| `currency` | `char(3)` | non |  | PK |  |
| `opening` | `decimal(14,2)` | non |  |  |  |
| `expected` | `decimal(14,2)` | oui | `NULL` |  |  |
| `counted` | `decimal(14,2)` | oui | `NULL` |  |  |

#### `cash_counts`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `session_id` | `bigint(20) unsigned` | non |  | PK | cash_sessions.id |
| `currency` | `char(3)` | non |  | PK |  |
| `denomination` | `decimal(12,2)` | non |  | PK |  |
| `qty` | `int(10) unsigned` | non |  |  |  |

#### `cash_method_totals`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `session_id` | `bigint(20) unsigned` | non |  | PK | cash_sessions.id |
| `method` | `varchar(20)` | non |  | PK |  |
| `currency` | `char(3)` | non |  | PK |  |
| `expected` | `decimal(14,2)` | non |  |  |  |
| `declared` | `decimal(14,2)` | non |  |  |  |

#### `report_sequences`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `site_id` | `int(10) unsigned` | non |  | PK | sites.id |
| `kind` | `varchar(20)` | non |  | PK |  |
| `next_number` | `bigint(20) unsigned` | non |  |  |  |

#### `payments`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `order_id` | `bigint(20) unsigned` | non |  | Index | orders.id |
| `session_id` | `bigint(20) unsigned` | non |  | Index | cash_sessions.id |
| `method` | `enum('cash','card','mpesa','airtel','orange','transfer','credit','cheque','gift')` | non |  |  |  |
| `currency` | `char(3)` | non |  |  |  |
| `amount` | `decimal(14,2)` | non |  |  |  |
| `rate` | `decimal(16,6)` | non |  |  |  |
| `base_amount` | `decimal(14,2)` | non |  |  |  |
| `reference` | `varchar(100)` | non |  |  |  |
| `created_at` | `datetime` | non | `current_timestamp()` |  |  |
| `kind` | `enum('payment','change','refund')` | non | `payment` |  |  |

#### `credit_notes`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `order_id` | `bigint(20) unsigned` | non |  | Unique | orders.id |
| `site_id` | `int(10) unsigned` | non |  | Index | sites.id |
| `number` | `bigint(20) unsigned` | non |  |  |  |
| `reason` | `varchar(190)` | non |  |  |  |
| `actor_id` | `int(10) unsigned` | non |  | Index | users.id |
| `approver_id` | `int(10) unsigned` | non |  | Index | users.id |
| `restocked` | `tinyint(1)` | non |  |  |  |
| `issued_at` | `datetime` | non | `current_timestamp()` |  |  |

#### `credit_receipts`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `customer_id` | `int(10) unsigned` | non |  | Index | customers.id |
| `session_id` | `bigint(20) unsigned` | non |  | Index | cash_sessions.id |
| `method` | `enum('cash','card','mpesa','airtel','orange','transfer','cheque')` | non |  |  |  |
| `currency` | `char(3)` | non |  |  |  |
| `amount` | `decimal(14,2)` | non |  |  |  |
| `rate` | `decimal(16,6)` | non |  |  |  |
| `base_amount` | `decimal(14,2)` | non |  |  |  |
| `reference` | `varchar(100)` | non |  |  |  |
| `created_at` | `datetime` | non | `current_timestamp()` |  |  |

#### `invoice_sequences`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `site_id` | `int(10) unsigned` | non |  | PK | sites.id |
| `next_number` | `bigint(20) unsigned` | non |  |  |  |

#### `invoices`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `order_id` | `bigint(20) unsigned` | non |  | Unique | orders.id |
| `site_id` | `int(10) unsigned` | non |  | Index | sites.id |
| `number` | `bigint(20) unsigned` | non |  |  |  |
| `issued_at` | `datetime` | non | `current_timestamp()` |  |  |
| `receipt_profile` | `longtext` | oui | `NULL` |  |  |
| `verification_code` | `char(20)` | non |  | Unique |  |
| `bill_to_name` | `varchar(190)` | oui | `NULL` |  |  |
| `bill_to_nif` | `varchar(60)` | oui | `NULL` |  |  |
| `bill_to_address` | `varchar(190)` | oui | `NULL` |  |  |
| `billed_by` | `int(10) unsigned` | oui | `NULL` |  |  |
| `billed_at` | `datetime` | oui | `NULL` |  |  |

### Comptabilité

#### `gl_accounts`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `site_id` | `int(10) unsigned` | non |  | PK | sites.id |
| `account` | `varchar(16)` | non |  | PK |  |
| `label` | `varchar(150)` | non |  |  |  |
| `class` | `enum('asset','liability','equity','income','expense')` | non |  |  |  |
| `active` | `tinyint(1)` | oui | `1` |  |  |

#### `gl_periods`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `site_id` | `int(10) unsigned` | non |  | Index | sites.id |
| `title` | `varchar(100)` | non |  |  |  |
| `starts_on` | `date` | non |  |  |  |
| `ends_on` | `date` | non |  |  |  |
| `closed_at` | `datetime` | oui | `NULL` |  |  |

#### `gl_entries`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `site_id` | `int(10) unsigned` | non |  | Index | sites.id |
| `period_id` | `bigint(20) unsigned` | oui | `NULL` | Index | gl_periods.id |
| `journal` | `enum('VE','CA','BQ','AC','OD','AN')` | non |  |  |  |
| `booked_on` | `date` | non |  |  |  |
| `label` | `varchar(150)` | non |  |  |  |
| `source` | `varchar(80)` | oui | `NULL` |  |  |
| `reversed_id` | `bigint(20) unsigned` | oui | `NULL` | Unique | gl_entries.id |
| `actor_id` | `int(10) unsigned` | non |  | Index | users.id |
| `created_at` | `datetime` | non | `current_timestamp()` |  |  |

#### `gl_lines`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `entry_id` | `bigint(20) unsigned` | non |  | PK | gl_entries.id |
| `site_id` | `int(10) unsigned` | non |  | Index | gl_entries.site_id |
| `account` | `varchar(16)` | non |  | PK | gl_accounts.account |
| `debit` | `decimal(16,2)` | non |  |  |  |
| `credit` | `decimal(16,2)` | non |  |  |  |

#### `fiscal_closures`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `site_id` | `int(10) unsigned` | non |  | Index | sites.id |
| `starts_on` | `date` | non |  |  |  |
| `ends_on` | `date` | non |  |  |  |
| `period_count` | `int(10) unsigned` | non |  |  |  |
| `entry_count` | `bigint(20) unsigned` | non |  |  |  |
| `debit` | `decimal(24,2)` | non |  |  |  |
| `credit` | `decimal(24,2)` | non |  |  |  |
| `net_result` | `decimal(24,2)` | non |  |  |  |
| `closed_by` | `int(10) unsigned` | non |  | Index | users.id |
| `closed_at` | `datetime` | non | `current_timestamp()` |  |  |

#### `expenses`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `site_id` | `int(10) unsigned` | non |  | Index | sites.id |
| `label` | `varchar(150)` | non |  |  |  |
| `category` | `varchar(80)` | non |  |  |  |
| `amount` | `decimal(14,2)` | non |  |  |  |
| `incurred_on` | `date` | non |  |  |  |

### Personnel et bureau

#### `employees`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `int(10) unsigned` | non |  | PK auto |  |
| `site_id` | `int(10) unsigned` | non |  | Index | sites.id |
| `name` | `varchar(150)` | non |  |  |  |
| `position` | `varchar(100)` | non |  |  |  |
| `contract` | `varchar(80)` | non |  |  |  |

#### `shifts`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `employee_id` | `int(10) unsigned` | non |  | Index | employees.id |
| `starts_at` | `datetime` | non |  |  |  |
| `ends_at` | `datetime` | non |  |  |  |

#### `operations`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `site_id` | `int(10) unsigned` | non |  | Index | sites.id |
| `kind` | `enum('delivery','event','equipment','message','returnable','supplier_invoice','supplier_payment','attendance','waste','open_bottle','review')` | non |  |  |  |
| `label` | `varchar(150)` | non |  |  |  |
| `detail` | `varchar(500)` | non |  |  |  |
| `status` | `enum('open','progress','closed')` | non | `open` |  |  |
| `due_on` | `date` | oui | `NULL` |  |  |
| `created_at` | `datetime` | non | `current_timestamp()` |  |  |

#### `requests`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `user_id` | `int(10) unsigned` | non |  | PK | users.id |
| `site_id` | `int(10) unsigned` | non |  | PK | sites.id |
| `request_key` | `char(36)` | non |  | PK |  |
| `fingerprint` | `char(64)` | non |  |  |  |
| `response` | `text` | oui | `NULL` |  |  |

### Maintenance

#### `maintenance_gate`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `tinyint(3) unsigned` | non |  | PK |  |

#### `maintenance_backups`

| Colonne | Type | Null | Défaut | Clé | Référence |
|---|---|---|---|---|---|
| `id` | `bigint(20) unsigned` | non |  | PK auto |  |
| `actor_id` | `int(10) unsigned` | non |  | Index | users.id |
| `kind` | `varchar(20)` | non |  |  |  |
| `payload` | `mediumtext` | non |  |  |  |
| `created_at` | `datetime` | non | `current_timestamp()` |  |  |

