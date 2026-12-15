# Tehdit analizi

Bu belge platformun korunan varlıklarını, güven sınırlarını, STRIDE yöntemiyle belirlenen tehditleri ve her tehdide karşı alınan önlemi listeler. Önlemlerin çoğu otomatik testle doğrulanır; ilgili test dosyası her satırda belirtilmiştir. Referanslar: OWASP ASVS 4.0 ve OWASP Cheat Sheet Series.

## Korunan varlıklar

| Varlık | Neden hassas | Nerede |
|---|---|---|
| Öğrenci kişisel verisi (ad, öğrenci no, telefon, e-posta, not ortalaması) | KVKK kapsamında kişisel veri | `Application`, `StudentProfile` |
| Transkript dosyaları | Akademik özel belge | `storage/` (uygulama dışı disk), `StoredFile` |
| Eğitmen ücretleri ve hakedişler | Mali ve kişisel veri | `Payout`, `FeeRate` |
| Jüri puanları, gizli tema | Yarışmanın adilliği | `JuryEvaluation`, `JamTheme` |
| Oturumlar ve tek kullanımlık bağlantılar | Hesap ele geçirme | `Session`, `AuthToken` (yalnızca SHA-256 özeti) |
| Belgeler (sertifikalar) | Sahtecilik | `Certificate` |
| Denetim kaydı | Hesap verebilirlik | `AuditLog` (yalnızca ekleme) |
| Gizli anahtarlar (`APP_SECRET`, SMTP, veritabanı) | Tüm sistemin güvenliği | Yalnızca ortam değişkenleri |

## Güven sınırları

```
 İnternet ──HTTPS──▶ Caddy (TLS, X-Forwarded-For'u yeniden yazar, gövde ≤ 25 MB)
                       │
                       ▼
              Next.js uygulaması ── proxy.ts (istek başına CSP nonce)
               │   Sunum: sayfalar, Server Action'lar, Route Handler'lar (yalnızca girdi toplar)
               │   Servis katmanı: YETKİ + doğrulama (zod) + transaction + denetim
               ▼
          PostgreSQL (yalnızca iç ağ)      Yerel disk: storage/ (public klasörü DEĞİL)
                                          
 Oyun dosyaları ──▶ /oyun-calistir/<imzalı token>/…  (CSP: sandbox, opak köken, çerez okunmaz)
 SMTP / GitHub API ──▶ dış servisler (kesintide uygulama çalışmaya devam eder)
```

Kullanıcıdan gelen her veri (form, URL, dosya, ZIP içeriği, e-posta bağlantısı, HTML5 oyun kodu) güvenilmez kabul edilir.

## STRIDE tehditleri ve önlemler

### S — Kimlik sahteciliği (Spoofing)

| Tehdit | Önlem | Doğrulama |
|---|---|---|
| Parola tahmini / kaba kuvvet | argon2id özeti; IP başına 20, e-posta başına 5 deneme / 15 dk (PostgreSQL tabanlı sayaç, çok örnekte tutarlı); hatalı girişte hangi alanın yanlış olduğu söylenmez | `tests/unit/password.test.ts`, `tests/e2e/yetki.spec.ts` |
| Oturum çalma | 256 bit rastgele token; veritabanında yalnızca özeti; çerez `HttpOnly`, `Secure` (üretim), `SameSite=Lax`; mutlak süre; çıkışta ve parola değişiminde iptal | `tests/integration/applications.test.ts` |
| Geçici şifre / aktivasyon bağlantısının tekrar kullanımı (kabul testi 05) | Tek kullanımlık, süreli `AuthToken`; kullanılınca `usedAt` atomik olarak işaretlenir; ilk girişte şifre değişimi zorunlu | `tests/integration/acceptance.test.ts` |
| Başka üniversiteden başvuru | Yalnızca izinli e-posta alan adları; e-posta doğrulaması; organizatör transkripti inceler | `tests/unit/applications.test.ts` |
| Başkası adına oy | Oy yalnızca e-postaya gelen tek kullanımlık bağlantıyla onaylanınca sayılır | `tests/integration/jam.test.ts` (kabul testi 24) |
| Sahte belge | Belge numarası 60 bit rastgele; herkese açık `/belge/<numara>` doğrulaması veritabanından okur | `tests/unit/faz5.test.ts`, `tests/e2e/herkese-acik.spec.ts` |

### T — Kurcalama (Tampering)

| Tehdit | Önlem | Doğrulama |
|---|---|---|
| SQL enjeksiyonu | Tüm sorgular Prisma ile parametreli; ham SQL yalnızca etiketli şablonla (`$queryRaw\`…\``) | kod incelemesi, `tests/integration/*` |
| Başka jürinin puanını değiştirme (kabul testi 14) | Değerlendiren kimliği oturumdan alınır; gönderilen değerlendirme kilitlenir | `tests/integration/jam.test.ts` |
| Onaylı hakedişin değiştirilmesi (16–17) | Tarife anlık görüntüsü; ödenmiş hakediş düzeltilemez; düzeltme gerekçe ister ve silinemez kayda yazılır | `tests/integration/training.test.ts` |
| Süre sonrası teslim (13) | Teslim penceresi transaction içinde `GameJam` satırı kilitlenerek denetlenir | `tests/integration/jam.test.ts` |
| Eşzamanlı isteklerle kota / benzersizlik ihlali (01–02, 24) | Kısmi benzersiz indeksler, `FOR UPDATE`, advisory lock | `tests/integration/*`, `tests/perf/concurrency.perf.ts` |
| CSRF | Server Action'lar Next.js Origin denetimi; Route Handler'lar `assertSameOrigin`; çerez `SameSite=Lax`; CSP `form-action 'self'` | `src/server/http.ts` |
| Yeni temanın geçmiş etkinliği bozması (20) | Tema sürümlüdür, eski sürüm değiştirilmez; arşivlenmiş etkinlik salt okunurdur | `tests/integration/faz6.test.ts` |
| İptal edilen belgenin kullanılması (22) | Durum veritabanında; doğrulama "GEÇERSİZ" gösterir; sahibine PDF verilmez | `tests/integration/faz5.test.ts`, E2E |

### R — İnkâr (Repudiation)

| Tehdit | Önlem |
|---|---|
| Kritik işlemi yapan kişinin inkâr etmesi | `AuditLog`: kabul/ret, puan, karar, rol değişikliği, yoklama düzeltmesi, hakediş, tema, sonuç açıklama, belge iptali, rapor dışa aktarımı, transkript görüntüleme. Kayıt iş işlemiyle aynı transaction'da yazılır; parola, token ve dosya içeriği metaveriye yazılmaz (`audit.ts` gizli alanları ayıklar). |
| Yoklama ve hakediş geçmişinin silinmesi | `AttendanceChange` ve `PayoutAdjustment` yalnızca ekleme yapılan tablolardır. |

### I — Bilgi sızması (Information disclosure)

| Tehdit | Önlem | Doğrulama |
|---|---|---|
| IDOR/BOLA: başkasının transkripti, hakedişi, takımı, belgesi (06–07, 18) | Her sorgu `eventId` ve sahiplikle kapsamlanır; yetkisiz istek **404** (kaydın varlığı da açığa çıkmaz) | `tests/integration/*`, `tests/e2e/yetki.spec.ts` |
| Gizli temanın erken okunması (11) | Tema ayrı tabloda; organizatör dışında sorgu `themeRevealAt <= now()` ile filtrelenir | `tests/integration/jam.test.ts` |
| Dosyaların doğrudan URL ile indirilmesi | Dosyalar `public/` altında değil; `/api/dosya/:id` her istekte amaca göre yetki denetler; özel belgeler `attachment` olarak verilir | `tests/integration/*` |
| Hata mesajlarında iç ayrıntı | Merkezi hata modeli (`AppError` → güvenli mesaj); beklenmeyen hatanın ayrıntısı yalnızca sunucu logunda | `src/server/errors.ts` |
| Loglarda gizli bilgi | Ortam değişkeni hatasında değer değil yalnızca ad yazılır; Caddy logundan `Cookie` ve `Authorization` silinir | `src/server/env.ts`, `deploy/Caddyfile` |
| Raporlarda ve arşivde kişisel veri | Raporlarda e-posta, öğrenci no, telefon, not ortalaması yok; arşiv yalnızca ad soyad ve herkese açık içerik gösterir | `tests/integration/faz5.test.ts`, E2E |
| Fotoğraflarda konum bilgisi | Yüklenen görseller WebP'ye yeniden kodlanır, EXIF/GPS silinir | `tests/integration/faz5.test.ts` |
| Gizli anahtarların depoya girmesi | `.env*` git dışında; yalnızca şablonlar (`.env.example`, `.env.production.example`) depoda; testler sentetik değerler kullanır | `.gitignore` |

### D — Hizmet engelleme (Denial of service)

| Tehdit | Önlem |
|---|---|
| Giriş, doğrulama e-postası, başvuru, oy, QR yoklama istek seli | PostgreSQL tabanlı hız sınırları (bkz. `docs/api.md`) |
| Büyük dosya / ZIP bombası | Boyut sınırları (Caddy 25 MB, Server Action 21 MB, dosya türüne göre ayrı sınırlar); ZIP'te dosya sayısı, toplam açılmış boyut ve tek dosya sınırı; görsellerde 40 MP piksel sınırı |
| SMTP veya GitHub kesintisi (21) | E-posta outbox tablosuna yazılır, işçi tekrar dener; GitHub bilgisi isteğe bağlıdır, kesintide sayfa çalışır |
| Uzun işlemlerin istekleri bekletmesi | E-posta, hatırlatma, planlı duyuru ve veri saklama işleri arka planda; aynı iş iki kez çalışmaz |
| Pahalı listeleme sorguları | Sunucu tarafı sayfalama, filtre ve indeksler; 1000 başvuruda liste p95 = 8 ms (`docs/test-raporu.md`) |

### E — Yetki yükseltme (Elevation of privilege)

| Tehdit | Önlem | Doğrulama |
|---|---|---|
| Katılımcının organizatör işlemi yapması | Yetki matrisi servis katmanında; her işlem hangi yoldan çağrılırsa çağrılsın aynı denetimden geçer | `tests/unit/permissions.test.ts`, `tests/unit/faz5.test.ts` |
| Bir etkinliğin organizatörünün başka etkinliği yönetmesi (07) | Roller etkinlik bazlıdır | `tests/integration/faz6.test.ts` |
| Ayrılan üyenin yetkisinin sürmesi (12) | Roller her istekte veritabanından yüklenir; pasif üyelik yetki vermez | `tests/integration/jam.test.ts` |
| XSS ile oturum içinde işlem | React çıktı kaçışı; `dangerouslySetInnerHTML` kullanılmaz; e-postalar düz metin; **CSP**: betikler yalnızca istek başına nonce ile (`'strict-dynamic'`), `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'` | `tests/unit/csp.test.ts`, E2E (CSP ihlali sayılır) |
| HTML5 oyunun site oturumuna erişmesi (23) | Oyun ayrı yoldan, HMAC imzalı kısa ömürlü token ile; `CSP: sandbox allow-scripts` (opak köken), iframe `sandbox` (`allow-same-origin` yok); oturum çerezi okunmaz | `tests/integration/jam.test.ts`, `tests/e2e/herkese-acik.spec.ts` |
| Zararlı dosya (19) | İçerik imzası (magic bytes) denetimi; JavaScript içeren PDF reddedilir; ZIP'te yol geçişi (`../`, mutlak yol), gizli dosyalar ve izin verilmeyen uzantılar reddedilir; dosya adı yerine rastgele depolama anahtarı | `tests/integration/applications.test.ts`, `tests/integration/jam.test.ts` |
| Bağımlılık açığı | `npm audit` CI'da `high` seviyesinde başarısız olur; `effect` paketi düzeltilmiş sürüme zorlandı | `.github/workflows/ci.yml` |
| Konteyner kaçışı / ayrıcalık | Uygulama root olmayan `app` kullanıcısıyla çalışır; veritabanı dışarıya port açmaz | `Dockerfile`, `docker-compose.prod.yml` |

## Güvenlik başlıkları

| Başlık | Değer |
|---|---|
| `Content-Security-Policy` | `default-src 'self'; script-src 'self' 'nonce-…' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests` |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload` (üretim) |
| `X-Frame-Options` | `DENY` (oyun dosyaları `SAMEORIGIN`) |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(self), microphone=(), geolocation=()` |
| `Cross-Origin-Opener-Policy` | `same-origin` |

`style-src 'unsafe-inline'`: etkinlik temasının renkleri `style` özniteliğiyle uygulandığı için gereklidir. Stil enjeksiyonu betik çalıştıramaz; kabul edilen bir risktir.

## Veri saklama ve silme

Arka plan işi (`src/server/retention.ts`, 6 saatte bir) yalnızca işlevini yitirmiş verileri siler:

| Veri | Saklama süresi |
|---|---|
| Süresi dolmuş veya iptal edilmiş oturumlar (IP, tarayıcı bilgisi) | 30 gün |
| Kullanılmış / süresi dolmuş tek kullanımlık bağlantılar | 7 gün |
| Gönderilmiş e-postaların metni | 90 gün (başarısız olanlar 180 gün) |
| Okunmuş bildirimler | 180 gün |
| Doğrulanmamış halk oyu kayıtları | süresi dolunca |
| Hız sınırı sayaçları | pencere bitince |

Başvuru, yoklama, puan, hakediş, belge ve denetim kayıtları etkinlik geçmişinin bütünlüğü için korunur. Kişisel veri silme talebi ve geçmiş etkinliklerin transkriptlerinin imhası şu an sistem yöneticisinin elle yürüttüğü bir işlemdir (bkz. `docs/bilinen-sinirliliklar.md`). Geliştirme ve testlerde yalnızca sentetik veri kullanılır.

## Kalan riskler

- Tek uygulama örneği ve yerel disk: disk arızasına karşı tek önlem düzenli yedektir (`docs/canliya-alma.md`).
- İki adımlı doğrulama (2FA) yok; yönetici hesapları için önerilir.
- E-posta teslim edilebilirliği (SPF/DKIM) barındırma ortamına bağlıdır.
- Kötü amaçlı yazılım taraması (antivirüs) yok; dosya türü ve içerik imzası denetimi var, oyunlar yalnızca izole tarayıcı ortamında çalışır.
