<?php
return [
    'DB_HOST' => 'localhost',
    'DB_NAME' => 'replace_with_hosting_database_name',
    'DB_USER' => 'replace_with_hosting_database_user',
    'DB_PASSWORD' => 'replace_with_database_password',
    'DB_CHARSET' => 'utf8mb4',

    // Private destination for one-time administrator login codes.
    'ADMIN_EMAIL' => 'admin@example.com',
    // Generate with PHP password_hash(); never store the plain password here.
    'ADMIN_PASSWORD_HASH' => '',
    // Separate receiving mailbox for the public support form.
    'SUPPORT_EMAIL' => 'support@example.com',

    // Optional until Resend and a verified sending domain are configured.
    'RESEND_API_KEY' => '',
    'RESEND_SEGMENT_ID' => '',
    'EMAIL_FROM' => 'Selçuk Üniversitesi Münazara Topluluğu <bildirim@duyuru.selcukmunazaratoplulugu.com.tr>',
    'EMAIL_REPLY_TO' => '',
];
