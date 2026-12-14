<?php
declare(strict_types=1);
require __DIR__.'/../api/bootstrap.php';

// Génère docs/modele-donnees.md (MCD Mermaid, MLD et dictionnaire) à partir de la base courante.
// Usage : php bin/datadict.php > docs/modele-donnees.md
if (PHP_SAPI !== 'cli') exit(1);

$domains = [
    'Organisation et sécurité' => ['companies','sites','users','user_sites','role_directory','role_permissions','user_preferences','auth_sessions','auth_recovery_codes','login_limits','audit_logs'],
    'Catalogue' => ['units','products','product_packagings','offers','offer_price_history','recipe_items','promotions'],
    'Stock et dépôts' => ['warehouses','stock_levels','batches','stock_movements','movement_batches','inventories','stock_campaigns','stock_campaign_lines','depot_transfers','depot_transfer_lines','depot_transfer_batches','asset_items','asset_levels','asset_movements'],
    'Achats' => ['suppliers','product_suppliers','purchase_orders','purchase_lines','purchase_receipts','supplier_settlements'],
    'Ventes, salle et caisse' => ['customers','dining_tables','reservations','orders','order_lines','waitstaff','exchange_rates','cash_sessions','cash_balances','cash_counts','cash_method_totals','report_sequences','payments','credit_notes','credit_receipts','invoice_sequences','invoices'],
    'Comptabilité' => ['gl_accounts','gl_periods','gl_entries','gl_lines','fiscal_closures','expenses'],
    'Personnel et bureau' => ['employees','shifts','operations','requests'],
    'Maintenance' => ['maintenance_gate','maintenance_backups'],
];
$schema = db()->query('SELECT DATABASE()')->fetchColumn();
$tables = array_column(rows('SELECT table_name AS name,table_comment AS comment FROM information_schema.tables WHERE table_schema=? ORDER BY table_name',[$schema]),null,'name');
$columns = [];
foreach (rows('SELECT table_name AS t,column_name AS c,column_type AS type,is_nullable AS nullable,column_default AS def,column_key AS k,extra
    FROM information_schema.columns WHERE table_schema=? ORDER BY table_name,ordinal_position',[$schema]) as $row) $columns[$row['t']][] = $row;
$foreign = [];
foreach (rows('SELECT table_name AS t,column_name AS c,referenced_table_name AS rt,referenced_column_name AS rc
    FROM information_schema.key_column_usage WHERE table_schema=? AND referenced_table_name IS NOT NULL ORDER BY table_name,column_name',[$schema]) as $row) {
    $foreign[$row['t']][$row['c']] = $row['rt'].'.'.$row['rc'];
}
$listed = array_merge(...array_values($domains));
$others = array_values(array_diff(array_keys($tables),$listed));
if ($others) $domains['Autres'] = $others;

$out = [];
$out[] = '# Modèle de données ResBev Pro ERP V3.0';
$out[] = '';
$out[] = '> Document généré par `php bin/datadict.php` depuis la base `'.$schema.'` le '.date('d/m/Y').'. Ne pas modifier à la main : régénérer après chaque migration.';
$out[] = '';
$out[] = count($tables).' tables, MySQL/MariaDB InnoDB, utf8mb4. Montants en `DECIMAL`, jamais en flottant. Les données métier sont rattachées à un établissement (`site_id`), chaque établissement appartient à une entreprise (`companies`). Le catalogue d’articles (`products`) est partagé par les établissements d’une même entreprise ; tarifs (`offers`), stock, ventes et comptabilité restent propres à chaque établissement.';
$out[] = '';
$out[] = '## 1. MCD simplifié (socle et flux principaux)';
$out[] = '';
$out[] = '```mermaid';
$out[] = 'erDiagram';
foreach ([
    ['companies','||--o{','sites','possède'],['companies','||--o{','users','emploie'],['companies','||--o{','role_directory','définit'],
    ['companies','||--o{','products','catalogue'],['role_directory','||--o{','role_permissions','accorde'],
    ['users','||--o{','user_sites','accède'],['sites','||--o{','user_sites','autorise'],['sites','||--o{','warehouses','comprend'],
    ['sites','||--o{','offers','tarife'],['products','||--o{','offers','se vend en'],['warehouses','||--o{','stock_levels','stocke'],
    ['products','||--o{','stock_movements','mouvemente'],['warehouses','||--o{','batches','lots'],['sites','||--o{','orders','vend'],
    ['orders','||--|{','order_lines','contient'],['offers','||--o{','order_lines','vendu'],['cash_sessions','||--o{','payments','encaisse'],
    ['orders','||--o{','payments','réglée par'],['orders','||--o|','invoices','facturée'],['suppliers','||--o{','purchase_orders','reçoit'],
    ['purchase_orders','||--|{','purchase_lines','détaille'],['depot_transfers','||--o{','depot_transfer_batches','transporte'],['users','||--o{','stock_movements','auteur'],['products','||--o{','product_packagings','se conditionne'],['offers','||--o{','offer_price_history','historise'],['suppliers','||--o{','product_suppliers','référence'],['products','||--o{','product_suppliers','fourni par'],['sites','||--o{','audit_logs','trace'],['users','||--o{','audit_logs','auteur'],
    ['sites','||--o{','gl_entries','comptabilise'],['gl_entries','||--|{','gl_lines','équilibre'],
] as [$a,$card,$b,$label]) $out[] = "  $a $card $b : \"$label\"";
$out[] = '```';
$out[] = '';
$out[] = '## 2. MLD par domaine';
$out[] = '';
foreach ($domains as $domain => $names) {
    $out[] = "### $domain";
    $out[] = '';
    foreach ($names as $name) {
        if (!isset($columns[$name])) continue;
        $keys = array_column(array_filter($columns[$name],fn($c)=>$c['k']==='PRI'),'c');
        $refs = $foreign[$name] ?? [];
        $line = "- **$name** (".implode(', ',array_map(fn($c)=>in_array($c['c'],$keys,true) ? '<u>'.$c['c'].'</u>' : (isset($refs[$c['c']]) ? '#'.$c['c'] : $c['c']),$columns[$name])).')';
        $out[] = $line;
    }
    $out[] = '';
}
$out[] = 'Légende : <u>clé primaire</u>, #clé étrangère.';
$out[] = '';
$out[] = '## 3. Dictionnaire des données';
$out[] = '';
foreach ($domains as $domain => $names) {
    $out[] = "### $domain";
    $out[] = '';
    foreach ($names as $name) {
        if (!isset($columns[$name])) continue;
        $out[] = "#### `$name`".($tables[$name]['comment'] ? ' : '.$tables[$name]['comment'] : '');
        $out[] = '';
        $out[] = '| Colonne | Type | Null | Défaut | Clé | Référence |';
        $out[] = '|---|---|---|---|---|---|';
        foreach ($columns[$name] as $c) {
            $key = ['PRI'=>'PK','UNI'=>'Unique','MUL'=>'Index'][$c['k']] ?? '';
            if (str_contains((string)$c['extra'],'auto_increment')) $key = trim($key.' auto');
            $raw = trim((string)$c['def'],"'");
            $default = $c['def'] === null ? '' : ($raw === '' ? 'vide' : '`'.str_replace('|','\|',$raw).'`');
            $out[] = '| `'.$c['c'].'` | `'.str_replace('|','\|',$c['type']).'` | '.($c['nullable']==='YES'?'oui':'non').' | '.$default.' | '.$key.' | '.($foreign[$name][$c['c']] ?? '').' |';
        }
        $out[] = '';
    }
}
echo implode("\n",$out)."\n";
