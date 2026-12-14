<?php
declare(strict_types=1);

function settingsView(): array
{
    need('settings');
    return [
        'profile'=>scopedSite(),
        'warehouses'=>rows('SELECT id,name,kind FROM warehouses WHERE site_id=? ORDER BY name',[site()]),
        'rate'=>cdfRate(),
        'lock_choices'=>[0,2,5,10,15,30],
        'sales_currency'=>'CDF',
        'ledger_currency'=>'USD',
    ];
}

function settingsSave(array $data): array
{
    need('settings');
    $site = one('SELECT settings_revision,pos_lock_minutes,inventory_second_approval,day_cutoff_hour FROM sites WHERE id=? FOR UPDATE',[site()]);
    $current = $site;
    if ((string)$site['settings_revision'] !== (string)($data['settings_revision'] ?? '')) {
        fail('Les paramètres ont changé. Rouvrez cette page pour charger la dernière version.',409);
    }
    $service = empty($data['default_service_id']) ? null : scoped('warehouses',id($data,'default_service_id'));
    $bar = empty($data['default_bar_id']) ? null : scoped('warehouses',id($data,'default_bar_id'));
    if (($service && $service['kind']==='bar') || ($bar && $bar['kind']!=='bar')) fail('Vérifiez le type des emplacements sélectionnés.');
    q('UPDATE sites SET name=?,receipt_name=?,receipt_address=?,receipt_phone=?,receipt_footer=?,paper_width=?,
        auto_print=?,public_menu=?,allow_negative=?,default_service_id=?,default_bar_id=?,pos_lock_minutes=?,inventory_second_approval=?,day_cutoff_hour=?,settings_revision=settings_revision+1 WHERE id=?',[
        field($data,'name'),field($data,'receipt_name',150,true),field($data,'receipt_address',190,true),
        field($data,'receipt_phone',60,true),field($data,'receipt_footer',190,true),choice($data,'paper_width',['58','80']),
        (int)choice($data,'auto_print',['0','1']),(int)choice($data,'public_menu',['0','1']),
        (int)choice($data,'allow_negative',['0','1']),$service['id'] ?? null,$bar['id'] ?? null,
        posLockMinutes($data,(int)$current['pos_lock_minutes']),
        secondApproval($data,(int)$current['inventory_second_approval']),dayCutoff($data,(int)$current['day_cutoff_hour']),site(),
    ]);
    audit('settings.save',(string)site(),['revision'=>(int)$site['settings_revision']+1]);
    return ['saved'=>true];
}

function receiptProfile(array $site): array
{
    return [
        'name'=>$site['receipt_name'] ?: $site['name'],
        'address'=>$site['receipt_address'],
        'phone'=>$site['receipt_phone'],
        'footer'=>$site['receipt_footer'],
        'width'=>$site['paper_width'],
    ];
}

/** Contrôle à quatre yeux des inventaires : absent = inchangé ; accepte 0/1 en texte, nombre ou booléen. */
function secondApproval(array $data, int $current): int
{
    $value = $data['inventory_second_approval'] ?? $current;
    if (is_bool($value)) return (int)$value;
    if (!in_array((string)$value,['0','1'],true)) fail('Champ invalide (inventory_second_approval).');
    return (int)$value;
}

/** Heure de bascule de la journée commerciale (0 à 12 h) ; absente = inchangée. */
function dayCutoff(array $data, int $current): int
{
    $value = $data['day_cutoff_hour'] ?? $current;
    if (!preg_match('/^\d{1,2}$/D',(string)$value) || (int)$value > 12) fail('Heure de bascule invalide (0 à 12).');
    return (int)$value;
}

function posLockMinutes(array $data, int $current): int
{
    $value = $data['pos_lock_minutes'] ?? $current;
    if (!is_int($value) && !(is_string($value) && preg_match('/^\d{1,2}$/D',$value))) fail('Champ invalide (pos_lock_minutes).');
    if (!in_array((int)$value,[0,2,5,10,15,30],true)) fail('Délai de verrouillage invalide.');
    return (int)$value;
}
