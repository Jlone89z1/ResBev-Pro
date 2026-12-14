<?php
declare(strict_types=1);
require __DIR__.'/../api/bootstrap.php';

// Crée une entreprise isolée avec son premier administrateur et son premier établissement.
// Les rôles intégrés et leurs permissions sont copiés depuis l'entreprise modèle (id 1).
if (PHP_SAPI !== 'cli') exit(1);
$name = trim($argv[1] ?? '');
$email = strtolower(trim($argv[2] ?? ''));
$siteName = trim($argv[3] ?? 'Site principal');
if ($name === '' || strlen($name)>150 || !filter_var($email,FILTER_VALIDATE_EMAIL) || $siteName === '' || strlen($siteName)>150) {
    exit("Usage : php bin/company.php \"Nom de l'entreprise\" admin@example.com \"Nom du site\"\n");
}
$password = getenv('RESBEV_ADMIN_PASSWORD');
if (!is_string($password) || strlen($password)<12 || strlen($password)>72) exit("Définissez RESBEV_ADMIN_PASSWORD (12 à 72 caractères).\n");
$company = transaction(function () use ($name,$email,$siteName,$password) {
    if (q('SELECT id FROM users WHERE email=?',[$email])->fetch()) fail('Cette adresse e-mail est déjà utilisée.');
    $company = insert('INSERT INTO companies(name) VALUES(?)',[$name]);
    q('INSERT INTO role_directory(company_id,code,label,builtin) SELECT ?,code,label,builtin FROM role_directory WHERE company_id=1 AND builtin=1',[$company]);
    q('INSERT INTO role_permissions(company_id,role,permission) SELECT ?,p.role,p.permission FROM role_permissions p
        JOIN role_directory r ON r.company_id=1 AND r.code=p.role AND r.builtin=1 WHERE p.company_id=1',[$company]);
    q('INSERT INTO units(company_id,code,label,kind) SELECT ?,code,label,kind FROM units WHERE company_id=1',[$company]);
    q("INSERT INTO users(company_id,email,password_hash,role) VALUES(?,?,?,'admin')",[$company,$email,password_hash($password,PASSWORD_DEFAULT)]);
    $site = insert('INSERT INTO sites(company_id,name) VALUES(?,?)',[$company,$siteName]);
    q("INSERT INTO warehouses(site_id,name) VALUES(?,'Dépôt principal')",[$site]);
    return ['company'=>$company,'site'=>$site];
});
echo "Entreprise {$company['company']} créée, établissement {$company['site']}.\n";
