# Sürüm notları

Biçim [Keep a Changelog](https://keepachangelog.com/tr/1.1.0/) yaklaşımını izler. Her faz `feature/*` dalında geliştirildi ve `main`'e pull request ile birleştirildi.

## [Yayınlanmadı]

- Örnek etkinliklerin (2026 Güz, 2027 Bahar) tarihleri artık örnek verinin ilk yüklendiği güne göre hesaplanır; demo ne zaman kurulursa kurulsun bir etkinlik eğitim aşamasında, biri başvuruya açık başlar.
- Dockerfile'dan `VOLUME` satırı kaldırıldı; birim barındırma ortamında bağlanır. Railway kurulum adımları `docs/canliya-alma.md` dosyasına eklendi.
- Güvenlik: Prisma CLI üzerinden gelen `mysql2` (yüksek önem) ve `minimatch` açıkları düzeltilmiş sürümlerle kapatıldı; `npm audit` 0 açık.
- Konteyner root olarak başlatılırsa (Railway) açılış betiği yalnızca depolama klasörünün sahipliğini düzeltir ve uygulamayı yetkisiz kullanıcıyla çalıştırır; CI her değişiklikte imajı derleyip bu koşullarda dener.

## [1.0.0] — 2026-12-15 · Faz 6: kalite, güvenlik ve canlıya alma

### Eklendi
- Playwright ile uçtan uca testler (35 test): mobil başvuru akışı, yetki ve IDOR sınırları, duyurunun bildirim olarak ulaşması, rapor indirme, belge doğrulama, HTML5 oyun izolasyonu, güvenlik başlıkları; axe-core ile açık ve koyu temada erişilebilirlik taraması. Testler üretim derlemesinde ve ayrı bir veritabanında çalışır.
- Ölçümlü performans testleri: 200 eşzamanlı başvuru, 50 eşzamanlı mükerrer başvuru, 1000 kayıtlık listede sorgu ve HTTP yük testi; sonuçlar `docs/test-raporlari/` altında JSON olarak.
- Kabul testi 07 (başka etkinliği yönetememe) ve 20 (yeni temanın eskisini etkilememesi) için entegrasyon testleri; 24 kabul testinin tamamı otomatik testle karşılanıyor.
- İstek başına nonce'lu Content-Security-Policy (`src/proxy.ts`).
- Veri saklama işi: süresi dolmuş oturumlar, kullanılmış bağlantılar, eski e-posta metinleri ve okunmuş bildirimler 6 saatte bir silinir.
- Canlıya alma: Dockerfile (root olmayan kullanıcı, sağlık kontrolü), `docker-compose.prod.yml` (PostgreSQL + uygulama + Caddy ile otomatik HTTPS), yedekleme ve geri yükleme betikleri.
- GitHub Actions CI: tip kontrolü, lint, birim, entegrasyon, performans ve uçtan uca testler, `npm audit`.
- Belgeler: tehdit analizi, test raporu, API, canlıya alma ve yedekleme kılavuzu, bilinen sınırlılıklar, sürüm notları.
- 2024 arşivindeki üç örnek oyun artık türlerine uygun, birbirinden farklı mekaniklere sahip (beceri, bulmaca, aksiyon).

### Değişti
- Rapor API'si yetkisiz kullanıcıya 403 yerine 404 döner (panel sayfalarıyla tutarlı, uç noktanın varlığı sızmaz).

### Düzeltildi
- Koyu temada etkinlik sayfasındaki takım ve program başlıklarının kontrastı yetersizdi.

### Güvenlik
- `effect` bağımlılığındaki yüksek önem dereceli açık (Prisma CLI üzerinden) düzeltilmiş sürüme zorlandı; `npm audit` 0 açık.

## [0.5.0] — 2026-12-14 · Faz 5: iletişim, medya, belgeler ve raporlar

- Duyurular (rol hedefli, planlı), uygulama içi bildirimler, otomatik hatırlatmalar, düzenlenebilir e-posta şablonları.
- Medya: fotoğraf paylaşımı (EXIF silinerek WebP'ye dönüştürülür), albümler, beğeni ve yorum, uygunsuz içerik bildirimi ve moderasyon, büyük ekran canlı duvar.
- Belgeler: şablonlar, toplu düzenleme, QR ile herkese açık doğrulama, iptal (kabul testi 22).
- Sponsor, bütçe, ekipman, çalışma alanı, ikram ve organizatör görevleri.
- Herkese açık arşiv; Excel/CSV/PDF raporlar ve yıllar arası karşılaştırma.

## [0.4.0] — 2026-12-14 · Faz 4: Game Jam

- Yaratıcı girdiler, kurallara uygun takım oluşturma (kabul testi 10), takım profili, görevler, geliştirme günlüğü, destek talepleri.
- Gizli tema ve zamanlanmış açıklama (11), sürümlü oyun teslimi ve son tarih denetimi (13), izole HTML5 oynatma (23).
- Jüri değerlendirmesi ve ağırlıklı puanlama (14–15), ödül kategorileri, e-posta onaylı halk oylaması (24).

## [0.3.0] — 2026-12-09 · Faz 3: Eğitim kampı

- Eğitim takvimi, materyaller, soru-cevap ve geri bildirim.
- Süreli QR ve elle yoklama, mükerrer yoklama engeli (08–09), devam oranı ve uyarılar.
- Eğitmen ücret tarifeleri, süre ve hakediş onayı, ödeme ve gerekçeli düzeltme (16–18).

## [0.2.0] — 2026-12-09 · Faz 2: Başvuru ve seçim

- E-posta doğrulamalı başvuru formu, transkript yükleme ve dosya güvenliği (19), mükerrer başvuru engeli (01), yalnızca yetkililerin görebildiği transkriptler (06), GitHub kesintisinde çalışmaya devam eden profil bilgisi (21).
- Kriterli değerlendirme, sıralama, önceki ret bilgisi (03), kontenjanlı kabul (02), yedek listeden davet.
- E-posta kuyruğu ve tekrar deneme (04), tek kullanımlık hesap aktivasyonu (05).

## [0.1.0] — 2026-12-09 · Faz 1: Temel

- Proje iskeleti, veri modeli ve migrasyonlar.
- Oturum yönetimi, argon2id parola özeti, hız sınırı, etkinlik bazlı yetki matrisi, denetim kaydı.
- Etkinlik oluşturma, kopyalama, durum geçişleri ve sürümlü görsel tema.
