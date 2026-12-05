# Selçuk Üniversitesi Münazara Topluluğu kayıt formu

Uygulama Turkticaret Linux Web Hosting üzerinde PHP ve MySQL ile çalışır. Ön yüz dosyaları `public/` içindedir; `public/api/index.php` başvuru, admin ve kura API'sini sunar. E-posta gönderimi isteğe bağlı olarak Resend üzerinden yapılır.

## Turkticaret hosting kurulumu

Gerekenler: PHP 8.1 veya üzeri, PDO MySQL, cURL, mbstring ve Apache/LiteSpeed `mod_rewrite`.

1. Hosting panelinden bir MySQL veritabanı ve veritabanı kullanıcısı oluşturup kullanıcıyı veritabanına yetkilendirin.
2. İlk kurulumda `database/schema.mysql.sql` dosyasını aktarın. Mevcut veritabanında kayıtları silmeden sırasıyla `database/migrations/0004_registration_profile_fields.sql` ve `database/migrations/0005_team_review_status.sql` dosyalarını çalıştırın. İkinci geçiş admin inceleme durumunu ve onay e-postası gönderim durumunu ekler; MariaDB'de güvenle yeniden çalıştırılabilir.
3. `app-config.example.php` dosyasını `app-config.php` adıyla kopyalayın; veritabanı bağlantısını, özel `ADMIN_EMAIL` alıcı adresini ve `ADMIN_PASSWORD_HASH` değerini düzenleyin. Yönetici önce parolasını doğrular, ardından giriş kodu bu adrese gider. Parola hash'ini `php -r 'echo password_hash("BURAYA_GECICI_OLARAK_YAZ", PASSWORD_DEFAULT), PHP_EOL;'` komutuyla oluşturun; gerçek parolayı terminal geçmişine yazmayın. `SUPPORT_EMAIL` ise ana sayfa destek formunun alıcı posta kutusudur. İki adres de arayüzde/API yanıtlarında gösterilmez.

4. `app-config.php` dosyasını mümkünse web kök dizininin bir üstünde tutun. Web kökü içine koymanız gerekirse `.htaccess` doğrudan erişimi engeller.
5. `public/` klasörünün **içeriğini** hosting'in web köküne (`public_html`, `httpdocs` veya panelde gösterilen dizin) yükleyin. `.htaccess` dahil tüm dosyaları aktarın. `admin.selcukmunazaratoplulugu.com.tr` panelini kullanacaksanız subdomain'i aynı web köküne yönlendirin.
6. Alan adı için Turkticaret nameserver'larını (`ns1.turkticaret.net`, `ns2.turkticaret.net`, `ns3.turkticaret.net`) seçin. DNS yayıldığında A kaydının `31.186.11.43`, `www` kaydının kök alan adına CNAME olduğunu doğrulayın. Panelden ücretsiz SSL'i etkinleştirip siteyi HTTPS üzerinden açın.

Yerelde çalıştırmak için PHP ve MySQL ayarlarını yaptıktan sonra:

```sh
php -S 127.0.0.1:8000 -t public public/router.php
```

Başvuru formu `http://127.0.0.1:8000` adresindedir. Yönetici paneli `admin.selcukmunazaratoplulugu.com.tr` alt alan adında sunulur.

## E-posta bildirimleri

E-posta gönderimi Resend üzerinden yapılır. Bu ayarlar isteğe bağlıdır; ayarlanana kadar başvurular veritabanına kaydedilir ancak e-posta gönderilmez.

1. Resend'de `duyuru.selcukmunazaratoplulugu.com.tr` alan adını gönderici olarak doğrulayın.
2. Resend'in verdiği TXT/CNAME kayıtlarını Turkticaret DNS panelinde ekleyin. Resend kayıtları doğrulanınca `app-config.php` içine `RESEND_API_KEY`, `RESEND_SEGMENT_ID` ve `EMAIL_FROM` değerlerini girin.
3. İsterseniz `EMAIL_REPLY_TO` alanına yanıtların ulaşacağı mevcut posta kutusunu yazın.

Başvuru inceleme bildirimi iki yarışmacıya ayrı ayrı gider; admin onayı verildiğinde her ikisine ayrıca onay e-postası gönderilir. Ana sayfa iletişim formu mesajlarını `SUPPORT_EMAIL` adresine iletir. Yönetici girişinde `ADMIN_EMAIL` adresine 10 dakika geçerli tek kullanımlık kod gönderilir. Yönetici panelinden yalnızca e-posta duyurularına izin veren kişilere anlık veya planlı bilgilendirme gönderilebilir. Resend'in ücretsiz hesap sınırları zaman içinde değişebileceğinden güncel kotayı Resend panelinden izleyin.

## Güvenlik ve veri

- `app-config.php` gizli bilgiler içerir; Git'e eklemeyin ve web kökünün dışında saklayın.
- Admin şifresi yapılandırmada düz metin olarak tutulmaz, `password_hash()` ile oluşturulan özet kullanılır.
- Yarışmacı kayıtları MySQL'de saklanır; iki kişi tek işlemde kaydedilir. Kura çekilince yeni kayıt ve takım silme kapatılır.
- Yarışmacıların ayrıntılı form bilgileri yalnızca oturum açmış yöneticilere sunulur. Başvurular onay bekliyor, onaylandı veya reddedildi durumunda tutulur. Kura yalnızca onaylanan tamamlanmış takımları kullanır. Onayda takımdaki iki yarışmacıya ayrı e-posta gönderilir; gönderim başarısız olursa admin panelinden yeniden denenebilir.
- Kura en az dört onaylanmış ve tamamlanmış takım olduğunda, takım sayısı da dördün katıysa açılır. Her takım bir kez, her müsabakaya dört takım gelecek şekilde kriptografik tohumla dağıtılır.
- KVKK metni yayına alınmadan önce gerçek veri sorumlusu, hukuki sebep, aktarım, saklama süresi ve başvuru bilgileriyle tamamlanmalıdır.

## Dosyalar

- `public/`: Form, stiller, görseller, URL yönlendirmeleri ve PHP API.
- `database/schema.mysql.sql`: MySQL tabloları ve kilit satırı.
- `database/migrations/`: Kayıtlı verileri silmeden mevcut veritabanı yapısını genişleten SQL geçişleri.
- `app-config.example.php`: Hosting ve e-posta ayarı örneği.
