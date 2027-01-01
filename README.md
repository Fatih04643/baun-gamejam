# BAÜN Oyun Geliştirme Kampı ve Game Jam Yönetim Platformu

Balıkesir Üniversitesi bünyesindeki kamp ve Game Jam etkinliklerinin başvurudan arşive kadar bütün süreçlerini yöneten web uygulaması.
İleri İnternet Programlama dönem projesi.

## Belgeler

- [Mimari ve teknoloji gerekçeleri](docs/mimari.md)
- [ER diyagramı ve bütünlük kısıtları](docs/er-diyagrami.md)
- [Yetki matrisi](docs/yetki-matrisi.md)
- [API](docs/api.md)
- [Tehdit analizi ve güvenlik](docs/tehdit-analizi.md)
- [Test raporu](docs/test-raporu.md) (ham ölçümler: [docs/test-raporlari/](docs/test-raporlari/))
- [Canlıya alma, yedekleme ve geri yükleme](docs/canliya-alma.md)
- [Bilinen sınırlılıklar](docs/bilinen-sinirliliklar.md)
- [Sürüm notları](CHANGELOG.md)

## Gereksinimler

- Node.js 22+ (geliştirmede 24 kullanıldı)
- Docker Desktop (yerel PostgreSQL için)

## Kurulum

```bash
npm install
cp .env.example .env          # değerleri doldurun
npm run db:up                 # PostgreSQL konteynerini başlatır
npm run db:migrate            # migrasyonları uygular ve Prisma istemcisini üretir
npm run db:seed               # sentetik demo verisi (3 örnek etkinlik, demo hesaplar)
npm run dev                   # http://localhost:3000
```

## Komutlar

| Komut | Açıklama |
|---|---|
| `npm run dev` | Geliştirme sunucusu |
| `npm run build` / `npm start` | Üretim derlemesi ve çalıştırma |
| `npm run typecheck` | TypeScript tip kontrolü |
| `npm run lint` | ESLint |
| `npm test` | Birim testleri (Vitest) |
| `npm run test:integration` | Entegrasyon testleri: gerçek PostgreSQL'de (`gamejam_test`) servis katmanı ve kabul testleri |
| `npm run test:e2e` | Uçtan uca testler (Playwright): üretim derlemesi, ayrı `gamejam_e2e` veritabanı, port 3100. İlk seferde `npx playwright install chromium` |
| `npm run test:perf` | Eşzamanlılık ve sorgu performansı ölçümleri → `docs/test-raporlari/` |
| `npm run test:load` | HTTP yük testi (önce `npx tsx tests/perf/serve.ts` ile üretim sunucusunu açın) |
| `npm run db:migrate` | Yeni migrasyon oluştur ve uygula (geliştirme) |
| `npm run db:deploy` | Migrasyonları uygula (üretim) |
| `npm run db:seed` | Demo verisi |
| `npm run db:studio` | Veritabanı tarayıcısı |

## Başvuru akışını yerelde denemek

1. `npm run dev` ile sunucuyu açın; arka plan işleri (e-posta kuyruğu, süresi dolan davetler) sunucuyla birlikte başlar.
2. *BAÜN Game Jam 2027 Bahar* sayfasında **Başvur**'a tıklayıp `@ogr.balikesir.edu.tr` uzantılı bir adres girin.
3. `SMTP_URL` tanımlı değilse e-postalar gönderilmez, `storage/mail/` altına metin dosyası olarak yazılır. Doğrulama, aktivasyon ve şifre sıfırlama bağlantıları bu dosyalardadır.
4. Organizatör olarak giriş yapıp **Panel → Yönet** ekranından başvuruları puanlayın, sıralamayı uygulayın ve sonuçları açıklayın.

## Eğitim kampını yerelde denemek

Seed betiği *BAÜN Game Jam 2026 Güz* etkinliğine yedi eğitim, beş katılımcı, geçmiş yoklamalar ve örnek hakedişler ekler. Eğitimlerden biri seed'in çalıştığı ana göre "şu an" sürer; QR yoklamayı bununla deneyebilirsiniz.

1. Organizatör olarak **Panel → Yönet → Eğitimler** ekranından eğitim ekleyin veya düzenleyin. Saat ya da konum değişirse katılımcılara ve görevlilere e-posta gider.
2. Eğitmen olarak **Panel → Eğitim kampı** ekranında eğitimi açın ve **Yoklama al**'a tıklayın. QR kodu varsayılan olarak 60 saniyede bir yenilenir.
3. Katılımcı telefonuyla QR'ı okutur, giriş yapar ve **Buradayım**'a basar. Süresi dolmuş kod ve ikinci yoklama reddedilir.
4. **Yönet → Devam** ekranı devam oranlarını gösterir ve koşulu karşılamayanlara uyarı gönderir. **Yönet → Eğitmen ücretleri** ekranında tarifeler, süre onayı, hakediş onayı ve ödeme yapılır; buradan CSV raporu indirilir.

## Game Jam'i yerelde denemek

Seed betiği *2026 Güz* etkinliğinde iki takım kurar, yaratıcı girdileri ve jüri kriterlerini ekler. Tema yarışma sabahına kadar gizlidir. 2026 Güz ve 2027 Bahar tarihleri seed'in ilk çalıştığı güne göre kaydırılır (`prisma/demo-dates.ts`); böylece biri hep eğitim aşamasında, diğeri başvuruya açık başlar. *2024* arşivinde üç yayınlanmış HTML5 oyun, jüri puanları, halk oyları ve açıklanmış sonuçlar vardır.

1. Herkese açık: **Etkinlik sayfası → Oyunlar ve sonuçlar**. Oyun sayfasında oyun tarayıcıda izole çalışır; oyun içindeki yazı "izole ✓" gösterir.
2. Katılımcı olarak **Panel → Game Jam**: yaratıcı girdiler, **Takımım** (profil, logo, görevler, devlog, destek) ve **Oyunumuz** (bilgiler, görseller, ZIP yükleme, sürüm kesinleştirme).
3. Organizatör olarak **Panel → Yönet → Takımlar** (ön izleme, yeniden üretme, uygulama, gerekçeli değişiklik), **Game Jam** (takvim, tema, süre uzatma, izleme, yayın) ve **Jüri ve sonuçlar** (kriterler, ödül kategorileri, eksik değerlendirme takibi, sonuç açıklama).
4. Jüri olarak **Panel → Game Jam → Jüri değerlendirmesi**: taslak kaydedin, gönderin. Gönderilen değerlendirme kilitlenir.

Teslim ve değerlendirmeyi tarih beklemeden denemek için **Game Jam** sekmesinde takvimi şimdiye göre ayarlayın. Üretimde oyun bağlantılarını imzalamak için `.env` içinde `APP_SECRET` tanımlanmalıdır.

## Faz 5'i yerelde denemek

Seed betiği *2026 Güz* etkinliğine sponsorlar, bütçe kayıtları, ekipman, çalışma alanları, ikram planı, organizatör görevleri ve duyurular ekler. *2024* arşivine herkese açık bir fotoğraf albümü ve belgeler (biri iptal edilmiş) ekler.

1. Herkese açık: **Arşiv** menüsünde yıla göre filtreleyin ve arayın. *2024* sayfasında istatistikler, tema, kazananlar, takımlar, ekip, fotoğraflar ve sponsorlar görünür. **Galeri** ve **Canlı duvar** (büyük ekran, 15 sn'de bir yenilenir) bağlantıları etkinlik sayfasındadır.
2. **Belge doğrulama:** `/belge` sayfasına bir belge numarası girin veya belgedeki QR kodu okutun. İptal edilen belge "GEÇERSİZ" görünür.
3. Organizatör olarak **Panel → Yönet**: **Duyurular** (rol hedefi, planlı yayın, hatırlatma ayarları), **Medya** (moderasyon, bildirimler, albümler), **Belgeler** (şablonlar, uygun adaylar, toplu düzenleme, iptal), **Bütçe** (sponsor, gelir/gider, eğitmen ücretleri ve ikram otomatik yansır), **Organizasyon** (ekipman, alan, ikram, görevler) ve **Raporlar** (grafikler, Excel/CSV/PDF, yıllar arası karşılaştırma).
4. Herhangi bir üye olarak üst menüdeki 🔔 bildirimleri, **Panel → Duyurular**, **Belgelerim** ve etkinlik kartındaki **Medya** (paylaşım, etiket, beğeni, yorum, bildirme).
5. Sistem yöneticisi **Panel → E-posta şablonları** ekranında metinleri `{{değişken}}` yer tutucularıyla değiştirebilir.

## Canlıya alma

Docker ve Caddy ile tek sunucuda, otomatik HTTPS ile çalışır:

```bash
cp .env.production.example .env.production   # değerleri doldurun
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

Ayrıntılar, yedekleme ve geri yükleme: [docs/canliya-alma.md](docs/canliya-alma.md).

## Demo hesaplar (yalnızca yerel/demo)

Seed betiği aşağıdaki hesapları oluşturur. Tüm hesapların şifresi `.env` içindeki `SEED_ADMIN_PASSWORD` değeridir.

| Rol | E-posta |
|---|---|
| Sistem yöneticisi | `SEED_ADMIN_EMAIL` |
| Organizatör | organizator@demo.balikesir.edu.tr |
| Eğitmen | egitmen@demo.balikesir.edu.tr |
| Yardımcı eğitmen | yardimci@demo.balikesir.edu.tr |
| Jüri | juri@demo.balikesir.edu.tr |
| Katılımcı (2026 Güz) | katilimci1@ogr.demo.balikesir.edu.tr … katilimci5@ogr.demo.balikesir.edu.tr |
| İkinci jüri (2024 arşiv) | juri2@demo.balikesir.edu.tr |
| Katılımcı (2024 arşiv) | arsiv1@ogr.demo.balikesir.edu.tr … arsiv6@ogr.demo.balikesir.edu.tr |

## Yol haritası

- [x] **Faz 1, temel:** veri modeli, oturum yönetimi, yetki matrisi, etkinlik yönetimi (oluşturma, kopyalama, durum geçişleri, sürümlü tema), denetim kaydı, hız sınırı
- [x] **Faz 2:** başvuru formu, e-posta doğrulama, transkript yükleme, değerlendirme ve sıralama, kabul, davet, e-posta kuyruğu
- [x] **Faz 3:** eğitim kampı (takvim, materyal, soru-cevap, değerlendirme), süreli QR ve manuel yoklama, devam oranı ve uyarılar, eğitmen ücretleri ve hakediş raporu
- [x] **Faz 4:** yaratıcı girdiler, takım oluşturma, Game Jam, oyun teslimi (sürümlü, izole HTML5 oynatma), jüri, halkın favorisi
- [x] **Faz 5:** duyuru ve bildirimler, hatırlatmalar, e-posta şablonları, medya ve canlı duvar, belgeler (QR doğrulama, iptal), sponsor, bütçe ve kaynaklar, arşiv, raporlar (Excel/CSV/PDF)
- [x] **Faz 6:** uçtan uca testler, ölçümlü performans testi, CSP ve bağımlılık denetimi, veri saklama, Docker + Caddy ile HTTPS canlıya alma, yedekleme, CI, tehdit analizi ve test raporu
