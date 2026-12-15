# Test raporu

Bu rapor platformun otomatik testlerini, kabul testlerinin karşılandığı yerleri ve ölçümlü performans sonuçlarını özetler. Tüm testler tekrarlanabilir: her biri kendi veritabanını sıfırdan kurar ve yalnızca sentetik veri kullanır. Ham sonuçlar `docs/test-raporlari/` altında JSON olarak durur.

**Ortam:** Windows 11, Node.js 24.15, PostgreSQL 17 (Docker), Chromium (Playwright 1.66). Rapor tarihi: 15 Aralık 2026.

## Özet

| Katman | Araç | Dosya | Test | Sonuç | Komut |
|---|---|---|---|---|---|
| Birim | Vitest | 10 | 113 | ✅ 113 geçti | `npm test` |
| Entegrasyon (gerçek PostgreSQL) | Vitest | 6 | 75 | ✅ 75 geçti | `npm run test:integration` |
| Uçtan uca (üretim derlemesi) | Playwright | 5 + kurulum | 35 | ✅ 35 geçti | `npm run test:e2e` |
| Eşzamanlılık ve sorgu performansı | Vitest | 1 | 3 | ✅ 3 geçti | `npm run test:perf` |
| HTTP yük testi | `tests/perf/http-load.ts` | — | 3557 istek | ✅ 0 hata | `npm run test:load` |
| Statik denetim | TypeScript, ESLint, `npm audit` | — | — | ✅ hata yok, 0 açık | `npm run typecheck`, `npm run lint`, `npm audit` |

Aynı adımlar GitHub Actions'ta her push ve PR'da çalışır (`.github/workflows/ci.yml`).

## Test katmanları

### Birim testleri (`tests/unit/`)

Veritabanına dokunmayan saf iş kuralları: yetki matrisi, puanlama ve ağırlık doğrulaması, seçim sıralaması, takım oluşturma algoritması (yetersiz tasarımcı durumu dahil), eğitim saati ve hakediş hesabı, dosya imzası denetimi, parola özeti, belge numarası, CSV/XLSX formül enjeksiyonu koruması ve CSP üretimi.

### Entegrasyon testleri (`tests/integration/`)

Servis katmanı gerçek bir PostgreSQL veritabanına (`gamejam_test`) karşı çalışır; her dosyadan önce şema sıfırlanır. Transaction, kilit, benzersiz indeks ve yetki kurallarının veritabanıyla birlikte doğru çalıştığını gösterir. Eşzamanlılık testleri istekleri gerçekten paralel gönderir (`Promise.all`).

### Uçtan uca testler (`tests/e2e/`)

Uygulama üretim modunda derlenip (`next build && next start`) ayrı bir veritabanında (`gamejam_e2e`) çalıştırılır; tarayıcı gerçek kullanıcı gibi tıklar ve yazar. Konsolda bir CSP ihlali görülürse test başarısız sayılır.

| Dosya | Kapsam |
|---|---|
| `mobil.spec.ts` | Pixel 7 ekranında tam başvuru: e-posta doğrulama bağlantısı → form → transkript yükleme → başvuru; aynı öğrenci numarasıyla ikinci başvurunun reddi |
| `herkese-acik.spec.ts` | Ana sayfadaki üç aşamadaki etkinlik, arşiv filtresi, HTML5 oyun izolasyonu (23), iptal edilen belge (22), güvenlik başlıkları, canlı duvar |
| `yetki.spec.ts` | Ziyaretçi, katılımcı (IDOR → 404) ve jüri sınırları; hatalı girişte genel hata mesajı |
| `duyuru-rapor.spec.ts` | Organizatör duyurusunun yalnızca hedef role bildirim olarak ulaşması; rapor ekranı ve CSV/Excel indirme |
| `erisilebilirlik.spec.ts` | 8 sayfada açık ve koyu temada axe-core taraması (ciddi/kritik ihlal yok); giriş formunun yalnızca klavyeyle kullanılması |

Sonuç: 35/35 geçti, süre 43 sn. Playwright her çalıştırmada makine tarafından okunur sonucu `test-results/e2e-sonuclari.json`, HTML raporu `playwright-report/` altına yazar (git dışında; CI bunları artefakt olarak saklar).

## Kritik kabul testleri (brief madde 26)

| No | Beklenen davranış | Otomatik test |
|---|---|---|
| 01 | Mükerrer başvuru engellenir | `integration/applications.test.ts`, `e2e/mobil.spec.ts`, `perf/concurrency.perf.ts` |
| 02 | Son kontenjan için iki eşzamanlı kabul kotayı aşmaz | `integration/acceptance.test.ts` |
| 03 | Önceki ret tanınır | `integration/applications.test.ts`, `unit/evaluation.test.ts` |
| 04 | E-posta hatasında kabul kaydı korunur ve tekrar gönderilir | `integration/acceptance.test.ts` |
| 05 | Geçici kimlik bilgisi yeniden kullanılamaz | `integration/acceptance.test.ts` |
| 06 | Başkasının transkriptine erişilemez | `integration/applications.test.ts`, `unit/permissions.test.ts`, `e2e/yetki.spec.ts` |
| 07 | Yetkisiz etkinliğe erişilemez | `integration/faz6.test.ts`, `e2e/yetki.spec.ts` |
| 08 | Süresi dolmuş QR reddedilir | `integration/training.test.ts` |
| 09 | Mükerrer yoklama reddedilir | `integration/training.test.ts` |
| 10 | Yetersiz tasarımcıda tutarsız takım üretilmez | `integration/jam.test.ts`, `unit/jam.test.ts` |
| 11 | Yarışma teması erken okunamaz | `integration/jam.test.ts`, `unit/jam.test.ts` |
| 12 | Ayrılan üyenin yetkileri güncellenir | `integration/jam.test.ts`, `unit/permissions.test.ts` |
| 13 | Süre sonrası teslim engellenir | `integration/jam.test.ts`, `unit/jam.test.ts` |
| 14 | Başka jürinin puanı değiştirilemez | `integration/jam.test.ts` |
| 15 | Hatalı ağırlıklar reddedilir | `integration/jam.test.ts`, `unit/jam.test.ts` |
| 16 | Onaylı hakediş korunur | `integration/training.test.ts` |
| 17 | Süre düzeltmesi denetlenir | `integration/training.test.ts` |
| 18 | Başka kişinin ücreti okunamaz | `integration/training.test.ts` |
| 19 | Zararlı / izinsiz dosya reddedilir | `integration/applications.test.ts`, `unit/files.test.ts` |
| 20 | Yeni görsel tema eskiyi etkilemez | `integration/faz6.test.ts` |
| 21 | GitHub kesintisinde sistem çalışır | `integration/applications.test.ts` |
| 22 | İptal edilen belge geçersizdir | `integration/faz5.test.ts`, `e2e/herkese-acik.spec.ts` |
| 23 | HTML5 oyun izoledir | `integration/jam.test.ts`, `e2e/herkese-acik.spec.ts` |
| 24 | Eşzamanlı oylar tutarlı kalır | `integration/jam.test.ts` |

24 kabul testinin tamamı otomatik testle karşılanır ve geçer. Test adlarında "kabul testi NN" ifadesi geçtiği için `grep -rn "kabul testi" tests` ile bulunabilirler.

## Ölçümlü performans testi

### Eşzamanlı başvuru ve sorgu performansı

`npm run test:perf` — servis katmanı, gerçek PostgreSQL, tek Node.js süreci. Ham veri: [`test-raporlari/performans-eszamanlilik.json`](test-raporlari/performans-eszamanlilik.json).

| Senaryo | İstek | Hata | p50 | p95 | p99 | Sonuç |
|---|---|---|---|---|---|---|
| 200 eşzamanlı başvuru (transkript doğrulama + depolama + transaction + denetim kaydı) | 200 | 0 | 887 ms | 1157 ms | 1179 ms | Hepsi kaydedildi, saniyede 169 başvuru |
| Aynı öğrenci numarasıyla 50 eşzamanlı başvuru | 50 | 49 (beklenen) | 215 ms | 259 ms | 265 ms | Yalnızca 1 başvuru kabul edildi; 49'u benzersiz kısıtla reddedildi |
| 1000 başvuruluk listede sayfalı arama / filtre / sıralama | 50 sorgu | 0 | 4 ms | 7,6 ms | 10,5 ms | İndeksler ve sunucu tarafı sayfalama etkili |

### HTTP yük testi

`npm run test:load` — üretim derlemesine (`next start`) karşı, 20 eşzamanlı sanal kullanıcı, 20 saniye, herkese açık sayfalar ve API'ler arasında dönüşümlü. Ham veri: [`test-raporlari/performans-http.json`](test-raporlari/performans-http.json).

| Toplam | Hata | Verim | p50 | p95 | p99 | En kötü |
|---|---|---|---|---|---|---|
| 3557 istek | 0 | 177,6 istek/sn | 106 ms | 206 ms | 238 ms | 360 ms |

| Hedef | p50 | p95 |
|---|---|---|
| `/` | 95 ms | 121 ms |
| `/arsiv`, `/arsiv?yil=2024` | 92 ms | 120 ms |
| `/etkinlik/baun-game-jam-2024` (tam etkinlik sayfası) | 187 ms | 234 ms |
| `/etkinlik/baun-game-jam-2024/oyunlar` | 184 ms | 229 ms |
| `/etkinlik/baun-game-jam-2024/galeri` | 125 ms | 159 ms |
| `/api/duvar/…` (canlı duvar) | 35 ms | 48 ms |
| `/api/health` | 25 ms | 36 ms |

**Yorum.** Ölçümler geliştirici dizüstü bilgisayarında, uygulama, veritabanı ve yük üreticisi aynı makinedeyken alındı; canlı sunucuda değerler farklı olacaktır. Bir Game Jam etkinliğinin beklenen yükü (birkaç yüz öğrenci, başvuru açılışında kısa bir yoğunluk) bu kapasitenin oldukça altındadır. En pahalı işlem eşzamanlı başvurudur; süresinin büyük kısmı transkript PDF'inin doğrulanması ve diske yazılmasıdır.

## Güvenlik testleri

| Kontrol | Nasıl doğrulandı |
|---|---|
| IDOR / yetki | Entegrasyon testleri (her modülde başka kullanıcının kaydı), E2E `yetki.spec.ts` |
| Dosya güvenliği | Sahte uzantılı dosya, JavaScript içeren PDF, yol geçişli ZIP, sınır aşan boyut |
| CSP ve güvenlik başlıkları | `unit/csp.test.ts`; E2E'de her istekte değişen nonce ve tüm sayfalarda sıfır CSP ihlali |
| Oyun izolasyonu | E2E: oyun iframe'i içinde çerez ve `localStorage` erişimi engellendi ("izole ✓") |
| Formül enjeksiyonu | `=`, `+`, `-`, `@`, sekme veya satır başı ile başlayan hücreler CSV ve XLSX'te etkisizleştirilir |
| Bağımlılık açıkları | `npm audit`: 0 açık (CI'da `high` seviyesinde başarısız olur) |
| Gizli bilgi | `.env` dosyaları git dışında; depoda yalnızca örnek şablonlar |

Ayrıntılı tehdit modeli: [tehdit-analizi.md](tehdit-analizi.md).

## Testleri yerelde çalıştırmak

```powershell
npm run db:up                 # PostgreSQL (Docker)
npm test                      # birim
npm run test:integration      # entegrasyon (gamejam_test veritabanını kendisi kurar)
npm run test:perf             # eşzamanlılık ve sorgu ölçümleri → docs/test-raporlari/
npx playwright install chromium
npm run test:e2e              # uçtan uca (üretim derlemesi, gamejam_e2e veritabanı, port 3100)
```

HTTP yük testi için önce üretim sunucusu başlatılır, sonra yük üretilir:

```powershell
npx tsx tests/perf/serve.ts   # ayrı bir terminalde
npm run test:load             # BASE_URL, CONCURRENCY, DURATION_S ile ayarlanabilir
```
