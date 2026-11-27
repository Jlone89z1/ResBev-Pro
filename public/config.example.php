<?php
return [
    'dsn' => 'mysql:host=127.0.0.1;port=3306;dbname=resbev_pro;charset=utf8mb4',
    'user' => 'resbev_app',
    'password' => 'à_configurer',
    'require_https' => true,
    // Laissez null pour lire RESBEV_MFA_KEY depuis le service PHP.
    'mfa_key' => null,
    'superadmin_user_ids' => [],
    'maintenance_backup_key' => null,
];
