# BAÜN Oyun Geliştirme Kampı ve Game Jam Yönetim Platformu

Balıkesir Üniversitesi bünyesindeki kamp ve Game Jam etkinliklerinin başvurudan arşive kadar bütün süreçlerini yöneten web uygulaması.
İleri İnternet Programlama dönem projesi.

## Belgeler

- [Mimari ve teknoloji gerekçeleri](docs/mimari.md)
- [ER diyagramı ve bütünlük kısıtları](docs/er-diyagrami.md)
- [Yetki matrisi](docs/yetki-matrisi.md)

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

## Yol haritası

- [x] **Faz 1, temel:** veri modeli, oturum yönetimi, yetki matrisi, etkinlik yönetimi (oluşturma, kopyalama, durum geçişleri, sürümlü tema), denetim kaydı, hız sınırı
- [x] **Faz 2:** başvuru formu, e-posta doğrulama, transkript yükleme, değerlendirme ve sıralama, kabul, davet, e-posta kuyruğu
- [x] **Faz 3:** eğitim kampı (takvim, materyal, soru-cevap, değerlendirme), süreli QR ve manuel yoklama, devam oranı ve uyarılar, eğitmen ücretleri ve hakediş raporu
- [ ] **Faz 4:** yaratıcı girdiler, takım oluşturma, Game Jam, oyun teslimi, jüri, halkın favorisi
- [ ] **Faz 5:** bildirimler, sertifikalar, sponsor ve bütçe, medya, arşiv, raporlar
- [ ] **Faz 6:** uçtan uca testler, performans testi, canlıya alma (HTTPS), tehdit analizi ve test raporu
