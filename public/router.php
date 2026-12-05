<?php
declare(strict_types=1);

$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
if ($path === '/router.php') {
    http_response_code(404);
    return true;
}
if (str_starts_with($path, '/api/')) {
    require __DIR__ . '/api/index.php';
    return true;
}
$host = strtolower(preg_replace('/:\\d+$/', '', (string)($_SERVER['HTTP_HOST'] ?? '')));
if ($host === 'admin.selcukmunazaratoplulugu.com.tr' && $path === '/') {
    readfile(__DIR__ . '/konya-ic-ligi-munazara-turnuvasi/index.html');
    return true;
}
if (preg_match('#^/yonetici/?$#', $path)) {
    readfile(__DIR__ . '/konya-ic-ligi-munazara-turnuvasi/index.html');
    return true;
}
$file = __DIR__ . $path;
if ($path !== '/' && is_file($file)) return false;
http_response_code(404);
return true;
