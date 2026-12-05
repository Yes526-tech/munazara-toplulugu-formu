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

    // Required for admin announcements: Resend API key + verified sender address.
    'RESEND_API_KEY' => '',
    // Optional: used only to sync opted-in registration contacts into a Resend segment.
    'RESEND_SEGMENT_ID' => '',
    'EMAIL_FROM' => 'Selçuk Üniversitesi Münazara Topluluğu <bildirim@duyuru.selcukmunazaratoplulugu.com.tr>',
    'EMAIL_REPLY_TO' => '',
];
