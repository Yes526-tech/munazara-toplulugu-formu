<?php
declare(strict_types=1);

date_default_timezone_set('UTC');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$configPath = dirname(__DIR__, 2) . '/app-config.php';
if (!is_file($configPath)) {
    respond(['error' => 'Sunucu ayarları yapılmamış. Yönetici yapılandırma dosyasını eklemeli.'], 503);
}
$config = require $configPath;

function respond(array $data, int $status = 200, array $headers = []): never
{
    http_response_code($status);
    foreach ($headers as $name => $value) header($name . ': ' . $value);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function requestBody(): array
{
    $body = json_decode(file_get_contents('php://input') ?: '', true);
    return is_array($body) ? $body : [];
}

function db(): PDO
{
    global $config;
    static $pdo = null;
    if ($pdo instanceof PDO) return $pdo;
    $host = (string)($config['DB_HOST'] ?? 'localhost');
    $name = (string)($config['DB_NAME'] ?? '');
    $user = (string)($config['DB_USER'] ?? '');
    $password = (string)($config['DB_PASSWORD'] ?? '');
    $charset = (string)($config['DB_CHARSET'] ?? 'utf8mb4');
    if ($name === '' || $user === '') throw new RuntimeException('Database configuration is missing.');
    $pdo = new PDO("mysql:host={$host};dbname={$name};charset={$charset}", $user, $password, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    $pdo->exec("SET time_zone = '+00:00'");
    return $pdo;
}

function sameOrigin(): bool
{
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $host = $_SERVER['HTTP_HOST'] ?? '';
    if ($origin === '' || $host === '') return false;
    $originHost = parse_url($origin, PHP_URL_HOST);
    return is_string($originHost) && strtolower($originHost) === strtolower(preg_replace('/:\\d+$/', '', $host));
}

function startAdminSession(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) return;
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    $secureCookie = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    if (isset($_COOKIE['munazara_admin'])) {
        setcookie('munazara_admin', '', ['expires' => time() - 42000, 'path' => '/', 'secure' => $secureCookie, 'httponly' => true, 'samesite' => 'Strict']);
    }
    session_name('munazara_admin_v2');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => $secureCookie,
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
    session_start();
}

function destroyAdminSession(): void
{
    if (session_status() !== PHP_SESSION_ACTIVE) return;
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', [
            'expires' => time() - 42000,
            'path' => $params['path'] ?: '/',
            'secure' => $params['secure'],
            'httponly' => $params['httponly'],
            'samesite' => $params['samesite'] ?: 'Strict',
        ]);
    }
    session_destroy();
}

function isRateLimited(string $bucket, int $limit, int $windowSeconds): bool
{
    $ip = (string)($_SERVER['REMOTE_ADDR'] ?? 'unknown');
    $path = rtrim(sys_get_temp_dir(), DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR . 'munazara-' . hash('sha256', __DIR__ . '|' . $bucket . '|' . $ip) . '.json';
    $handle = @fopen($path, 'c+');
    if (!$handle) return false;
    try {
        if (!flock($handle, LOCK_EX)) return false;
        rewind($handle);
        $state = json_decode(stream_get_contents($handle) ?: '', true);
        if (!is_array($state) || (int)($state['window'] ?? 0) < time() - $windowSeconds) $state = ['window' => time(), 'count' => 0];
        $blocked = (int)$state['count'] >= $limit;
        if (!$blocked) $state['count'] = (int)$state['count'] + 1;
        rewind($handle);
        ftruncate($handle, 0);
        fwrite($handle, json_encode($state));
        fflush($handle);
        flock($handle, LOCK_UN);
        return $blocked;
    } finally {
        fclose($handle);
    }
}

function handleContact(): never
{
    global $config;
    if (!sameOrigin()) respond(['error' => 'İstek kaynağı doğrulanamadı.'], 403);
    if (isRateLimited('contact', 4, 3600)) respond(['error' => 'Çok sık iletişim mesajı gönderildi. Bir saat sonra yeniden deneyin.'], 429);
    if (!emailSenderReady() || !filter_var((string)($config['SUPPORT_EMAIL'] ?? ''), FILTER_VALIDATE_EMAIL)) respond(['error' => 'İletişim e-posta adresi yapılandırılmamış.'], 503);
    $body = requestBody();
    if (trim((string)($body['website'] ?? '')) !== '') respond(['ok' => true]);
    $name = preg_replace('/\s+/u', ' ', trim((string)($body['name'] ?? ''))) ?? '';
    $email = strtolower(trim((string)($body['email'] ?? '')));
    $message = trim((string)($body['message'] ?? ''));
    if (mbLen($name) < 2 || mbLen($name) > 100) respond(['error' => 'Adınızı 2–100 karakter arasında girin.'], 400);
    if (strlen($email) > 254 || !filter_var($email, FILTER_VALIDATE_EMAIL)) respond(['error' => 'Geçerli bir e-posta adresi girin.'], 400);
    if (mbLen($message) < 10 || mbLen($message) > 3000) respond(['error' => 'Mesajınız 10–3000 karakter arasında olmalı.'], 400);
    try {
        $payload = [
            'from' => $config['EMAIL_FROM'],
            'to' => [$config['SUPPORT_EMAIL']],
            'reply_to' => $email,
            'subject' => 'Turnuva başvuru sitesi iletişim mesajı',
            'html' => '<div style="font-family:Arial,sans-serif;line-height:1.7"><p><strong>Gönderen:</strong> ' . html($name) . '</p><p><strong>Yanıt adresi:</strong> ' . html($email) . '</p><p>' . nl2br(html($message), false) . '</p></div>',
            'text' => "Gönderen: {$name}\nYanıt adresi: {$email}\n\n{$message}",
        ];
        $result = resendRequest('/emails', $payload);
        if (empty($result['id'])) throw new RuntimeException('Resend did not return a message ID.');
        respond(['ok' => true]);
    } catch (Throwable $error) {
        error_log('Contact email failed: ' . $error->getMessage());
        respond(['error' => 'Mesaj şu anda gönderilemedi. Biraz sonra tekrar deneyin.'], 502);
    }
}

function sendAdminLoginCode(): never
{
    global $config;
    if (!sameOrigin()) respond(['error' => 'İstek kaynağı doğrulanamadı.'], 403);
    if (isRateLimited('admin-code', 8, 900)) respond(['error' => 'Çok sık kod istendi. 15 dakika sonra yeniden deneyin.'], 429);
    $body = requestBody();
    $passwordHash = (string)($config['ADMIN_PASSWORD_HASH'] ?? '');
    if ($passwordHash === '' || password_get_info($passwordHash)['algo'] === null) respond(['error' => 'Yönetici parolası sunucu ayarlarında yapılandırılmamış.'], 503);
    if (!password_verify((string)($body['password'] ?? ''), $passwordHash)) respond(['error' => 'Yönetici parolası hatalı.'], 401);
    if (!emailSenderReady() || !filter_var((string)($config['ADMIN_EMAIL'] ?? ''), FILTER_VALIDATE_EMAIL)) respond(['error' => 'Yönetici e-posta gönderimi yapılandırılmamış.'], 503);
    $code = str_pad((string)random_int(0, 999999), 6, '0', STR_PAD_LEFT);
    try {
        $result = resendRequest('/emails', [
            'from' => $config['EMAIL_FROM'],
            'to' => [$config['ADMIN_EMAIL']],
            'subject' => 'Yönetici giriş kodu',
            'text' => "Giriş kodu: {$code}\nBu kod 10 dakika içinde geçerliliğini yitirir.",
            'html' => '<p>Giriş kodu: <strong style="font-size:28px;letter-spacing:8px">' . $code . '</strong></p><p>Bu kod 10 dakika içinde geçerliliğini yitirir.</p>',
        ]);
        if (empty($result['id'])) throw new RuntimeException('Resend did not return a message ID.');
        startAdminSession();
        session_regenerate_id(true);
        $_SESSION['admin_code_hash'] = hash('sha256', $code);
        $_SESSION['admin_code_expires'] = time() + 600;
        $_SESSION['admin_code_attempts'] = 0;
        respond(['ok' => true, 'message' => 'Giriş kodu yönetici posta kutusuna gönderildi.']);
    } catch (Throwable $error) {
        error_log('Admin login code failed: ' . $error->getMessage());
        respond(['error' => 'Giriş kodu gönderilemedi. E-posta hizmeti ayarlarını kontrol edin.'], 502);
    }
}

function requireAdmin(): void
{
    startAdminSession();
    $now = time();
    $lastActivity = (int)($_SESSION['last_activity'] ?? 0);
    $expiresAt = (int)($_SESSION['expires_at'] ?? 0);
    if (($_SESSION['admin'] ?? false) === true && $expiresAt > $now + 900) {
        $expiresAt = $now + 900;
        $_SESSION['expires_at'] = $expiresAt;
    }
    if (($_SESSION['admin'] ?? false) !== true || $expiresAt < $now || $lastActivity < $now - 900) {
        destroyAdminSession();
        respond(['error' => 'Yönetici oturumunun süresi doldu. E-posta koduyla yeniden giriş yapın.'], 401);
    }
    $_SESSION['last_activity'] = $now;
}

function normalizeTeamName(string $name): string
{
    $name = preg_replace('/\s+/u', ' ', trim($name)) ?? trim($name);
    return function_exists('mb_strtolower') ? mb_strtolower($name, 'UTF-8') : strtolower($name);
}

function validateRegistration(array $body): array|string
{
    $teamName = preg_replace('/\s+/u', ' ', trim((string)($body['teamName'] ?? ''))) ?? '';
    $normalized = normalizeTeamName($teamName);
    if (mbLen($teamName) < 2 || mbLen($teamName) > 60 || !preg_match("/^[\p{L}\p{N} ._'-]+$/u", $teamName)) return 'Takım adını 2–60 karakter arasında girin.';
    if (!isset($body['participants']) || !is_array($body['participants']) || count($body['participants']) !== 2) return 'Takımın iki yarışmacısının bilgilerini de doldurun.';
    $allowedClassLevels = ['hazirlik', '1', '2', '3', '4', 'lisansustu', 'diger'];
    $participants = [];
    foreach ($body['participants'] as $person) {
        if (!is_array($person)) return 'Yarışmacı bilgilerini kontrol edin.';
        $fullName = preg_replace('/\s+/u', ' ', trim((string)($person['fullName'] ?? ''))) ?? '';
        $email = strtolower(trim((string)($person['email'] ?? '')));
        $phone = trim((string)($person['phone'] ?? ''));
        $school = preg_replace('/\s+/u', ' ', trim((string)($person['school'] ?? ''))) ?? '';
        $department = preg_replace('/\s+/u', ' ', trim((string)($person['department'] ?? ''))) ?? '';
        $classLevel = (string)($person['classLevel'] ?? '');
        $mealPreference = (string)($person['mealPreference'] ?? '');
        $foodNeedsDetails = preg_replace('/\s+/u', ' ', trim((string)($person['foodNeedsDetails'] ?? ''))) ?? '';
        if (mbLen($fullName) < 2 || mbLen($fullName) > 120) return 'İki yarışmacının ad soyad bilgisini de kontrol edin.';
        if (strlen($email) > 254 || !filter_var($email, FILTER_VALIDATE_EMAIL)) return 'İki yarışmacının e-posta adresini de kontrol edin.';
        if (strlen($phone) < 7 || strlen($phone) > 25 || !preg_match('/^[+\d\s().-]+$/', $phone)) return 'Telefon numarası geçersiz.';
        if (mbLen($school) < 2 || mbLen($school) > 160) return 'İki yarışmacının okul/üniversite bilgisini de kontrol edin.';
        if (mbLen($department) < 2 || mbLen($department) > 160) return 'İki yarışmacının bölüm bilgisini de kontrol edin.';
        if (!in_array($classLevel, $allowedClassLevels, true)) return 'İki yarışmacının sınıf bilgisini de seçin.';
        if (!in_array($mealPreference, ['standart', 'vejetaryen'], true)) return 'Yemek tercihinizi seçin.';
        if (mbLen($foodNeedsDetails) > 1000) return 'Yemek hassasiyeti veya özel beslenme notu en fazla 1000 karakter olabilir.';
        $participants[] = [
            'fullName' => $fullName, 'email' => $email, 'phone' => $phone,
            'school' => $school, 'department' => $department, 'classLevel' => $classLevel,
            'mealPreference' => $mealPreference, 'foodNeedsDetails' => $foodNeedsDetails,
        ];
    }
    if ($participants[0]['email'] === $participants[1]['email']) return 'İki yarışmacı farklı e-posta adresleri kullanmalı.';
    if (!allTrue($body['privacyAccepted'] ?? null)) return 'İki yarışmacı da KVKK aydınlatma metnini okuyup onaylamalıdır.';
    if (!allTrue($body['foodDisclaimerAccepted'] ?? null)) return 'İki yarışmacı da yemek ve alerji bilgilendirmesini okuyup onaylamalıdır.';
    if (!allTrue($body['emailUpdatesAccepted'] ?? null)) return 'İki yarışmacı da etkinlik e-posta bildirimlerini kabul etmelidir.';
    return ['teamName' => $teamName, 'normalizedName' => $normalized, 'participants' => $participants];
}

function mbLen(string $value): int
{
    return function_exists('mb_strlen') ? mb_strlen($value, 'UTF-8') : strlen($value);
}

function allTrue(mixed $values): bool
{
    return is_array($values) && count($values) === 2 && $values[0] === true && $values[1] === true;
}

function html(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function emailSenderReady(): bool
{
    global $config;
    return !empty($config['RESEND_API_KEY']) && !empty($config['EMAIL_FROM']);
}

function emailReady(): bool
{
    global $config;
    return emailSenderReady() && !empty($config['RESEND_SEGMENT_ID']);
}

function resendRequest(string $path, ?array $body = null, string $method = 'POST'): array
{
    global $config;
    if (!function_exists('curl_init')) throw new RuntimeException('PHP cURL extension is unavailable.');
    $curl = curl_init('https://api.resend.com' . $path);
    $headers = ['Authorization: Bearer ' . $config['RESEND_API_KEY'], 'Content-Type: application/json'];
    curl_setopt_array($curl, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_TIMEOUT => 20,
    ]);
    if ($body !== null) curl_setopt($curl, CURLOPT_POSTFIELDS, json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    $raw = curl_exec($curl);
    $status = (int)curl_getinfo($curl, CURLINFO_HTTP_CODE);
    $curlError = curl_error($curl);
    curl_close($curl);
    if ($raw === false) throw new RuntimeException('Resend network request failed: ' . $curlError, 502);
    $data = json_decode($raw, true);
    if ($status < 200 || $status >= 300) {
        $message = is_array($data) ? (string)($data['message'] ?? $data['error'] ?? 'Resend request failed.') : 'Resend request failed.';
        throw new RuntimeException($message, $status);
    }
    return is_array($data) ? $data : [];
}

function addEmailContact(array $person): bool
{
    global $config;
    if (!emailReady()) return false;
    $parts = preg_split('/\s+/u', trim($person['fullName']), 2) ?: [];
    try {
        resendRequest('/contacts', [
            'email' => $person['email'],
            'first_name' => $parts[0] ?? '',
            'last_name' => $parts[1] ?? '',
            'segments' => [['id' => $config['RESEND_SEGMENT_ID']]],
            'unsubscribed' => false,
        ]);
    } catch (Throwable $error) {
        if ((int)$error->getCode() !== 409) throw $error;
        $existing = resendRequest('/contacts/' . rawurlencode($person['email']), null, 'GET');
        if (($existing['unsubscribed'] ?? false) === true) return false;
        resendRequest('/contacts/' . rawurlencode($person['email']) . '/segments/' . rawurlencode($config['RESEND_SEGMENT_ID']), null, 'POST');
    }
    return true;
}

function sendRegistrationConfirmation(string $teamName, array $participants): array
{
    global $config;
    if (!emailSenderReady()) return ['sent' => 0, 'configured' => false];
    $emails = [];
    foreach ($participants as $person) {
        $message = 'Merhaba ' . $person['fullName'] . ",\n\n" . $teamName . " takımının başvurusu alındı ve inceleme/onay sürecine geçti. Başvuru sonucu netleştiğinde takımınızdaki iki yarışmacının e-posta adresine bilgi göndereceğiz.\n\nKonya İç Ligi Münazara Turnuvası 12–13 Aralık 2026 tarihlerinde yapılacaktır. Katılım ücreti ve ödeme bilgileri en geç 10.12.2026 tarihinde açıklanacaktır. Açıklanacak ücret kişi başı tutardır; ödeme son tarihi ayrıca bildirilecektir. Ödeme süresi içinde katılımı sürdüremeyen takımın yarışmadan çekilme hakkı vardır.\n\nSelçuk Üniversitesi Münazara Topluluğu";
        $siteUrl = 'https://selcukmunazaratoplulugu.com.tr/';
        $logoUrl = $siteUrl . 'assets/munazara-toplulugu.jpeg';
        $emails[] = [
            'from' => $config['EMAIL_FROM'], 'to' => [$person['email']],
            'subject' => 'Konya İç Ligi Münazara Turnuvası başvurunuz incelemede',
            'html' => '<!doctype html><html lang="tr"><body style="margin:0;padding:24px 12px;background:#f6f4ef;color:#20211f;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:620px;margin:0 auto"><tr><td style="padding:0 0 14px;text-align:center"><img src="' . $logoUrl . '" width="68" height="68" alt="Selçuk Üniversitesi Münazara Topluluğu" style="display:block;width:68px;height:68px;object-fit:cover;border-radius:50%;margin:0 auto 10px"><span style="font-size:10px;font-weight:700;letter-spacing:2px;color:#777970">SELÇUK ÜNİVERSİTESİ MÜNAZARA TOPLULUĞU</span></td></tr><tr><td style="background:#fffefa;border:1px solid #e1ddd4;border-top:4px solid #bd392a;padding:30px 28px"><p style="margin:0 0 10px;font-size:13px;color:#777970">Merhaba ' . html($person['fullName']) . ',</p><h1 style="margin:0 0 16px;font-family:Georgia,serif;font-size:30px;line-height:1.2;color:#20211f">Başvurunuz inceleme sürecinde</h1><p style="margin:0 0 22px;font-size:15px;line-height:1.7"><strong>' . html($teamName) . '</strong> takımının başvurusu alındı ve onay için incelemeye geçti. Sonuç netleştiğinde takımınızdaki iki yarışmacının e-posta adresine bilgi göndereceğiz.</p><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px;background:#f6f4ef;border-left:3px solid #bd392a"><tr><td style="padding:17px 18px"><span style="display:block;margin-bottom:5px;font-size:10px;font-weight:700;letter-spacing:1.4px;color:#777970">TURNUVA TARİHİ</span><strong style="font-family:Georgia,serif;font-size:23px;color:#20211f">12–13 Aralık 2026</strong></td></tr></table><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 20px;background:#fbf1ed;border:1px solid #eedbd5"><tr><td style="padding:17px 18px"><span style="display:block;margin-bottom:7px;font-size:10px;font-weight:700;letter-spacing:1.4px;color:#bd392a">ÜCRET VE ÖDEME BİLGİSİ</span><p style="margin:0;font-size:14px;line-height:1.7;color:#343530">Katılım ücreti ve ödeme bilgileri en geç <strong>10.12.2026</strong> tarihinde açıklanacak. Belirtilecek ücret <strong>kişi başıdır</strong>; ödeme son tarihi ayrıca bildirilecektir. Ödeme süresi içinde katılımı sürdüremeyen takımın yarışmadan çekilme hakkı vardır.</p></td></tr></table><p style="margin:0 0 22px;font-size:14px;line-height:1.7;color:#55564f">Güncel duyuruları e-posta adresinize ileteceğiz. Turnuva bilgileri için ana sayfamızı ziyaret edebilirsiniz.</p><a href="' . $siteUrl . '" style="display:inline-block;padding:13px 18px;background:#20211f;color:#fffefa;font-size:12px;font-weight:700;text-decoration:none">Turnuva sayfasını aç</a><a href="https://chat.whatsapp.com/Ba87QApDiGCJd7bLT6XRZb?s=cl&amp;p=i&amp;iam=2" style="display:inline-block;margin-left:8px;padding:13px 18px;background:#187a54;color:#fff;font-size:12px;font-weight:700;text-decoration:none">WhatsApp grubuna katıl</a><p style="margin:26px 0 0;padding-top:17px;border-top:1px solid #e7e4dc;font-size:12px;line-height:1.6;color:#777970">Selçuk Üniversitesi Münazara Topluluğu</p></td></tr><tr><td style="padding:16px 8px;text-align:center;font-size:10px;line-height:1.5;color:#8b8c84">Bu ileti, turnuva başvurunuz üzerine gönderilmiştir.</td></tr></table></body></html>',
            'text' => $message,
        ];
        if (!empty($config['EMAIL_REPLY_TO'])) $emails[array_key_last($emails)]['reply_to'] = $config['EMAIL_REPLY_TO'];
    }
    $result = resendRequest('/emails/batch', $emails);
    $sent = $result['data'] ?? null;
    if (!is_array($sent) || count($sent) !== count($emails)) throw new RuntimeException('Resend did not confirm all registration messages.');
    return ['sent' => count($sent), 'configured' => true];
}

function sendTeamApprovalEmails(string $teamName, array $participants): void
{
    global $config;
    if (!emailSenderReady()) throw new RuntimeException('Yönetici e-posta gönderimi yapılandırılmamış.');
    $siteUrl = 'https://selcukmunazaratoplulugu.com.tr/';
    $logoUrl = $siteUrl . 'assets/munazara-toplulugu.jpeg';
    $messages = [];
    foreach ($participants as $person) {
        $messages[] = [
            'from' => $config['EMAIL_FROM'],
            'to' => [$person['email']],
            'subject' => 'Takım başvurunuz onaylandı | Konya İç Ligi Münazara Turnuvası',
            'text' => 'Merhaba ' . $person['full_name'] . ",\n\n" . $teamName . " takımının Konya İç Ligi Münazara Turnuvası başvurusu onaylandı. Turnuva 12–13 Aralık 2026 tarihlerinde yapılacaktır. Katılım ücreti kişi başıdır; ücret ve ödeme bilgileri en geç 10.12.2026 tarihinde e-posta ile bildirilecektir.\n\nSelçuk Üniversitesi Münazara Topluluğu",
            'html' => '<!doctype html><html lang="tr"><body style="margin:0;padding:24px 12px;background:#f6f4ef;color:#20211f;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:620px;margin:0 auto"><tr><td style="padding:0 0 14px;text-align:center"><img src="' . $logoUrl . '" width="68" height="68" alt="Münazara Topluluğu logosu" style="display:block;width:68px;height:68px;object-fit:cover;border-radius:50%;margin:0 auto 10px"><span style="font-size:10px;font-weight:700;letter-spacing:2px;color:#777970">SELÇUK ÜNİVERSİTESİ MÜNAZARA TOPLULUĞU</span></td></tr><tr><td style="background:#fffefa;border:1px solid #e1ddd4;border-top:4px solid #bd392a;padding:30px 28px"><p style="margin:0 0 10px;font-size:13px;color:#777970">Merhaba ' . html($person['full_name']) . ',</p><h1 style="margin:0 0 16px;font-family:Georgia,serif;font-size:30px;line-height:1.2;color:#20211f">Takımınız onaylandı</h1><p style="margin:0 0 20px;font-size:15px;line-height:1.7"><strong>' . html($teamName) . '</strong> takımının Konya İç Ligi Münazara Turnuvası başvurusu onaylandı. Bu bilgilendirme takımınızdaki her iki yarışmacıya ayrı ayrı gönderilmiştir.</p><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px;background:#f6f4ef;border-left:3px solid #bd392a"><tr><td style="padding:17px 18px"><span style="display:block;margin-bottom:5px;font-size:10px;font-weight:700;letter-spacing:1.4px;color:#777970">TURNUVA TARİHİ</span><strong style="font-family:Georgia,serif;font-size:23px;color:#20211f">12–13 Aralık 2026</strong></td></tr></table><p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:#55564f">Katılım ücreti kişi başıdır. Ücret ve ödeme bilgileri en geç <strong>10.12.2026</strong> tarihinde e-posta ile bildirilecek; ödeme son tarihi ayrıca belirtilecektir.</p><a href="' . $siteUrl . '" style="display:inline-block;padding:13px 18px;background:#20211f;color:#fffefa;font-size:12px;font-weight:700;text-decoration:none">Turnuva sayfasını aç</a><p style="margin:26px 0 0;padding-top:17px;border-top:1px solid #e7e4dc;font-size:12px;line-height:1.6;color:#777970">Selçuk Üniversitesi Münazara Topluluğu</p></td></tr></table></body></html>',
        ];
        if (!empty($config['EMAIL_REPLY_TO'])) $messages[array_key_last($messages)]['reply_to'] = $config['EMAIL_REPLY_TO'];
    }
    $result = resendRequest('/emails/batch', $messages);
    if (!is_array($result['data'] ?? null) || count($result['data']) !== count($messages)) throw new RuntimeException('Resend did not confirm both approval messages.');
}

function publicDraw(?array $row): ?array
{
    if (!$row || $row['status'] !== 'complete') return null;
    return [
        'assignments' => json_decode((string)$row['assignments_json'], true) ?: [],
        'seed' => $row['seed_hex'], 'seedHash' => $row['seed_hash'],
        'createdAt' => $row['created_at'], 'completedAt' => $row['completed_at'],
        'algorithm' => 'HMAC-SHA-256 tabanlı, reddetme örneklemeli Fisher–Yates; her takım eşit olasılıkla bir müsabaka ve konuşma pozisyonu alır.',
    ];
}

function createAssignments(array $teams, string $seedHex): array
{
    $seed = hex2bin($seedHex);
    if ($seed === false) throw new RuntimeException('Invalid draw seed.');
    $counter = 0;
    for ($index = count($teams) - 1; $index > 0; $index--) {
        $other = randomBelow($index + 1, $seed, $counter);
        [$teams[$index], $teams[$other]] = [$teams[$other], $teams[$index]];
    }
    $slots = ['hukumet-giris', 'hukumet-cikis', 'muhalefet-giris', 'muhalefet-cikis'];
    $assignments = [];
    foreach (array_chunk($teams, 4) as $roundIndex => $group) {
        $roundSlots = [];
        foreach ($slots as $index => $slot) $roundSlots[$slot] = $group[$index]['name'];
        $assignments[] = ['round' => $roundIndex + 1, 'slots' => $roundSlots];
    }
    return $assignments;
}

function randomBelow(int $max, string $seed, int &$counter): int
{
    $ceiling = intdiv(0x100000000, $max) * $max;
    while (true) {
        $block = hash_hmac('sha256', pack('N', $counter++), $seed, true);
        for ($index = 0; $index + 4 <= strlen($block); $index += 4) {
            $value = unpack('Nvalue', substr($block, $index, 4))['value'];
            if ($value < $ceiling) return $value % $max;
        }
    }
}

function stats(): array
{
    $pdo = db();
    $people = (int)$pdo->query('SELECT COUNT(*) FROM registrations')->fetchColumn();
    $teams = (int)$pdo->query('SELECT COUNT(*) FROM teams')->fetchColumn();
    $complete = (int)$pdo->query('SELECT COUNT(*) FROM (SELECT team_id FROM registrations GROUP BY team_id HAVING COUNT(*) = 2) complete_teams')->fetchColumn();
    $draw = $pdo->query("SELECT status FROM draws WHERE id = 1")->fetchColumn();
    return [
        'people' => $people, 'teams' => $teams, 'completeTeams' => $complete,
        'incompleteTeams' => $teams - $complete, 'rounds' => intdiv($complete, 4),
        'remainder' => $complete % 4, 'drawStatus' => $draw ?: null,
    ];
}

function lockAppState(PDO $pdo): void
{
    $pdo->query('SELECT id FROM app_state WHERE id = 1 FOR UPDATE')->fetch();
}

function handleRegister(): never
{
    $value = validateRegistration(requestBody());
    if (is_string($value)) respond(['error' => $value], 400);
    $pdo = db();
    try {
        $pdo->beginTransaction();
        lockAppState($pdo);
        if ($pdo->query('SELECT id FROM draws WHERE id = 1')->fetch()) {
            $pdo->rollBack();
            respond(['error' => 'Kura çekildiği için kayıtlar kapatıldı.'], 409);
        }
        $teamCheck = $pdo->prepare('SELECT id FROM teams WHERE normalized_name = ?');
        $teamCheck->execute([$value['normalizedName']]);
        if ($teamCheck->fetch()) {
            $pdo->rollBack();
            respond(['error' => 'Aynı takım ismiyle başvuru yapılamaz. Lütfen farklı bir takım adı seçin.'], 409);
        }
        $emailCheck = $pdo->prepare('SELECT email FROM registrations WHERE email = ? OR email = ? LIMIT 1');
        $emailCheck->execute([$value['participants'][0]['email'], $value['participants'][1]['email']]);
        if ($emailCheck->fetch()) {
            $pdo->rollBack();
            respond(['error' => 'Bu e-posta adresiyle daha önce kayıt yapılmış. Her yarışmacı için farklı ve kullanılmamış bir e-posta adresi girin.'], 409);
        }
        $insertTeam = $pdo->prepare('INSERT INTO teams (name, normalized_name) VALUES (?, ?)');
        $insertTeam->execute([$value['teamName'], $value['normalizedName']]);
        $teamId = (int)$pdo->lastInsertId();
        $insertPerson = $pdo->prepare('INSERT INTO registrations (team_id, participant_number, full_name, school, department, class_level, meal_preference, food_needs_details, email, phone, email_updates_accepted) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)');
        foreach ($value['participants'] as $index => $person) {
            $insertPerson->execute([$teamId, $index + 1, $person['fullName'], $person['school'], $person['department'], $person['classLevel'], $person['mealPreference'], $person['foodNeedsDetails'], $person['email'], $person['phone']]);
        }
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }

    $notifications = ['sent' => 0, 'configured' => emailSenderReady(), 'audienceConfigured' => emailReady()];
    if (emailSenderReady()) {
        if (emailReady()) {
            foreach ($value['participants'] as $person) {
                try { if (addEmailContact($person)) $notifications['contactsAdded'] = ($notifications['contactsAdded'] ?? 0) + 1; }
                catch (Throwable $error) { error_log('Email contact sync failed: ' . $error->getMessage()); }
            }
        }
        try { $notifications += sendRegistrationConfirmation($value['teamName'], $value['participants']); }
        catch (Throwable $error) { error_log('Registration confirmation email failed: ' . $error->getMessage()); $notifications['failed'] = true; }
    }
    respond(['ok' => true, 'emailNotifications' => $notifications], 201);
}

function handleAnnouncement(): never
{
    global $config;
    if (!sameOrigin()) respond(['error' => 'İstek kaynağı doğrulanamadı.'], 403);
    if (!emailSenderReady()) respond(['error' => 'E-posta gönderimi yapılandırılmamış. app-config.php içinde RESEND_API_KEY ve doğrulanmış EMAIL_FROM ayarlarını kontrol edin.'], 503);
    $body = requestBody();
    $subject = preg_replace('/\s+/u', ' ', trim((string)($body['subject'] ?? ''))) ?? '';
    $message = trim((string)($body['message'] ?? ''));
    $eventAt = trim((string)($body['eventAt'] ?? ''));
    $scheduledAt = trim((string)($body['scheduledAt'] ?? ''));
    $sendToAll = ($body['sendToAll'] ?? false) === true;
    $recipients = $body['recipients'] ?? [];
    if (!is_array($recipients)) respond(['error' => 'Alıcı listesi geçersiz.'], 400);
    if ($sendToAll) {
        $recipients = db()->query('SELECT DISTINCT email FROM registrations WHERE email_updates_accepted = 1 ORDER BY email')->fetchAll(PDO::FETCH_COLUMN);
    } else {
        foreach ($recipients as $email) {
            if (!is_string($email)) respond(['error' => 'Alıcı listesi geçersiz.'], 400);
        }
        $recipients = array_values(array_unique(array_map(static fn($email) => strtolower(trim($email)), $recipients)));
        $recipients = array_values(array_filter($recipients, static fn($email) => $email !== ''));
        if (count($recipients) > 100) respond(['error' => 'Tek seferde en fazla 100 alıcı seçilebilir.'], 400);
        foreach ($recipients as $email) {
            if (!filter_var($email, FILTER_VALIDATE_EMAIL) || mbLen($email) > 254) respond(['error' => 'Alıcı listesinde geçersiz bir e-posta adresi var: ' . $email], 400);
        }
        if ($recipients) {
            $placeholders = implode(',', array_fill(0, count($recipients), '?'));
            $allowedQuery = db()->prepare("SELECT DISTINCT email FROM registrations WHERE email_updates_accepted = 1 AND email IN ({$placeholders})");
            $allowedQuery->execute($recipients);
            $allowedRecipients = $allowedQuery->fetchAll(PDO::FETCH_COLUMN);
            if (count($allowedRecipients) !== count($recipients)) respond(['error' => 'Seçilen alıcılardan biri kayıtlı değil veya e-posta bildirimi izni vermemiş.'], 400);
            $recipients = $allowedRecipients;
        }
    }
    $recipients = array_values(array_unique(array_map(static fn($email) => strtolower(trim((string)$email)), $recipients)));
    if (!$recipients) respond(['error' => $sendToAll ? 'E-posta bildirimi izni veren kayıtlı alıcı bulunamadı.' : 'En az bir kayıtlı alıcı seçin veya “Tümüne yolla” seçeneğini açın.'], 400);
    if (mbLen($subject) < 3 || mbLen($subject) > 120) respond(['error' => 'Konu 3–120 karakter arasında olmalı.'], 400);
    if (mbLen($message) < 10 || mbLen($message) > 5000) respond(['error' => 'Bilgilendirme metni 10–5000 karakter arasında olmalı.'], 400);
    $eventDate = null;
    if ($eventAt !== '') {
        $eventDate = DateTimeImmutable::createFromFormat('!Y-m-d\\TH:i', $eventAt, new DateTimeZone('UTC'));
        if (!$eventDate || $eventDate->format('Y-m-d\\TH:i') !== $eventAt) respond(['error' => 'Etkinlik tarihi geçersiz.'], 400);
    }
    $scheduled = null;
    if ($scheduledAt !== '') {
        try { $scheduled = new DateTimeImmutable($scheduledAt); }
        catch (Throwable) { respond(['error' => 'Gönderim zamanı geçersiz.'], 400); }
        if ($scheduled->getTimestamp() < time() + 60) respond(['error' => 'Gönderim zamanı en az bir dakika ileride olmalı.'], 400);
        if ($scheduled->getTimestamp() > time() + 30 * 86400) respond(['error' => 'Duyuru en fazla 30 gün sonrasına planlanabilir.'], 400);
    }
    $htmlMessage = nl2br(html($message), false);
    $htmlEvent = $eventDate ? '<p style="padding:12px 16px;background:#f5f3ee"><strong>Etkinlik tarihi ve saati:</strong> ' . html($eventDate->format('d.m.Y · H:i')) . '</p>' : '';
    $htmlBody = '<!doctype html><html lang="tr"><body style="margin:0;padding:24px 12px;background:#f6f4ef;color:#20211f;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:620px;margin:0 auto"><tr><td style="padding:0 0 14px;text-align:center"><span style="font-size:10px;font-weight:700;letter-spacing:2px;color:#777970">SELÇUK ÜNİVERSİTESİ MÜNAZARA TOPLULUĞU</span></td></tr><tr><td style="background:#fffefa;border:1px solid #e1ddd4;border-top:4px solid #bd392a;padding:30px 28px"><h1 style="margin:0 0 16px;font-family:Georgia,serif;font-size:27px;line-height:1.2;color:#20211f">' . html($subject) . '</h1>' . $htmlEvent . '<div style="font-size:15px;line-height:1.8;color:#343530">' . $htmlMessage . '</div><p style="margin:26px 0 0;padding-top:17px;border-top:1px solid #e7e4dc;font-size:12px;line-height:1.6;color:#777970">Selçuk Üniversitesi Münazara Topluluğu</p></td></tr></table></body></html>';
    $textBody = ($eventDate ? 'Etkinlik tarihi ve saati: ' . $eventDate->format('d.m.Y H:i') . "\n\n" : '') . $message . "\n\nSelçuk Üniversitesi Münazara Topluluğu";
    $emails = [];
    foreach ($recipients as $email) {
        $payload = ['from' => $config['EMAIL_FROM'], 'to' => [$email], 'subject' => $subject, 'html' => $htmlBody, 'text' => $textBody];
        if (!empty($config['EMAIL_REPLY_TO'])) $payload['reply_to'] = $config['EMAIL_REPLY_TO'];
        if ($scheduled) $payload['scheduled_at'] = $scheduled->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d\\TH:i:s.v\\Z');
        $emails[] = $payload;
    }
    $sentCount = 0;
    try {
        if ($scheduled) {
            foreach ($emails as $email) {
                resendRequest('/emails', $email);
                $sentCount++;
            }
            respond(['ok' => true, 'scheduled' => true, 'sent' => $sentCount]);
        }
        foreach (array_chunk($emails, 100) as $batch) {
            $result = resendRequest('/emails/batch', $batch);
            $sent = $result['data'] ?? null;
            if (!is_array($sent) || count($sent) !== count($batch)) throw new RuntimeException('Resend tüm alıcıları onaylamadı.');
            $sentCount += count($sent);
        }
        respond(['ok' => true, 'scheduled' => false, 'sent' => $sentCount]);
    } catch (Throwable $error) {
        error_log('Announcement send failed: ' . $error->getMessage());
        $detail = preg_replace('/[\r\n]+/', ' ', trim($error->getMessage())) ?? 'Bilinmeyen Resend hatası.';
        if (!empty($config['RESEND_API_KEY'])) $detail = str_replace((string)$config['RESEND_API_KEY'], '[gizli anahtar]', $detail);
        if (mbLen($detail) > 240) $detail = function_exists('mb_substr') ? mb_substr($detail, 0, 240, 'UTF-8') : substr($detail, 0, 240);
        respond(['error' => 'Duyuru gönderilemedi: ' . $detail, 'sent' => $sentCount], 502);
    }
}

function handleDraw(): never
{
    if (!sameOrigin()) respond(['error' => 'İstek kaynağı doğrulanamadı.'], 403);
    $pdo = db();
    try {
        $pdo->beginTransaction();
        lockAppState($pdo);
        $existing = $pdo->query('SELECT * FROM draws WHERE id = 1')->fetch();
        if ($existing) {
            $pdo->commit();
            respond(['draw' => publicDraw($existing), 'alreadyDrawn' => true]);
        }
        $teams = $pdo->query("SELECT t.id, t.name FROM teams t JOIN registrations r ON r.team_id = t.id WHERE t.review_status = 'approved' GROUP BY t.id, t.name HAVING COUNT(r.id) = 2 ORDER BY t.id")->fetchAll();
        if (count($teams) < 4 || count($teams) % 4 !== 0) {
            $pdo->rollBack();
            respond(['error' => 'Kura için tamamlanmış takım sayısı en az dört olmalı ve dördün katı olmalı.'], 409);
        }
        $seedHex = bin2hex(random_bytes(32));
        $assignments = createAssignments($teams, $seedHex);
        $now = gmdate('Y-m-d H:i:s');
        $insert = $pdo->prepare("INSERT INTO draws (id, status, seed_hex, seed_hash, assignments_json, created_at, completed_at) VALUES (1, 'complete', ?, ?, ?, ?, ?)");
        $insert->execute([$seedHex, hash('sha256', hex2bin($seedHex)), json_encode($assignments, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $now, $now]);
        $row = $pdo->query('SELECT * FROM draws WHERE id = 1')->fetch();
        $pdo->commit();
        respond(['draw' => publicDraw($row)], 201);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }
}

function getAdminTeamDetails(int $teamId): never
{
    $query = db()->prepare('SELECT t.id AS teamId, t.name AS teamName, t.review_status AS reviewStatus, t.reviewed_at AS reviewedAt, t.approval_email_status AS approvalEmailStatus, t.created_at AS createdAt, r.participant_number AS participantNumber, r.full_name AS fullName, r.school, r.department, r.class_level AS classLevel, r.meal_preference AS mealPreference, r.food_needs_details AS foodNeedsDetails, r.email, r.phone, r.email_updates_accepted AS emailUpdatesAccepted FROM teams t LEFT JOIN registrations r ON r.team_id = t.id WHERE t.id = ? ORDER BY r.participant_number');
    $query->execute([$teamId]);
    $rows = $query->fetchAll();
    if (!$rows) respond(['error' => 'Takım bulunamadı.'], 404);
    $team = [
        'teamId' => (int)$rows[0]['teamId'], 'teamName' => $rows[0]['teamName'],
        'reviewStatus' => $rows[0]['reviewStatus'], 'reviewedAt' => $rows[0]['reviewedAt'],
        'approvalEmailStatus' => $rows[0]['approvalEmailStatus'], 'createdAt' => $rows[0]['createdAt'],
    ];
    $participants = [];
    foreach ($rows as $row) {
        if ($row['participantNumber'] === null) continue;
        $participants[] = [
            'participantNumber' => (int)$row['participantNumber'], 'fullName' => $row['fullName'],
            'school' => $row['school'], 'department' => $row['department'], 'classLevel' => $row['classLevel'],
            'mealPreference' => $row['mealPreference'], 'foodNeedsDetails' => $row['foodNeedsDetails'],
            'email' => $row['email'], 'phone' => $row['phone'],
            'emailUpdatesAccepted' => (bool)$row['emailUpdatesAccepted'],
        ];
    }
    respond(['team' => $team, 'participants' => $participants]);
}

function decideAdminTeam(int $teamId): never
{
    if (!sameOrigin()) respond(['error' => 'İstek kaynağı doğrulanamadı.'], 403);
    $decision = (string)(requestBody()['decision'] ?? '');
    if (!in_array($decision, ['approve', 'reject'], true)) respond(['error' => 'Geçerli bir karar seçin.'], 400);
    $pdo = db();
    $pdo->beginTransaction();
    try {
        lockAppState($pdo);
        if ($pdo->query('SELECT id FROM draws WHERE id = 1')->fetch()) {
            $pdo->rollBack();
            respond(['error' => 'Kura çekildikten sonra başvuru durumları değiştirilemez.'], 409);
        }
        $teamQuery = $pdo->prepare('SELECT name, review_status AS reviewStatus, approval_email_status AS approvalEmailStatus, approval_email_updated_at AS approvalEmailUpdatedAt FROM teams WHERE id = ? FOR UPDATE');
        $teamQuery->execute([$teamId]);
        $team = $teamQuery->fetch();
        if (!$team) {
            $pdo->rollBack();
            respond(['error' => 'Takım bulunamadı.'], 404);
        }
        $peopleQuery = $pdo->prepare('SELECT full_name, email FROM registrations WHERE team_id = ? ORDER BY participant_number FOR UPDATE');
        $peopleQuery->execute([$teamId]);
        $people = $peopleQuery->fetchAll();
        if ($decision === 'reject') {
            if ($team['reviewStatus'] !== 'pending') {
                $pdo->rollBack();
                respond(['error' => 'Yalnızca onay bekleyen başvurular reddedilebilir.'], 409);
            }
            $update = $pdo->prepare("UPDATE teams SET review_status = 'rejected', reviewed_at = UTC_TIMESTAMP() WHERE id = ?");
            $update->execute([$teamId]);
            $pdo->commit();
            respond(['ok' => true, 'message' => 'Başvuru reddedildi. Yarışmacılara e-posta gönderilmedi.']);
        }
        if (count($people) !== 2) {
            $pdo->rollBack();
            respond(['error' => 'Onay için iki yarışmacının da kaydı tamamlanmış olmalı.'], 409);
        }
        if ($team['reviewStatus'] === 'rejected') {
            $pdo->rollBack();
            respond(['error' => 'Reddedilmiş başvuru onaylanamaz.'], 409);
        }
        if ($team['reviewStatus'] === 'approved' && $team['approvalEmailStatus'] === 'sent') {
            $pdo->rollBack();
            respond(['error' => 'Başvuru zaten onaylandı ve e-postalar gönderildi.'], 409);
        }
        if ($team['reviewStatus'] === 'approved' && $team['approvalEmailStatus'] === 'sending' && strtotime((string)$team['approvalEmailUpdatedAt']) > time() - 300) {
            $pdo->rollBack();
            respond(['error' => 'Onay e-postaları şu anda gönderiliyor. Birkaç dakika sonra tekrar kontrol edin.'], 409);
        }
        $update = $pdo->prepare("UPDATE teams SET review_status = 'approved', reviewed_at = COALESCE(reviewed_at, UTC_TIMESTAMP()), approval_email_status = 'sending', approval_email_updated_at = UTC_TIMESTAMP() WHERE id = ?");
        $update->execute([$teamId]);
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }
    try {
        sendTeamApprovalEmails($team['name'], $people);
        $update = $pdo->prepare("UPDATE teams SET approval_email_status = 'sent', approval_email_updated_at = UTC_TIMESTAMP() WHERE id = ?");
        $update->execute([$teamId]);
        respond(['ok' => true, 'emailSent' => true, 'message' => 'Başvuru onaylandı; iki yarışmacıya onay e-postası gönderildi.']);
    } catch (Throwable $error) {
        error_log('Team approval email failed: ' . $error->getMessage());
        $update = $pdo->prepare("UPDATE teams SET approval_email_status = 'failed', approval_email_updated_at = UTC_TIMESTAMP() WHERE id = ?");
        $update->execute([$teamId]);
        respond(['ok' => true, 'emailSent' => false, 'message' => 'Başvuru onaylandı ancak e-posta gönderilemedi. Takım detayından yeniden deneyebilirsiniz.']);
    }
}

function handleDeleteTeam(int $teamId): never
{
    if (!sameOrigin()) respond(['error' => 'İstek kaynağı doğrulanamadı.'], 403);
    $pdo = db();
    $pdo->beginTransaction();
    try {
        lockAppState($pdo);
        if ($pdo->query('SELECT id FROM draws WHERE id = 1')->fetch()) {
            $pdo->rollBack();
            respond(['error' => 'Kura çekildikten sonra kayıtlar değiştirilemez.'], 409);
        }
        $deleteRegistrations = $pdo->prepare('DELETE FROM registrations WHERE team_id = ?');
        $deleteRegistrations->execute([$teamId]);
        $deleteTeam = $pdo->prepare('DELETE FROM teams WHERE id = ?');
        $deleteTeam->execute([$teamId]);
        if ($deleteTeam->rowCount() !== 1) {
            $pdo->rollBack();
            respond(['error' => 'Silinecek takım bulunamadı.'], 404);
        }
        $pdo->commit();
        respond(['ok' => true]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }
}

$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
try {
    if ($path === '/api/teams' && $method === 'GET') respond(stats());
    if ($path === '/api/draw' && $method === 'GET') {
        $row = db()->query('SELECT status, seed_hex, seed_hash, assignments_json, created_at, completed_at FROM draws WHERE id = 1')->fetch() ?: null;
        respond(['draw' => publicDraw($row)]);
    }
    if ($path === '/api/register' && $method === 'POST') handleRegister();
    if ($path === '/api/contact' && $method === 'POST') handleContact();
    if ($path === '/api/admin/request-code' && $method === 'POST') sendAdminLoginCode();
    if ($path === '/api/admin/login' && $method === 'POST') {
        if (!sameOrigin()) respond(['error' => 'İstek kaynağı doğrulanamadı.'], 403);
        startAdminSession();
        $code = trim((string)(requestBody()['code'] ?? ''));
        $expires = (int)($_SESSION['admin_code_expires'] ?? 0);
        $expected = (string)($_SESSION['admin_code_hash'] ?? '');
        if ($expected === '' || $expires < time()) {
            unset($_SESSION['admin_code_hash'], $_SESSION['admin_code_expires'], $_SESSION['admin_code_attempts']);
            respond(['error' => 'Kodun süresi doldu. Yeni bir giriş kodu isteyin.'], 401);
        }
        $_SESSION['admin_code_attempts'] = (int)($_SESSION['admin_code_attempts'] ?? 0) + 1;
        if ($_SESSION['admin_code_attempts'] > 5 || !preg_match('/^\d{6}$/', $code) || !hash_equals($expected, hash('sha256', $code))) {
            if ($_SESSION['admin_code_attempts'] >= 5) unset($_SESSION['admin_code_hash'], $_SESSION['admin_code_expires'], $_SESSION['admin_code_attempts']);
            respond(['error' => 'Giriş kodu geçersiz.'], 401);
        }
        session_regenerate_id(true);
        unset($_SESSION['admin_code_hash'], $_SESSION['admin_code_expires'], $_SESSION['admin_code_attempts']);
        $_SESSION['admin'] = true;
        $_SESSION['expires_at'] = time() + 15 * 60;
        $_SESSION['last_activity'] = time();
        respond(['ok' => true]);
    }
    if ($path === '/api/admin/logout' && $method === 'POST') {
        if (!sameOrigin()) respond(['error' => 'İstek kaynağı doğrulanamadı.'], 403);
        startAdminSession();
        destroyAdminSession();
        respond(['ok' => true]);
    }
    if (str_starts_with($path, '/api/admin/')) {
        requireAdmin();
        if ($path === '/api/admin/entries' && $method === 'GET') {
            $pdo = db();
            $entries = $pdo->query('SELECT t.id AS teamId, t.name AS teamName, t.review_status AS reviewStatus, COUNT(r.id) AS participantCount, DATE_FORMAT(MIN(r.created_at), "%Y-%m-%d %H:%i:%s") AS createdAt FROM teams t LEFT JOIN registrations r ON r.team_id = t.id GROUP BY t.id, t.name, t.review_status ORDER BY t.created_at DESC')->fetchAll();
            $overview = $pdo->query("SELECT COUNT(*) AS totalTeams, COALESCE(SUM(review_status = 'pending'), 0) AS pendingTeams, COALESCE(SUM(review_status = 'approved'), 0) AS approvedTeams, COALESCE(SUM(review_status = 'rejected'), 0) AS rejectedTeams FROM teams")->fetch();
            $overview['participants'] = (int)$pdo->query('SELECT COUNT(*) FROM registrations')->fetchColumn();
            $mealCounts = $pdo->query('SELECT meal_preference AS mealPreference, COUNT(*) AS count FROM registrations GROUP BY meal_preference')->fetchAll();
            respond(['entries' => $entries, 'overview' => $overview, 'mealCounts' => $mealCounts, 'emailConfigured' => emailSenderReady(), 'sessionExpiresAt' => (int)($_SESSION['expires_at'] ?? 0)]);
        }
        if ($path === '/api/admin/announcement-recipients' && $method === 'GET') {
            $recipients = db()->query('SELECT r.full_name AS fullName, r.email, t.name AS teamName FROM registrations r JOIN teams t ON t.id = r.team_id WHERE r.email_updates_accepted = 1 ORDER BY t.name, r.participant_number')->fetchAll();
            respond(['recipients' => $recipients]);
        }
        if ($method === 'GET' && preg_match('#^/api/admin/teams/(\d+)$#', $path, $match)) getAdminTeamDetails((int)$match[1]);
        if ($method === 'POST' && preg_match('#^/api/admin/teams/(\d+)/decision$#', $path, $match)) decideAdminTeam((int)$match[1]);
        if ($path === '/api/admin/announcements' && $method === 'POST') handleAnnouncement();
        if ($path === '/api/admin/draw' && $method === 'POST') handleDraw();
        if ($method === 'DELETE' && preg_match('#^/api/admin/teams/(\d+)$#', $path, $match)) handleDeleteTeam((int)$match[1]);
    }
    respond(['error' => 'İstenen uç nokta bulunamadı.'], 404);
} catch (Throwable $error) {
    error_log('API error: ' . $error->getMessage());
    respond(['error' => 'İşlem tamamlanamadı. Sunucu ayarlarını kontrol edin veya yeniden deneyin.'], 500);
}
