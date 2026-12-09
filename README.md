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
| `npm run db:migrate` | Yeni migrasyon oluştur ve uygula (geliştirme) |
| `npm run db:deploy` | Migrasyonları uygula (üretim) |
| `npm run db:seed` | Demo verisi |
| `npm run db:studio` | Veritabanı tarayıcısı |

## Demo hesaplar (yalnızca yerel/demo)

Seed betiği aşağıdaki hesapları oluşturur. Tüm hesapların şifresi `.env` içindeki `SEED_ADMIN_PASSWORD` değeridir.

| Rol | E-posta |
|---|---|
| Sistem yöneticisi | `SEED_ADMIN_EMAIL` |
| Organizatör | organizator@demo.balikesir.edu.tr |
| Eğitmen | egitmen@demo.balikesir.edu.tr |
| Yardımcı eğitmen | yardimci@demo.balikesir.edu.tr |
| Jüri | juri@demo.balikesir.edu.tr |

## Yol haritası

- [x] **Faz 1, temel:** veri modeli, oturum yönetimi, yetki matrisi, etkinlik yönetimi (oluşturma, kopyalama, durum geçişleri, sürümlü tema), denetim kaydı, hız sınırı
- [ ] **Faz 2:** başvuru formu, e-posta doğrulama, transkript yükleme, değerlendirme ve sıralama, kabul, davet, e-posta kuyruğu
- [ ] **Faz 3:** eğitim kampı, yoklama (QR), eğitmen hakedişleri
- [ ] **Faz 4:** yaratıcı girdiler, takım oluşturma, Game Jam, oyun teslimi, jüri, halkın favorisi
- [ ] **Faz 5:** bildirimler, sertifikalar, sponsor ve bütçe, medya, arşiv, raporlar
- [ ] **Faz 6:** uçtan uca testler, performans testi, canlıya alma (HTTPS), tehdit analizi ve test raporu
