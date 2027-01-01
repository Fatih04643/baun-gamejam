# Canlıya alma, yedekleme ve geri yükleme

Uygulama Docker ile tek bir Linux sunucusunda çalışır. Üç konteyner vardır:

| Konteyner | Görev | Dışarıya açık mı |
|---|---|---|
| `caddy` | HTTPS (Let's Encrypt sertifikasını otomatik alır ve yeniler), HTTP → HTTPS yönlendirmesi, sıkıştırma, HTTP/3 | 80, 443 |
| `app` | Next.js uygulaması ve arka plan işleri; açılışta migrasyonları uygular; root olmayan kullanıcıyla çalışır | hayır |
| `db` | PostgreSQL 17 | hayır |

Kalıcı veri iki Docker biriminde durur: `pgdata` (veritabanı) ve `storage` (yüklenen dosyalar). Bu yüzden kalıcı disk sunmayan sunucusuz (serverless) platformlar uygun değildir. Kendi sunucunuz yoksa aynı imaj Railway üzerinde de çalıştırılabilir (bkz. [Railway ile yayınlama](#railway-ile-yayınlama)).

## Gereksinimler

- Ubuntu 22.04/24.04 veya benzeri bir Linux sunucu: en az 1 vCPU, 2 GB RAM, 20 GB disk
- Docker Engine ve Docker Compose eklentisi
- Sunucunun genel IP adresini gösteren bir alan adı (DNS `A` / `AAAA` kaydı)
- 80 ve 443 numaralı portların açık olması (sertifika doğrulaması 80'i kullanır)
- Canlıda e-posta gönderimi için bir SMTP hesabı

## İlk kurulum

```bash
git clone https://github.com/Fatih04643/baun-gamejam.git
cd baun-gamejam
cp .env.production.example .env.production
chmod 600 .env.production
nano .env.production            # tüm CHANGE_ME değerlerini değiştirin
```

| Değişken | Açıklama |
|---|---|
| `DOMAIN` | Uygulamanın alan adı (ör. `gamejam.ornek.edu.tr`). Caddy sertifikayı bu ad için alır; `APP_URL` bundan üretilir. |
| `POSTGRES_PASSWORD` | Uzun rastgele bir parola |
| `APP_SECRET` | En az 32 karakter; oyun bağlantılarını imzalar. Üretmek için: `openssl rand -hex 32` |
| `ALLOWED_EMAIL_DOMAINS` | Başvuruya izin verilen e-posta alan adları |
| `DEMO_LOGIN` | İsteğe bağlı. `1` ise giriş sayfasında organizatör, eğitmen, jüri ve katılımcı için **şifresiz** demo düğmeleri görünür; bağlantıyı bilen herkes bu hesaplarla girebilir. Yalnızca örnek veriyle çalışan tanıtım sitesinde açın. Sistem yöneticisi listede yoktur. |
| `SMTP_URL`, `EMAIL_FROM` | E-posta gönderimi (`smtp://kullanici:parola@sunucu:587`). Boşsa e-postalar gönderilmez, `storage/mail/` altına metin dosyası olarak yazılır; bu yalnızca demo içindir. |
| `GITHUB_TOKEN` | İsteğe bağlı; GitHub profil bilgisinin hız sınırını yükseltir |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | İlk sistem yöneticisi hesabı |
| `SEED_ON_START` | `1` ise açılışta örnek veri (demo etkinlikler, rol hesapları) yüklenir. Tekrar çalıştırılabilir, var olanı atlar. Gerçek kullanımda ilk kurulumdan sonra `0` yapın. |

Başlatma:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
docker compose -f docker-compose.prod.yml --env-file .env.production logs -f app   # "Ready" görünene kadar
curl https://$DOMAIN/api/health                                                    # {"status":"ok"}
```

İlk açılışta Caddy sertifikayı birkaç saniye içinde alır. Alamıyorsa DNS kaydını ve 80 numaralı portu kontrol edin (`docker compose … logs caddy`).

## Railway ile yayınlama

Sunucu ve alan adı gerektirmez; Railway depodaki `Dockerfile`'ı derler ve HTTPS adresini kendisi verir. Caddy ve `docker-compose.prod.yml` bu yolda kullanılmaz.

1. Yeni proje açın, **PostgreSQL** ekleyin, ardından GitHub deposunu servis olarak bağlayın.
2. Uygulama servisine `/data/storage` yoluna bağlı bir **volume** ekleyin.
3. Servis için bir genel alan adı üretin ve aşağıdaki değişkenleri girin:

| Değişken | Değer |
|---|---|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `APP_URL` | `https://${{RAILWAY_PUBLIC_DOMAIN}}` |
| `APP_SECRET` | En az 32 karakterlik rastgele değer |
| `ALLOWED_EMAIL_DOMAINS` | `ogr.balikesir.edu.tr,balikesir.edu.tr` |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | Yönetici hesabı; tüm demo hesapların parolası da budur |
| `SEED_ON_START` | `1` |
| `RAILWAY_RUN_UID` | `0` (volume root'a ait bağlanır; açılış betiği klasörün sahipliğini düzeltip uygulamayı yetkisiz `app` kullanıcısıyla başlatır) |
| `SMTP_URL`, `EMAIL_FROM` | E-posta gönderimi. Boş bırakılırsa doğrulama ve parola sıfırlama e-postaları **ulaşmaz**; yeni başvuru tamamlanamaz, site yalnızca demo hesaplarla gezilebilir. |

Örnek etkinliklerin tarihleri, örnek verinin ilk yüklendiği güne göre hesaplanır. Servisi tek kopya (replica) olarak çalıştırın: açılıştaki migrasyon ve örnek veri adımları tek kopyaya göre yazılmıştır.

## Güncelleme

```bash
git pull
sh scripts/backup.sh                     # önce yedek
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

Yeni migrasyonlar uygulama açılırken otomatik uygulanır (`prisma migrate deploy`). Migrasyonlar yalnızca ileriye doğrudur; geri dönmek gerekirse güncellemeden önce alınan yedek geri yüklenir.

## Yedekleme

`scripts/backup.sh` veritabanının `pg_dump` dökümünü ve yüklenen dosyaların arşivini alır, ikisinin de okunabildiğini doğrular ve 14 günden eski yedekleri siler.

```bash
sh scripts/backup.sh                     # ./backups altına
sh scripts/backup.sh /srv/yedekler       # başka bir dizine
```

Günlük otomatik yedek için (`crontab -e`):

```
30 3 * * * cd /home/deploy/baun-gamejam && sh scripts/backup.sh /srv/yedekler >> /var/log/gamejam-yedek.log 2>&1
```

Yedekler kişisel veri içerir. Dosyalar yalnızca sahibinin okuyabileceği izinlerle (`umask 077`) yazılır; sunucu dışına kopyalanırken şifrelenmelidir (ör. `restic` veya `rclone crypt` ile bir nesne deposuna). Sunucuyla aynı diskte duran bir yedek, disk arızasına karşı koruma sağlamaz.

## Geri yükleme

```bash
sh scripts/restore.sh backups/db-YYYYMMDD-HHMMSS.dump backups/storage-YYYYMMDD-HHMMSS.tar.gz
```

Betik sırasıyla:

1. İki arşivin de okunabildiğini doğrular; bozuk bir yedek hiçbir şeye dokunulmadan reddedilir.
2. Onay olarak `EVET` yazılmasını bekler.
3. Uygulamayı durdurur, veritabanını yedekteki hâline getirir (`pg_restore --clean`).
4. Dosyaları yedekten geri yazar. Hiçbir dosya silinmez; yedekten sonra yüklenen dosyalar diskte kalır ama veritabanında kaydı olmadığı için erişilemez.
5. Uygulamayı yeniden başlatır.

Ardından `https://$DOMAIN/api/health` adresinin `{"status":"ok"}` döndürdüğünü kontrol edin.

## Doğrulama kaydı

Bu kurulum 15 Aralık 2026'da yerel makinede, `DOMAIN=localhost` ile (Caddy yerel sertifika üretir) ve yalnızca test değerleriyle uçtan uca denendi:

- İmaj derlendi; uygulama boş veritabanında 6 migrasyonu uyguladı, örnek veriyi yükledi ve sağlık kontrolü `ok` döndü.
- HTTP istekleri HTTPS'e yönlendirildi (308); HSTS, nonce'lu CSP ve `upgrade-insecure-requests` başlıkları geldi; HTTP/3 duyuruldu; erişim loglarında çerez başlığı yoktu.
- `backup.sh` veritabanı dökümünü ve 19 dosyanın tamamını arşivledi.
- Veritabanından 44 halk oyu silindikten sonra `restore.sh` hepsini geri getirdi; dosyalar ve oyun sayfaları çalıştı.
- Kesilmiş (bozuk) bir arşiv uygulama durdurulmadan reddedildi; `EVET` yazılmadığında betik iptal etti.

## İşletme notları

- **Loglar:** `docker compose -f docker-compose.prod.yml logs -f app caddy`. Caddy erişim logu JSON biçimindedir; `Cookie` ve `Authorization` başlıkları yazılmaz.
- **Kaynak kullanımı:** `docker stats`
- **Gizli anahtarın değiştirilmesi:** `APP_SECRET` yalnızca oyun bağlantılarını imzalar. Değiştirilirse açık olan oyun sayfalarının yenilenmesi gerekir; oturumlar etkilenmez (oturum token'ları veritabanında özet olarak durur).
- **Veritabanına erişim:** veritabanı dışarıya port açmaz. Gerekirse: `docker compose … exec db psql -U gamejam gamejam`
- **Veri saklama:** süresi dolmuş oturumlar, kullanılmış bağlantılar, eski e-posta metinleri ve okunmuş bildirimler 6 saatte bir otomatik temizlenir (ayrıntılar `docs/tehdit-analizi.md`).
