<?php
declare(strict_types=1);

final class ApiError extends RuntimeException
{
    public function __construct(public readonly int $status, string $message)
    {
        parent::__construct($message);
    }
}

function fail(string $message, int $status = 422): never { throw new ApiError($status, $message); }

function config(): array
{
    static $config;
    return $config ??= require __DIR__ . '/../config.php';
}

function db(): PDO
{
    static $pdo;
    return $pdo ??= new PDO(config()['dsn'], config()['user'], config()['password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::MYSQL_ATTR_INIT_COMMAND => "SET time_zone = '+01:00'",
    ]);
}

function q(string $sql, array $params = []): PDOStatement
{
    $stmt = db()->prepare($sql);
    $stmt->execute($params);
    return $stmt;
}

function one(string $sql, array $params = []): array
{
    $row = q($sql, $params)->fetch();
    if (!$row) fail('Enregistrement introuvable.', 404);
    return $row;
}

function rows(string $sql, array $params = []): array { return q($sql, $params)->fetchAll(); }

function insert(string $sql, array $params): int
{
    q($sql, $params);
    return (int) db()->lastInsertId();
}

function field(array $data, string $key, int $max = 150, bool $optional = false): string
{
    $raw = $data[$key] ?? '';
    $value = is_string($raw) ? trim($raw) : '';
    if ((!$optional && $value === '') || strlen($value) > $max) fail("Champ invalide ($key).");
    return $value;
}

function number(array $data, string $key, float $min = 0, float $max = 100000000): float
{
    $value = $data[$key] ?? null;
    if (!is_numeric($value) || !is_finite((float) $value) || $value < $min || $value > $max) {
        fail("Valeur numérique invalide ($key).");
    }
    return (float) $value;
}

function id(array $data, string $key): int
{
    $value = filter_var($data[$key] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    if ($value === false) fail("Identifiant invalide ($key).");
    return $value;
}

function choice(array $data, string $key, array $choices): string
{
    $value = field($data, $key, 50);
    if (!in_array($value, $choices, true)) fail("Choix invalide ($key).");
    return $value;
}

function dateField(array $data, string $key, bool $optional = false, bool $time = false): ?string
{
    $value = field($data, $key, 25, $optional);
    if ($value === '') return null;
    $format = $time ? 'Y-m-d H:i' : 'Y-m-d';
    $value = str_replace('T', ' ', $value);
    $date = DateTimeImmutable::createFromFormat('!' . $format, $value);
    if (!$date || $date->format($format) !== $value) fail("Date invalide ($key).");
    return $date->format($time ? 'Y-m-d H:i:s' : 'Y-m-d');
}

function directoryPageSize(int $default): int
{
    $size = isset($_GET['page_size']) ? id($_GET,'page_size') : $default;
    if (!in_array($size,[10,25,50,100],true)) fail('Taille de page invalide.');
    return $size;
}

function items(array $data, string $key, int $max = 100): array
{
    $list = $data[$key] ?? null;
    if (!is_array($list) || !array_is_list($list) || !$list || count($list) > $max) fail("Liste invalide ($key).");
    foreach ($list as $item) if (!is_array($item)) fail("Ligne invalide ($key).");
    return $list;
}

function context(): array { return $GLOBALS['context']; }
function site(): int { return context()['site']; }
function actor(): int { return context()['user']; }
function company(): int { return context()['company']; }

/** Article du catalogue de l'entreprise courante (le catalogue est partagé par les établissements d'une même entreprise). */
function product(int $id, string $condition = '', bool $lock = false): array
{
    return one('SELECT * FROM products WHERE id=? AND company_id=?'.($condition ? " AND $condition" : '').($lock ? ' FOR UPDATE' : ''),[$id,company()]);
}

function need(string $permission): void
{
    $ctx = context();
    if ($ctx['role'] !== 'admin' && !in_array($permission, $ctx['permissions'], true)) {
        fail('Action réservée à un rôle autorisé.', 403);
    }
}

function audit(string $action, string $entity, array $payload = []): void
{
    q('INSERT INTO audit_logs(site_id,user_id,action,entity,payload,ip) VALUES(?,?,?,?,?,?)', [
        site(), actor(), $action, $entity, json_encode($payload, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
        $_SERVER['REMOTE_ADDR'] ?? 'local',
    ]);
}

function scoped(string $table, int $id, bool $lock = false): array
{
    return one("SELECT * FROM $table WHERE id=? AND site_id=?" . ($lock ? ' FOR UPDATE' : ''), [$id, site()]);
}

function response(mixed $data, int $status = 200): never
{
    $elapsed = (microtime(true) - ($_SERVER['REQUEST_TIME_FLOAT'] ?? microtime(true))) * 1000;
    header('Server-Timing: app;dur='.number_format($elapsed,2,'.',''));
    $threshold = (int)(getenv('RESBEV_SLOW_REQUEST_MS') ?: 0);
    if ($threshold > 0 && $elapsed >= $threshold) {
        $route = preg_replace('~[^a-z0-9/_-]~i','',substr($_SERVER['PATH_INFO'] ?? '',0,100));
        error_log(sprintf('ResBev route=%s status=%d duration_ms=%.0f',$route,$status,$elapsed));
    }
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    exit;
}

function transaction(callable $work): mixed
{
    db()->beginTransaction();
    try {
        $result = $work();
        db()->commit();
        return $result;
    } catch (Throwable $e) {
        if (db()->inTransaction()) db()->rollBack();
        throw $e;
    }
}
