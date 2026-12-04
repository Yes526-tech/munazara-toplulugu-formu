<?php
return [
    'DB_HOST' => 'localhost',
    'DB_NAME' => 'replace_with_hosting_database_name',
    'DB_USER' => 'replace_with_hosting_database_user',
    'DB_PASSWORD' => 'replace_with_database_password',
    'DB_CHARSET' => 'utf8mb4',

    'ADMIN_EMAIL' => 'admin@example.com',
    // Generate a password hash with: php -r 'echo password_hash("your-long-password", PASSWORD_DEFAULT), PHP_EOL;'
    'ADMIN_PASSWORD_HASH' => 'replace_with_password_hash',

    // Optional until Resend and a verified sending domain are configured.
    'RESEND_API_KEY' => '',
    'RESEND_SEGMENT_ID' => '',
    'EMAIL_FROM' => 'Selçuk Üniversitesi Münazara Topluluğu <bildirim@duyuru.selcukmunazaratoplulugu.com.tr>',
    'EMAIL_REPLY_TO' => '',
];
