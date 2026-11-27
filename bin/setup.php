<?php
declare(strict_types=1);
require __DIR__.'/../api/bootstrap.php';

if (PHP_SAPI !== 'cli') exit(1);
$email = strtolower(trim($argv[1] ?? ''));
$siteName = trim($argv[2] ?? 'Kinshasa • Site principal');
if (!filter_var($email,FILTER_VALIDATE_EMAIL) || strlen($siteName)>150 || !$siteName) {
    exit("Usage : php bin/setup.php admin@example.com \"Nom du site\"\n");
}
$password = getenv('RESBEV_ADMIN_PASSWORD');
if (!is_string($password) || strlen($password)<12 || strlen($password)>72) exit("Définissez RESBEV_ADMIN_PASSWORD (12 à 72 caractères).\n");
transaction(function () use ($email,$siteName,$password) {
    if (q("SELECT id FROM users WHERE role='admin' LIMIT 1")->fetch()) fail('Un administrateur existe déjà.');
    q("INSERT INTO users(email,password_hash,role) VALUES(?,?,'admin')",[$email,password_hash($password,PASSWORD_DEFAULT)]);
    $site = insert('INSERT INTO sites(name,allow_negative) VALUES(?,1)',[$siteName]);
    q("INSERT INTO warehouses(site_id,name) VALUES(?,'Dépôt principal')",[$site]);
});
echo "Administrateur et site créés.\n";
