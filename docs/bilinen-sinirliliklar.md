# Bilinen sınırlılıklar

Bu belge platformun bilinçli olarak kapsam dışında bıraktığı veya henüz yapılmamış konuları dürüstçe listeler. Her maddede nedeni ve varsa önerilen çözüm yazılıdır.

## Altyapı ve ölçeklenme

- **Tek sunucu, yerel disk.** Yüklenen dosyalar sunucunun diskinde (Docker birimi) tutulur. Birden fazla uygulama örneği çalıştırmak için dosya deposunun S3 uyumlu bir nesne deposuna taşınması gerekir; depolama katmanı (`src/server/storage.ts`) tek bir arayüzün arkasında olduğu için bu değişiklik tek dosyada kalır. Veritabanı tarafı (kilitler, `SKIP LOCKED`, hız sınırı sayaçları) zaten çok örneğe uygundur.
- **Arka plan işleri uygulama sürecindedir.** E-posta kuyruğu, hatırlatmalar ve veri saklama işleri uygulama içindeki zamanlayıcılarla çalışır; ayrı bir iş kuyruğu (ör. Redis tabanlı) yoktur. Uygulama kapalıyken işler bekler, açılınca kaldığı yerden devam eder.
- **Canlı duvar 15 saniyede bir yenilenir.** WebSocket veya sunucu olayları (SSE) yerine kısa aralıklı sorgu kullanılır; etkinlik ölçeğinde yeterlidir.
- **Performans ölçümleri yerel makinede alındı.** Uygulama, veritabanı ve yük üreticisi aynı makinedeydi (`docs/test-raporu.md`). Canlı sunucuda değerler farklı olacaktır.

## Güvenlik

- **İki adımlı doğrulama (2FA) yok.** Özellikle sistem yöneticisi ve organizatör hesapları için önerilir.
- **Antivirüs taraması yok.** Dosyalar uzantı, içerik imzası (magic bytes), boyut ve PDF içindeki JavaScript açısından denetlenir; HTML5 oyunlar yalnızca izole tarayıcı ortamında çalışır. İndirilen ZIP ve belgeler sunucuda çalıştırılmaz, ancak bir kötü amaçlı yazılım tarayıcısından (ör. ClamAV) geçirilmez.
- **`style-src 'unsafe-inline'`.** Etkinlik temalarının renkleri `style` özniteliğiyle uygulandığı için CSP satır içi stile izin verir. Betikler nonce ile sınırlıdır; stil enjeksiyonu betik çalıştıramaz.
- **Kişisel veri silme talepleri elle yürütülür.** Otomatik saklama işi yalnızca işlevini yitirmiş kayıtları (oturumlar, kullanılmış bağlantılar, eski e-posta metinleri, okunmuş bildirimler) siler. Bir öğrencinin tüm verisinin silinmesi veya eski etkinliklerin transkriptlerinin imhası için yönetici arayüzü yoktur; sistem yöneticisi veritabanında yapar.

## E-posta

- **Geri dönen e-postalar (bounce) izlenmez.** Gönderim hatası SMTP aşamasında yakalanır ve tekrar denenir; alıcı sunucusunun sonradan reddettiği iletiler sisteme yansımaz.
- **Teslim edilebilirlik barındırmaya bağlıdır.** SPF, DKIM ve DMARC kayıtları alan adının DNS ayarlarında yapılmalıdır.

## Kapsam

- **Yalnızca Türkçe arayüz.** Çok dil desteği (i18n) yoktur.
- **Yalnızca HTML5 oyunlar tarayıcıda oynanır.** Diğer platformlar için hazırlanmış oyunlar ZIP olarak teslim edilir ve indirilerek değerlendirilir.
- **Server Action'lar sabit bir dış API değildir.** Uygulamanın kendi formları içindir; dış sistemlerle entegrasyon için yalnızca `docs/api.md` içindeki Route Handler'lar sözleşme olarak belgelenmiştir.
- **Örnek veriler sentetiktir.** Seed betiğindeki kişiler, transkriptler, fotoğraflar ve 2024 arşivindeki üç oyun gösterim amaçlı üretilmiştir.

## Test kapsamı

- **Uçtan uca testler kritik akışları kapsar, tüm ekranları değil.** Başvuru, yetki sınırları, duyuru ve bildirim, raporlar, belge doğrulama, oyun izolasyonu ve erişilebilirlik tarayıcıda test edilir. Panelin diğer ekranlarındaki iş kuralları entegrasyon testleriyle (servis katmanında) doğrulanır.
- **Erişilebilirlik taraması otomatiktir.** axe-core 8 sayfada açık ve koyu temada ciddi/kritik ihlal bulmaz; ekran okuyucuyla elle yapılmış bir kullanılabilirlik testi yoktur.
