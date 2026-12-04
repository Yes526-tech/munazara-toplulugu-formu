# Selçuk Üniversitesi Münazara Topluluğu kayıt formu

Her takım başvurusu tek formda tamamlanır: takım adı bir kez girilir, iki yarışmacının kişisel bilgileri aynı anda gönderilir. Katılımcı sayısı için sabit bir üst sınır yoktur.

Yönetici panelindeki kura en az dört tamamlanmış takım olduğunda ve kayıtlı takım sayısı dördün katına ulaştığında açılır. Kriptografik tohumla çalışan Fisher–Yates karıştırması her takımı bir kez, her müsabakada dört takım olacak şekilde dağıtır. Böylece müsabaka sayısı katılımcı takım sayısına göre belirlenir. Sonuçlar ve doğrulama tohumu gösterilir. Kura bir kez çekilir; çekimden sonra kayıtlar değiştirilemez.

## Yerel geliştirme

Gereksinim: Node.js ve npm.

```sh
npm install
```

Proje kökünde `.dev.vars` dosyası oluşturup aşağıdaki değişkenleri ekleyin. `ADMIN_EMAIL` yönetici girişinde kullanılır. Bu dosyayı Git'e göndermeyin.

```text
ADMIN_EMAIL=yonetici@ornek.com
ADMIN_PASSWORD=en-az-16-karakterlik-yonetici-parolasi
SESSION_SECRET=en-az-32-karakterlik-rastgele-oturum-anahtari
```

`npm run dev` yerel D1 migration’larını uygular ve Wrangler’ı başlatır. Başvuru formu `http://localhost:8787`, yönetici paneli `http://localhost:8787/yonetici` adresinde açılır. Migration’ı ayrı çalıştırmanız gerekirse:

```sh
npm run db:migrate:local
```

## Cloudflare Workers yayını

1. `npx wrangler login` çalıştırın.
2. `npm run db:create` ile D1 veritabanı oluşturun. Çıktıdaki `database_id` değerini `wrangler.jsonc` dosyasındaki `d1_databases[0].database_id` alanına yazın.
3. `npm run db:migrate:remote` ile tabloları ve kuralları üretim veritabanına uygulayın.
4. Yönetici e-postasını, parolasını ve oturum anahtarını Cloudflare Worker secret olarak ekleyin:

   ```sh
   npx wrangler secret put ADMIN_EMAIL
   npx wrangler secret put ADMIN_PASSWORD
   npx wrangler secret put SESSION_SECRET
   ```

5. `npm run deploy` ile yayınlayın. Domain’i Cloudflare Workers ayarlarından bağlayın.
6. Yayın öncesi KVKK taslağını gerçek veri sorumlusu, hukuki sebep, saklama süresi, aktarım ve başvuru bilgileriyle tamamlayın.

## Dosyalar

- `public/`: Form, responsive stil, iki logo ve kura sonuç ekranı.
- `src/index.js`: Worker API, kayıt doğrulaması, yönetici oturumu ve tek seferlik kura.
- `migrations/`: D1 tabloları, dinamik takım kayıtları ve kura kilitleri.
- `wrangler.jsonc`: Worker, statik varlıklar ve D1 bağlantısı.
