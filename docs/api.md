# API belgesi

Platform iki tür sunucu arayüzü kullanır:

1. **Server Action'lar**: formların gönderdiği tüm yazma işlemleri (başvuru, puanlama, teslim, yoklama vb.). Next.js bunları otomatik POST uç noktalarına çevirir; dışarıdan kullanılacak sabit bir REST sözleşmesi değildir. Her action yalnızca girdiyi toplar ve servis katmanını çağırır; yetki, doğrulama ve transaction servis katmanındadır.
2. **Route Handler'lar** (`src/app/api/**/route.ts`): dosya indirme, dışa aktarım, canlı duvar ve sağlık kontrolü gibi form dışı istekler. Bu belge bunları sözleşme olarak tanımlar.

Tüm istekler aynı yetki matrisinden geçer ([yetki-matrisi.md](yetki-matrisi.md)).

## Ortak kurallar

| Konu | Davranış |
|---|---|
| Kimlik doğrulama | Oturum çerezi (`HttpOnly`, `Secure`, `SameSite=Lax`). API anahtarı veya Bearer token yoktur. |
| CSRF | Route Handler'lar `Origin`/`Host` eşleşmesini denetler (`assertSameOrigin`); Server Action'lar Next.js'in yerleşik Origin denetimiyle korunur. |
| Yetkisiz erişim | Kaynağın varlığını sızdırmamak için çoğu uç nokta **404** döner (IDOR koruması). |
| Önbellek | Kişisel veri içeren yanıtlar `Cache-Control: private, no-store`. |
| İndirmeler | `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, `Cross-Origin-Resource-Policy: same-origin`; belgeler `attachment` olarak verilir, dosya tarayıcıda betik olarak çalışamaz. |
| Dışa aktarım | CSV ve XLSX hücreleri formül enjeksiyonuna karşı etkisizleştirilir; CSV UTF-8 BOM'ludur (Excel Türkçe karakterleri doğru açar). Her dışa aktarım denetim kaydına yazılır. |

### Hata biçimi

Route Handler'lar hata durumunda tek tip JSON döner; iç ayrıntı (yığın izi, SQL) yanıtta yer almaz.

```json
{ "error": { "code": "NOT_FOUND", "message": "Kayıt bulunamadı." } }
```

| `code` | HTTP | Anlam |
|---|---|---|
| `VALIDATION` | 400 | Girdi geçersiz; varsa `fieldErrors` alan bazlı mesajlar içerir |
| `UNAUTHENTICATED` | 401 | Oturum yok veya süresi dolmuş |
| `FORBIDDEN` | 403 | Yetki yok (kaynağı gizlemek gerekmeyen durumlarda) |
| `NOT_FOUND` | 404 | Kayıt yok **veya** erişim yetkisi yok |
| `CONFLICT` | 409 | İş kuralı çakışması (mükerrer kayıt, kapanmış süre, dolu kontenjan) |
| `RATE_LIMITED` | 429 | Hız sınırı aşıldı |
| `INTERNAL` | 500 | Beklenmeyen hata (ayrıntı yalnızca sunucu logunda) |

### Hız sınırları

PostgreSQL tabanlı sabit pencere sayaçlarıdır; birden fazla uygulama örneğinde de tutarlıdır.

| İşlem | Sınır |
|---|---|
| Giriş, parola sıfırlama | IP başına 20, e-posta başına 5 / 15 dk |
| Parola değiştirme | kullanıcı başına 5 / 15 dk |
| Başvuru doğrulama e-postası | e-posta başına 3, IP başına 20 / 15 dk |
| Başvuru gönderme | IP başına 20 / saat |
| Halk oylaması | IP başına 20, e-posta başına 5 / saat |
| QR yoklama | kullanıcı başına 20, IP başına 200 / 10 dk |

## Route Handler'lar

### `GET /api/health`

Sağlık kontrolü (Docker `HEALTHCHECK`, yük dengeleyici, izleme). Oturum gerekmez; veritabanına `SELECT 1` gönderir.

| Durum | Yanıt |
|---|---|
| 200 | `{ "status": "ok" }` |
| 503 | `{ "status": "degraded" }` (veritabanına ulaşılamıyor) |

### `GET /api/dosya/:id`

Korumalı dosya indirme. Dosyalar `public/` altında değil, uygulama dışındaki depodadır; her istekte dosyanın amacına göre yetki denetlenir.

| Dosya türü | Kim erişebilir | Sunum |
|---|---|---|
| Transkript | Yalnızca o etkinlikte `application.viewTranscript` izni olanlar (organizatör ve başvuru değerlendiricileri); her görüntüleme denetim kaydına yazılır | `attachment` |
| Eğitim materyali | O eğitimin katılımcıları, eğitmeni ve organizatörler | `attachment` |
| Takım logosu, oyun kapağı, ekran görüntüsü | Takım üyeleri, organizatör ve jüri; oyun yayınlandıktan sonra herkes | satır içi (yalnızca PNG/JPEG/WebP) |
| Oyun ZIP'i, takım dosyaları | Takım üyeleri, organizatör ve jüri | `attachment` |
| Paylaşım fotoğrafı, sponsor logosu | Herkese açıksa herkes; etkinliğe özelse yalnızca etkinlik üyeleri | satır içi; herkese açık olanlar 5 dk önbelleklenir |

Parametre: `id` (UUID; geçersizse 404). Hatalar: 401 (oturum gerektiren türlerde), 404.

### `GET /api/belge/:number/pdf`

Belge (sertifika) PDF'i. Yalnızca belgenin sahibi veya o etkinlikte belge yönetme yetkisi olan kişi indirebilir; **iptal edilmiş belge sahibine verilmez** (kabul testi 22). Belgenin geçerliliği herkese açık `/belge/:number` sayfasından doğrulanır (API değil, sayfa).

Hatalar: 401, 404.

### `GET /api/etkinlik/:id/basvurular.csv`

Etkinliğin başvuru listesi (CSV). İzin: `application.export` (organizatör). Hatalar: 401, 404.

### `GET /api/etkinlik/:id/hakedisler.csv`

Eğitmen ödeme ve maliyet raporu (CSV). İzin: `fee.manage` (organizatör). Hatalar: 401, 404.

### `GET /api/rapor/:eventId`

Etkinlik raporlarının dışa aktarımı. İzin: `report.view` (organizatör). Yetkisiz istek 404 alır.

| Sorgu parametresi | Değerler | Varsayılan |
|---|---|---|
| `tur` | `basvuru`, `egitim`, `hakedis`, `teslim`, `juri`, `butce`, `tumu` | `tumu` |
| `bicim` | `xlsx`, `csv`, `pdf` | `xlsx` |
| `kategori` | Başvuru raporunda kategori filtresi (`PROGRAMMER`, `DESIGNER`) | — |

Geçersiz değerler hata vermez, varsayılana döner. Raporlarda e-posta, öğrenci numarası, telefon ve not ortalaması bulunmaz.

```
GET /api/rapor/3f1c…/?tur=juri&bicim=pdf  →  200 application/pdf  (rapor-baun-game-jam-2024.pdf)
```

### `GET /api/rapor/karsilastirma`

Yıllar arası karşılaştırma (başvuru, kabul, devam, teslim, katılımcı sayıları). Organizatör yalnızca kendi etkinliklerini, sistem yöneticisi tüm etkinlikleri görür. Organizatör rolü olmayan kullanıcı 404 alır.

| Sorgu parametresi | Değerler | Varsayılan |
|---|---|---|
| `bicim` | `xlsx`, `csv`, `pdf` | `xlsx` |

### `GET /api/duvar/:slug`

Büyük ekran canlı paylaşım duvarının verisi. Oturum gerekmez; yalnızca **herkese açık ve görünür** fotoğraflar döner (gizlenmiş, moderasyon bekleyen veya etkinliğe özel içerik dönmez). `Cache-Control: public, max-age=10`.

| Sorgu parametresi | Açıklama |
|---|---|
| `since` | ISO 8601 zaman; yalnızca bu andan sonra eklenenler döner (sayfa 15 sn'de bir yeni fotoğrafları çeker) |

En fazla 30 öğe döner, en yeni önce.

### `GET /oyun-calistir/:token/*path`

HTML5 oyun dosyalarını izole biçimde sunar (kabul testi 23). Sayfadaki `<iframe sandbox="allow-scripts allow-pointer-lock">` (`allow-same-origin` yok) bu adresi kullanır.

- `token`: sürüm kimliği + bitiş zamanı + HMAC-SHA256 imzası; 4 saat geçerlidir. Süresi dolmuş veya değiştirilmiş token 404 alır.
- Oturum çerezi okunmaz ve kullanılmaz; yanıt `Content-Security-Policy: sandbox allow-scripts …` ile döner, bu nedenle oyun opak bir kökende çalışır ve sitenin çerezlerine, depolamasına ve API'lerine erişemez.
- Dosya yolu kullanıcıdan alınmaz; veritabanındaki (sürüm, yol) eşleşmesiyle bulunur. Yol geçişi mümkün değildir.

## Server Action'lar

Her action, aynı adlı servis fonksiyonunu çağırır; aşağıdaki tablo hangi ekranın hangi işlemleri yaptığını gösterir. Dönüş biçimi tek tiptir (`src/server/action.ts`): `{ ok: true, data }` veya `{ ok: false, error: { code, message, fieldErrors } }`. Hata kodları yukarıdaki tabloyla aynıdır.

| Dosya | İşlemler |
|---|---|
| `src/app/giris/actions.ts` | giriş, çıkış, hesap aktivasyonu, parola sıfırlama isteği ve sıfırlama, parola değiştirme |
| `src/app/etkinlik/[slug]/basvuru/actions.ts` | doğrulama e-postası isteme, başvuru gönderme, başvuruyu geri çekme |
| `src/app/basvuru/dogrula/actions.ts` | e-posta doğrulama |
| `src/app/panel/actions.ts` | etkinlik oluşturma, kopyalama, durum değiştirme; katılım davetine yanıt |
| `src/app/panel/etkinlik/[id]/actions.ts` | başvuru puanlama, not, manuel karar, sıralamayı yeniden hesaplama, seçimi uygulama, kararları yayınlama, yedek listeden davet, e-postayı yeniden deneme, değerlendirme kriterleri |
| `src/app/panel/egitim/actions.ts` | oturum, materyal, soru-cevap, geri bildirim, yoklama (QR üretme, QR ile giriş, elle işaretleme), uyarılar, eğitmen süre bildirimi, tarife, süre ve hakediş onayı, ödeme ve düzeltme |
| `src/app/panel/jam/actions.ts` | yaratıcı girdiler, takım oluşturma (önizleme ve uygulama), takım profili ve görevleri, geliştirme günlüğü, destek talepleri, oyun bilgisi ve görselleri, sürüm yükleme ve kesinleştirme, jüri değerlendirmesi, tema, oylama ve sonuçlar |
| `src/app/panel/_actions/notifications.ts` | bildirimi okundu yapma, duyurular, hatırlatma ayarları, e-posta şablonları |
| `src/app/panel/_actions/media.ts` | fotoğraf yükleme ve silme, beğeni, yorum, uygunsuz içerik bildirimi, moderasyon, albümler |
| `src/app/panel/_actions/certificates.ts` | belge şablonu, belge düzenleme ve iptal |
| `src/app/panel/_actions/organization.ts` | sponsor, bütçe, ekipman ve tahsis, çalışma alanı, ikram, organizatör görevleri |

Server Action istek gövdesi 21 MB ile sınırlıdır (`next.config.ts`); dosya türüne göre ayrıca daha küçük sınırlar uygulanır.
