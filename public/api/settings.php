<?php
declare(strict_types=1);

function settingsView(): array
{
    need('settings');
    return [
        'profile'=>scopedSite(),
        'warehouses'=>rows('SELECT id,name,kind FROM warehouses WHERE site_id=? ORDER BY name',[site()]),
        'rate'=>cdfRate(),
        'sales_currency'=>'CDF',
        'ledger_currency'=>'USD',
    ];
}

function settingsSave(array $data): array
{
    need('settings');
    $site = one('SELECT settings_revision FROM sites WHERE id=? FOR UPDATE',[site()]);
    if ((string)$site['settings_revision'] !== (string)($data['settings_revision'] ?? '')) {
        fail('Les paramètres ont changé. Rouvrez cette page pour charger la dernière version.',409);
    }
    $service = empty($data['default_service_id']) ? null : scoped('warehouses',id($data,'default_service_id'));
    $bar = empty($data['default_bar_id']) ? null : scoped('warehouses',id($data,'default_bar_id'));
    if (($service && $service['kind']==='bar') || ($bar && $bar['kind']!=='bar')) fail('Vérifiez le type des emplacements sélectionnés.');
    q('UPDATE sites SET name=?,receipt_name=?,receipt_address=?,receipt_phone=?,receipt_footer=?,paper_width=?,
        auto_print=?,public_menu=?,allow_negative=?,default_service_id=?,default_bar_id=?,settings_revision=settings_revision+1 WHERE id=?',[
        field($data,'name'),field($data,'receipt_name',150,true),field($data,'receipt_address',190,true),
        field($data,'receipt_phone',60,true),field($data,'receipt_footer',190,true),choice($data,'paper_width',['58','80']),
        (int)choice($data,'auto_print',['0','1']),(int)choice($data,'public_menu',['0','1']),
        (int)choice($data,'allow_negative',['0','1']),$service['id'] ?? null,$bar['id'] ?? null,site(),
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
