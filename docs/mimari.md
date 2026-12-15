# Mimari

## Teknoloji seçimleri ve gerekçeleri

| Katman | Seçim | Gerekçe |
|---|---|---|
| Uygulama | **Next.js 16 (App Router) + TypeScript (strict)** | Arayüz ve sunucu tek projede, tek dil. Server Components hassas veriyi istemciye göndermeden sayfa üretir. Server Actions'ta yerleşik CSRF (Origin) kontrolü var. |
| Veritabanı | **PostgreSQL 17** | İlişkisel bütünlük, transaction, satır kilidi (`FOR UPDATE`), `timestamptz`, JSON alanları. |
| ORM | **Prisma 7** (`@prisma/adapter-pg`) | Tip güvenli sorgular, parametreli SQL (SQL injection'a kapalı), sürümlü migrasyonlar. |
| Doğrulama | **zod 4** | Aynı şema hem sunucu doğrulamasında hem tip üretiminde kullanılıyor. |
| Parola | **argon2id** (`@node-rs/argon2`) | OWASP'ın önerdiği algoritma ve parametreler. |
| Test | **Vitest** (birim, entegrasyon, performans), **Playwright** + axe-core (uçtan uca, erişilebilirlik) | Vitest hızlı ve TypeScript'i doğrudan çalıştırıyor; Playwright gerçek tarayıcıda masaüstü ve mobil ekranı test ediyor. |
| Stil | **Tailwind CSS 4** | Tasarım belirteçleri CSS değişkeni olarak tanımlı; etkinlik teması bu değişkenleri ezerek uygulanıyor. |
| Görsel ve belge | **sharp**, **pdf-lib**, **qrcode** | Yüklenen fotoğraflar EXIF silinerek WebP'ye dönüştürülüyor; belgeler ve raporlar sunucuda PDF olarak, gömülü yazı tipiyle üretiliyor. |
| Canlıya alma | **Docker**, **Caddy** | Tek komutla aynı ortam; Caddy Let's Encrypt sertifikasını otomatik alıp yeniliyor. Kalıcı disk gerektiği için sunucusuz platform yerine Linux sunucu seçildi. |

## Katmanlar

```
src/
├─ app/                    ← SUNUM: sayfalar, formlar, Server Action'lar (yalnızca girdi toplar ve servisi çağırır)
│  ├─ giris/, hesap/, panel/, etkinlik/[slug]/
│  └─ api/                 ← Route Handler'lar (route() sarmalayıcısıyla)
├─ proxy.ts                ← her sayfa isteğinde CSP nonce'u üretir (Next.js 16'da middleware yerine)
├─ components/             ← tekrar kullanılabilir arayüz bileşenleri
├─ lib/                    ← istemci ve sunucuda ortak saf yardımcılar
├─ server/
│  ├─ env.ts               ← ortam değişkenleri (zod ile doğrulanır)
│  ├─ db.ts                ← Prisma istemcisi (tek bağlantı havuzu)
│  ├─ errors.ts            ← merkezi hata modeli (AppError → güvenli yanıt)
│  ├─ action.ts, http.ts   ← Server Action ve Route Handler sarmalayıcıları
│  ├─ audit.ts             ← denetim kaydı (gizli alanlar ayıklanır)
│  ├─ rate-limit.ts        ← PostgreSQL tabanlı hız sınırı
│  ├─ storage.ts           ← dosya deposu (uygulama dışı disk; tek arayüz)
│  ├─ jobs.ts, retention.ts ← arka plan işleri ve veri saklama politikası
│  ├─ auth/                ← parola, oturum, token, YETKİ MATRİSİ, guard'lar
│  └─ modules/<modül>/
│     ├─ *.schemas.ts      ← girdi şemaları (zod)
│     ├─ *.rules.ts        ← saf iş kuralları (birim test edilir)
│     ├─ *.repository.ts   ← VERİ ERİŞİMİ: yalnızca sorgu
│     └─ *.service.ts      ← İŞ MANTIĞI: yetki + kural + transaction + denetim
└─ generated/prisma/       ← üretilen istemci (git'e girmez)
```

**Kural:** Sunum katmanı veritabanına doğrudan erişmez. Yetki kontrolü servis katmanında yapılır. Böylece bir işlem hangi yoldan çağrılırsa çağrılsın (form, API, ileride mobil) kontrol atlanamaz.

## İstek akışı (örnek: etkinliği yayınlama)

1. `StatusButton` (istemci) kritik işlem onayı ister ve Server Action'ı çağırır.
2. `changeEventStatusAction`, `requireSession()` ile oturumu doğrular ve `getActor()` ile rolleri yükler.
3. `changeEventStatus(actor, eventId, input)` sırasıyla şunları yapar:
   1. Yetkiyi kontrol eder (`event.changeStatus`).
   2. Girdiyi zod ile doğrular.
   3. Transaction açar ve etkinlik satırını `FOR UPDATE` ile kilitler.
   4. Durum makinesi kuralını uygular (`events.rules.ts`).
   5. Etkinliği günceller ve denetim kaydını aynı transaction içinde yazar.
4. Herhangi bir adımda `AppError` oluşursa `runAction` bunu kullanıcı dostu bir mesaja çevirir. Beklenmeyen hatanın ayrıntısı yalnızca sunucu loguna gider.

## Kritik tasarım kararları

- **Hesapsız başvuru:** Şartname, hesabın *kabulden sonra* otomatik açılmasını istiyor. Bu yüzden başvuru sahibi, üniversite e-postasına gönderilen süreli ve tek kullanımlık bağlantıyla (`AuthToken`, `APPLICATION_ACCESS`) başvurusunu görür ve günceller. OBS entegrasyonu varsayılmaz: öğrencilik durumu e-posta alan adı, e-posta doğrulaması ve organizatörün transkripti incelemesiyle doğrulanır.
- **Sürümlü kayıtlar:** Tema (ve ileride onaylı hakediş, kesinleşmiş oyun sürümü, onaylı jüri puanı) güncellenmez; yeni satır eklenir. Böylece geçmiş etkinlikler yeni değişikliklerden etkilenmez.
- **Transactional outbox:** E-posta, iş kaydıyla aynı transaction içinde `EmailOutbox` tablosuna yazılır ve ayrı bir işçi gönderir. SMTP kesintisi işlemi geri almaz, uzun süren gönderim de isteği bekletmez.
- **Hız sınırı veritabanında:** Ek bir Redis gerektirmeden, birden fazla uygulama örneğinde tutarlı çalışır.
- **Yapılandırma:** İlişkisel bütünlük gerektiren ayarlar (kontenjan, kriter ağırlıkları, form alanları) tablolarda tutulur. Küçük ayarlar ise zod ile doğrulanan `Event.settings` JSON alanında durur ve okunurken varsayılanlarla doldurulur.

## Ortamlar

| Ortam | Veritabanı | Not |
|---|---|---|
| Geliştirme | `docker compose up -d db` (yerel PostgreSQL) | `.env`, sentetik seed verisi |
| Test | `gamejam_test` (entegrasyon, performans), `gamejam_e2e` (uçtan uca) | Her çalıştırmada sıfırlanır; uçtan uca testler üretim derlemesine karşı çalışır |
| Üretim | Docker birimindeki PostgreSQL (dışarıya kapalı) | Açılışta `prisma migrate deploy`; gizli bilgiler yalnızca `.env.production` dosyasında (depoya girmez). Ayrıntılar: [canliya-alma.md](canliya-alma.md) |

## Üretim topolojisi

```
İnternet ──HTTPS──▶ Caddy (TLS, HTTP/3, sıkıştırma) ──▶ app (Next.js, root olmayan kullanıcı) ──▶ db (PostgreSQL)
                                                         └─▶ storage birimi (yüklenen dosyalar)
```

Güvenlik önlemlerinin tamamı [tehdit-analizi.md](tehdit-analizi.md) dosyasındadır.
