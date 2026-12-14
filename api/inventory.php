<?php
declare(strict_types=1);

function inventoryRevision(int $warehouse, int $product): int
{
    $row = q('SELECT id FROM stock_movements WHERE warehouse_id=? AND product_id=? ORDER BY id DESC LIMIT 1 FOR UPDATE',[$warehouse,$product])->fetch();
    return (int)($row['id'] ?? 0);
}

/** Contrôle à quatre yeux : l'approbateur d'un ajustement n'a ni compté ni soumis. */
function requireSecondApprover(array $people): void
{
    $enabled = (int)(q('SELECT inventory_second_approval FROM sites WHERE id=?',[site()])->fetchColumn());
    if ($enabled && in_array(actor(),array_map('intval',array_filter($people,static fn($id)=>$id !== null)),true)) {
        fail('Un autre utilisateur doit approuver cet ajustement : vous avez compté ou soumis cet inventaire.',403);
    }
}

/** État d'une ligne de double comptage, sans révéler les quantités à un autre compteur. */
function countStatus(array $line, bool $double): string
{
    if ($line['counted'] !== null) return $double && $line['count2'] !== null && (float)$line['count1'] !== (float)$line['count2'] ? 'arbitrated' : 'counted';
    if (!$double) return 'to_count';
    if ($line['count1'] === null) return 'to_count';
    if ($line['count2'] === null) return 'first_count';
    return 'mismatch';
}

function campaignView(): array
{
    need('stock');
    $campaigns = rows("SELECT c.*,w.name AS warehouse,u.email AS created_email,s.email AS submitted_email,a.email AS posted_email
        FROM stock_campaigns c JOIN warehouses w ON w.id=c.warehouse_id JOIN users u ON u.id=c.created_by
        LEFT JOIN users s ON s.id=c.submitted_by LEFT JOIN users a ON a.id=c.posted_by
        WHERE w.site_id=? ORDER BY c.id DESC LIMIT 100",[site()]);
    $lines = [];
    if (!empty($_GET['id'])) $lines = campaignLines(id($_GET,'id'))['lines'];
    return ['campaigns'=>$campaigns,'lines'=>$lines,'warehouses'=>rows('SELECT id,name FROM warehouses WHERE site_id=? AND active=1 ORDER BY name',[site()]),
        'products'=>rows('SELECT id,name,sku FROM products WHERE active=1 AND company_id=? ORDER BY name',[company()]),
        'second_approval'=>(bool)q('SELECT inventory_second_approval FROM sites WHERE id=?',[site()])->fetchColumn()];
}

/**
 * Lignes d'une campagne. Pendant le comptage, le stock théorique et les comptages des autres sont masqués (comptage à l'aveugle).
 * Après soumission, chaque écart est valorisé au coût moyen (figé à la validation).
 */
function campaignLines(int $id): array
{
    $campaign = one('SELECT c.*,w.name AS warehouse FROM stock_campaigns c JOIN warehouses w ON w.id=c.warehouse_id WHERE c.id=? AND w.site_id=?',[$id,site()]);
    $rows = rows('SELECT l.*,p.name,p.sku,p.base_unit,COALESCE(l.unit_cost,s.unit_cost,0) AS cost
        FROM stock_campaign_lines l JOIN products p ON p.id=l.product_id
        LEFT JOIN stock_levels s ON s.warehouse_id=? AND s.product_id=l.product_id
        WHERE l.campaign_id=? ORDER BY p.name',[$campaign['warehouse_id'],$id]);
    $blind = $campaign['state'] === 'counting';
    $double = (bool)$campaign['double_count'];
    $me = actor();
    $lines = [];
    foreach ($rows as $r) {
        $line = ['product_id'=>(int)$r['product_id'],'name'=>$r['name'],'sku'=>$r['sku'],'base_unit'=>$r['base_unit'],
            'count_status'=>countStatus($r,$double)];
        if ($blind) {
            $line['expected'] = null;
            $line['counted'] = $double ? null : $r['counted'];
            $line['my_count'] = $double ? ((int)$r['count1_by'] === $me ? $r['count1'] : ((int)$r['count2_by'] === $me ? $r['count2'] : null)) : $r['counted'];
            $line['difference'] = null;
            $line['value'] = null;
        } else {
            $difference = $r['counted'] === null ? null : round((float)$r['counted'] - (float)$r['expected'],3);
            $line += ['expected'=>$r['expected'],'counted'=>$r['counted'],'count1'=>$r['count1'],'count2'=>$r['count2'],
                'difference'=>$difference,'unit_cost'=>round((float)$r['cost'],6),
                'value'=>$r['value'] !== null ? $r['value'] : ($difference === null ? null : round($difference*(float)$r['cost'],2))];
        }
        $lines[] = $line;
    }
    $gain = $loss = 0.0;
    if (!$blind) foreach ($lines as $l) { $v = (float)($l['value'] ?? 0); if ($v > 0) $gain += $v; else $loss += $v; }
    return ['campaign'=>$campaign,'lines'=>$lines,'gain'=>round($gain,2),'loss'=>round($loss,2),'net'=>round($gain+$loss,2)];
}

/** Rapport imprimable (PDF par le navigateur) d'une campagne soumise ou validée. */
function campaignReport(): array
{
    need('stock');
    $report = campaignLines(id($_GET,'id'));
    if ($report['campaign']['state'] === 'counting') fail('Le rapport est disponible après la soumission des comptages.',409);
    $people = rows('SELECT id,email FROM users WHERE id IN (?,?,?)',[$report['campaign']['created_by'],$report['campaign']['submitted_by'] ?? 0,$report['campaign']['posted_by'] ?? 0]);
    $emails = array_column($people,'email','id');
    $c = $report['campaign'];
    $report['people'] = ['created'=>$emails[$c['created_by']] ?? '','submitted'=>$emails[$c['submitted_by'] ?? 0] ?? '','posted'=>$emails[$c['posted_by'] ?? 0] ?? ''];
    $report['establishment'] = one('SELECT name FROM sites WHERE id=?',[site()])['name'];
    return $report;
}

function campaignAction(array $d): array
{
    need('stock');
    $action = choice($d,'action',['create','count','submit','reopen','post','cancel']);
    if ($action === 'create') {
        $warehouse = (int)activeWarehouse(id($d,'warehouse_id'),true)['id'];
        $open = q("SELECT id FROM stock_campaigns WHERE warehouse_id=? AND state IN ('counting','submitted') LIMIT 1 FOR UPDATE",[$warehouse])->fetch();
        if ($open) fail('Une campagne est déjà ouverte pour ce dépôt.',409);
        $product = empty($d['product_id']) ? null : id($d,'product_id');
        $products = $product ? [product($product,'active=1')] :
            rows('SELECT p.id FROM products p LEFT JOIN stock_levels l ON l.product_id=p.id AND l.warehouse_id=? WHERE l.product_id IS NOT NULL AND p.company_id=? AND (p.active=1 OR l.qty<>0) ORDER BY p.id',[$warehouse,company()]);
        if (!$products) fail('Aucun article suivi dans ce dépôt. Sélectionnez un article pour un inventaire ciblé.');
        $double = (int)choice($d + ['double_count'=>'0'],'double_count',['0','1']);
        $key = insert('INSERT INTO stock_campaigns(warehouse_id,title,created_by,double_count) VALUES(?,?,?,?)',[$warehouse,field($d,'title'),actor(),$double]);
        foreach ($products as $row) {
            $pid = (int)$row['id'];
            $level = stockLock($warehouse,$pid);
            q('INSERT INTO stock_campaign_lines(campaign_id,product_id,expected,revision) VALUES(?,?,?,?)',[
                $key,$pid,$level['qty'],inventoryRevision($warehouse,$pid),
            ]);
        }
    } else {
        $key = id($d,'id');
        $campaign = one('SELECT c.* FROM stock_campaigns c JOIN warehouses w ON w.id=c.warehouse_id WHERE c.id=? AND w.site_id=? FOR UPDATE',[$key,site()]);
        $warehouse = (int)$campaign['warehouse_id'];
        $state = $campaign['state'];
        $double = (bool)$campaign['double_count'];
        if (in_array($state,['posted','cancelled'],true)) fail('Campagne terminée.',409);
        if (in_array($action,['post','cancel','reopen'],true)) need('stock.validate');
        if ($action === 'count') {
            if ($state !== 'counting') fail('La campagne est en validation.',409);
            $product = id($d,'product_id');
            $line = one('SELECT * FROM stock_campaign_lines WHERE campaign_id=? AND product_id=? FOR UPDATE',[$key,$product]);
            $value = round(number($d,'counted',0,100000000),3);
            $me = actor();
            if (!$double) {
                q('UPDATE stock_campaign_lines SET counted=?,counted_by=? WHERE campaign_id=? AND product_id=?',[$value,$me,$key,$product]);
            } elseif ($line['count1'] === null || ((int)$line['count1_by'] === $me && $line['count2'] === null)) {
                q('UPDATE stock_campaign_lines SET count1=?,count1_by=? WHERE campaign_id=? AND product_id=?',[$value,$me,$key,$product]);
            } elseif ($line['count2'] === null || ((int)$line['count2_by'] === $me && $line['counted'] === null && (float)$line['count1'] !== (float)$line['count2'])) {
                if ((int)$line['count1_by'] === $me) fail('Le second comptage doit être fait par une autre personne.',403);
                $match = (float)$line['count1'] === $value;
                q('UPDATE stock_campaign_lines SET count2=?,count2_by=?,counted=?,counted_by=? WHERE campaign_id=? AND product_id=?',
                    [$value,$me,$match ? $value : null,$match ? $me : null,$key,$product]);
            } elseif ($line['counted'] === null) {
                // Les deux comptages divergent : un responsable recompte et arbitre.
                need('stock.validate');
                q('UPDATE stock_campaign_lines SET counted=?,counted_by=? WHERE campaign_id=? AND product_id=?',[$value,$me,$key,$product]);
            } else {
                fail('Cette ligne est déjà comptée deux fois et concordante.',409);
            }
        }
        if ($action === 'submit') {
            if ($state !== 'counting' || q('SELECT product_id FROM stock_campaign_lines WHERE campaign_id=? AND counted IS NULL LIMIT 1',[$key])->fetch()) {
                fail($double ? 'Chaque ligne doit avoir deux comptages concordants, ou un arbitrage, avant la soumission.' : 'Complétez tous les comptages avant de soumettre.',409);
            }
            q("UPDATE stock_campaigns SET state='submitted',submitted_by=?,submitted_at=NOW() WHERE id=?",[actor(),$key]);
        }
        if (in_array($action,['reopen','post'],true)) {
            if ($state !== 'submitted') fail('Soumettez la campagne à validation.',409);
            $lines = rows('SELECT * FROM stock_campaign_lines WHERE campaign_id=? ORDER BY product_id FOR UPDATE',[$key]);
            if ($action === 'post') {
                $people = [$campaign['submitted_by']];
                foreach ($lines as $line) array_push($people,$line['counted_by'],$line['count1_by'],$line['count2_by']);
                if (array_filter($lines,static fn($l)=>round((float)$l['counted']-(float)$l['expected'],3) != 0)) requireSecondApprover($people);
            }
            $gain = $loss = 0.0;
            foreach ($lines as $line) {
                $product = (int)$line['product_id'];
                $level = stockLock($warehouse,$product);
                $revision = inventoryRevision($warehouse,$product);
                if ($revision !== (int)$line['revision']) {
                    if ($action === 'post') fail('Le stock a bougé depuis l’ouverture. Rouvrez et recomptez les lignes concernées.',409);
                    q('UPDATE stock_campaign_lines SET expected=?,revision=?,counted=NULL,counted_by=NULL,count1=NULL,count1_by=NULL,count2=NULL,count2_by=NULL WHERE campaign_id=? AND product_id=?',
                        [$level['qty'],$revision,$key,$product]);
                }
                if ($action === 'post') {
                    $delta = round((float)$line['counted']-(float)$line['expected'],3);
                    $cost = (float)$level['unit_cost'];
                    if ($delta != 0) {
                        movementNote('Campagne '.$key.' · '.$campaign['title']);
                        $move = stockChange($warehouse,$product,$delta,'inventory','CAMP-'.$key);
                        $cost = (float)$move['cost'];
                        ledgerStockAdjustment($move['id'],cents($delta*$cost),$delta>0?'758':'658','Écart campagne '.$key);
                    }
                    $value = round($delta*$cost,2);
                    if ($value > 0) $gain += $value; else $loss += $value;
                    q('UPDATE stock_campaign_lines SET unit_cost=?,value=? WHERE campaign_id=? AND product_id=?',[$cost,$value,$key,$product]);
                }
            }
            if ($action === 'post') {
                q("UPDATE stock_campaigns SET state='posted',posted_at=NOW(),posted_by=?,gain_value=?,loss_value=? WHERE id=?",[actor(),round($gain,2),round($loss,2),$key]);
            } else {
                q("UPDATE stock_campaigns SET state='counting',posted_at=NULL,submitted_by=NULL,submitted_at=NULL WHERE id=?",[$key]);
            }
        }
        if ($action === 'cancel') q("UPDATE stock_campaigns SET state='cancelled' WHERE id=?",[$key]);
    }
    audit('campaign.'.$action,(string)$key,$action === 'count' ? ['product_id'=>$d['product_id'],'counted'=>$d['counted']] : []);
    return ['id'=>$key];
}
