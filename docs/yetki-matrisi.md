# Yetki matrisi

Kaynak: [`src/server/auth/permissions.ts`](../src/server/auth/permissions.ts). Tüm kontroller **sunucu tarafında** yapılır.

## Roller

| Rol | Kapsam | Nasıl kazanılır |
|---|---|---|
| Sistem yöneticisi | Global | `User.isSystemAdmin` |
| Organizatör | Etkinlik | Sistem yöneticisi veya başka bir organizatör atar; bir etkinliğin birden fazla organizatörü olabilir |
| Eğitmen / Yardımcı eğitmen | Etkinlik | Organizatör atar |
| Jüri | Etkinlik | Organizatör atar |
| Katılımcı | Etkinlik | Yalnızca kabul ve katılım onayı süreciyle |
| Başvuru sahibi | Başvuru | `Application` kaydı ve e-posta bağlantısı (hesap gerekmez) |
| Ziyaretçi | — | Oturum yok; yalnızca yayındaki ve arşivlenmiş etkinliklerin genel sayfaları |

Aynı kişi aynı anda birden fazla role sahip olabilir. Örneğin bir etkinlikte jüri, başka bir etkinlikte organizatör olabilir (`EventMember`). Pasifleştirilen üyeliğin yetkisi bir sonraki istekte kalkar.

## Etkinlik izinleri (Faz 1–5)

| İzin | Org. | Eğitmen | Y. eğitmen | Jüri | Katılımcı |
|---|:-:|:-:|:-:|:-:|:-:|
| `event.viewInternal` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `event.update` | ✓ | | | | |
| `event.changeStatus` | ✓ | | | | |
| `event.manageMembers` | ✓ | | | | |
| `event.manageTheme` | ✓ | | | | |
| `event.viewAudit` | ✓ | | | | |
| `application.list` | ✓ | | | | |
| `application.viewTranscript` | ✓ | | | | |
| `application.score` | ✓ | | | | |
| `application.decide` | ✓ | | | | |
| `application.export` | ✓ | | | | |
| `invitation.manage` | ✓ | | | | |
| `email.monitor` | ✓ | | | | |
| `training.manage` (eğitim planlama, iptal) | ✓ | | | | |
| `training.teach` (materyal, cevap, yoklama: yalnızca görevli olduğu eğitim) | | ✓ | ✓ | | |
| `training.attend` (soru, değerlendirme, QR yoklama) | | | | | ✓ |
| `attendance.manage` (devam raporu, uyarı) | ✓ | | | | |
| `fee.manage` (tarife, süre/hakediş onayı, ödeme, rapor) | ✓ | | | | |
| `fee.viewOwn` (kendi hakedişleri) | | ✓ | ✓ | | |
| `team.participate` (yaratıcı girdi, kendi takımı, oyun teslimi, destek talebi) | | | | | ✓ |
| `team.manage` (takım oluşturma, manuel değişiklik, ayrılma, girdi takibi) | ✓ | | | | |
| `jam.manage` (takvim, tema, süre uzatma, izleme) | ✓ | | | | |
| `support.respond` (destek kuyruğu, takım alanını görüntüleme) | ✓ | ✓ | ✓ | | |
| `game.publish` (oyunu yayına alma/kaldırma) | ✓ | | | | |
| `jury.manage` (kriter, ödül kategorisi, takip, yeniden açma, sonuç açıklama) | ✓ | | | | |
| `jury.evaluate` (kendi değerlendirmesi) | | | | ✓ | |
| `announcement.manage` (duyuru, planlı yayın, hatırlatma ayarları) | ✓ | | | | |
| `media.post` (fotoğraf/video paylaşma, beğeni, yorum, bildirim) | ✓ | ✓ | ✓ | ✓ | ✓ |
| `media.moderate` (gizleme, bildirimleri sonuçlandırma, albüm, medya ayarları) | ✓ | | | | |
| `certificate.manage` (şablon, düzenleme, iptal) | ✓ | | | | |
| `organization.manage` (sponsor, bütçe, ekipman, çalışma alanı, ikram, görev) | ✓ | | | | |
| `report.view` (raporlar ve dışa aktarım) | ✓ | | | | |

Sistem yöneticisi tüm etkinlik izinlerine sahiptir. Global izinler (`event.create`, `user.manage`, `reference.manage`, `emailTemplate.manage`, `report.compare`) yalnızca sistem yöneticisindedir. Organizatör yıllar arası karşılaştırmada yalnızca kendi etkinliklerini görür. Tek istisna: bir etkinliğin organizatörü o etkinliği **kopyalayarak** yeni bir taslak açabilir.

## Kaynak sahipliği kuralları (rolün ötesinde)

- Sorgular her zaman `eventId` ile kapsamlanır. Başka bir etkinliğe ait kayıt kimliği gönderilirse yanıt "bulunamadı" olur (IDOR/BOLA koruması).
- Arşivlenmiş etkinliklerde değişiklik yapılamaz.
- Etkinliğin son organizatörü kaldırılamaz (bunu yalnızca sistem yöneticisi yapabilir).
- **Başvuru sahibi** yalnızca doğruladığı e-postaya ve o etkinliğe bağlı başvuruyu görür ve günceller. Erişim token'ı başka bir etkinlikte geçersizdir. Sonuçlar açıklanana kadar karar yerine "değerlendiriliyor" görür. Puanlar ve manuel karar gerekçesi ona hiç gönderilmez.
- **Transkript** yalnızca ilgili etkinlikte `application.viewTranscript` izni olan kişiye, oturum kontrolüyle `/api/dosya/:id` üzerinden verilir. Yetkisiz istek 404 alır ve her görüntüleme denetim kaydına yazılır.
- **Puanlama:** değerlendirici kimliği oturumdan alınır, istemciden alınmaz. Organizatör yalnızca kendi puanını ve kendi özel notlarını görür ve değiştirir. Sonuçlar açıklandıktan sonra puan, kriter ve kararlar kilitlenir.
- **Katılım daveti** yalnızca davet edilen kişi (başvurunun bağlı olduğu kullanıcı) tarafından onaylanır veya reddedilir.
- **Eğitim görevlisi:** `training.teach` izni rol düzeyindedir, ancak servis ayrıca kişinin o eğitimin `TrainingStaff` kaydında olmasını ister. Başka eğitmenin eğitimine materyal ekleyemez, soru cevaplayamaz, yoklama alamaz. Kendi eklemediği materyali yalnızca organizatör silebilir.
- **Eğitim materyali dosyaları** `/api/dosya/:id` üzerinden yalnızca o etkinliğin organizatörüne, görevlisine ve katılımcısına verilir. Diğer herkes 404 alır.
- **Yoklama:** QR ile yoklama yalnızca etkinliğin aktif `PARTICIPANT` üyeliği olan kişiye yazılır; sistem yöneticisi bile katılımcı yerine geçemez. Var olan kaydı değiştirmek gerekçe ister ve `AttendanceChange` geçmişine yazılır. Öğrenci yalnızca kendi devam durumunu görür.
- **Hakediş:** eğitmen yalnızca kendi hakedişini görür (`userId = oturumdaki kullanıcı`). Başkasının hakediş kimliği gönderilirse 404 alır (kabul testi 18). Gerçekleşen süreyi yalnızca kendisi için ve organizatör onaylamadan önce bildirebilir. Tarife, onay, ödeme ve düzeltme yalnızca organizatördedir.
- **Yaratıcı girdiler:** takımlar kurulana kadar yalnızca sahibine görünür. Sonra yalnızca aynı takımın aktif üyeleri ve organizatör görür; destek veren eğitmen ve diğer takımlar göremez. Takım kurulunca ve son tarih geçince değiştirilemez.
- **Takım çalışma alanı:** yalnızca takımın aktif üyesi (`TeamMember.isActive`), organizatör ve destek veren eğitmen açabilir. Başka takımın kimliğiyle istek 404 alır. Yazma işlemleri (profil, görev, devlog) yalnızca üye ve organizatördedir.
- **Ayrılan katılımcı (kabul testi 12):** `removeFromTeam(leaveEvent)` katılımcı rolünü ve takım üyeliğini pasifleştirir, açık görev atamalarını boşaltır. Roller her istekte veritabanından yüklendiği için yetki bir sonraki istekte kalkar; eski oturum bilgisi olsa bile servis aktif `TeamMember` kaydı ister.
- **Tema (kabul testi 11):** tema ayrı `JamTheme` tablosundadır. Organizatör dışındaki herkes için sorgu `themeRevealAt <= şimdi` koşuluyla veritabanında filtrelenir; tema denetim kaydına da yazılmaz.
- **Oyun teslimi (kabul testi 13):** oyun bilgisi, görsel, sürüm ve kesinleştirme yalnızca takım üyesine ve yalnızca `startsAt ≤ şimdi ≤ endsAt` aralığında açıktır. Kontrol transaction içinde `GameJam` satırı kilitlenerek yapılır.
- **Jüri (kabul testi 14):** değerlendiren kişi oturumdan alınır (`juryId = oturumdaki kullanıcı`). Jüri başka jürinin puanını göremez ve değiştiremez. Gönderilen değerlendirme kilitlenir; yalnızca organizatör gerekçeyle yeniden açabilir. Jüri kendi takımının oyununu değerlendiremez. Değerlendirme yalnızca teslim süresi bitince ve sonuçlar açıklanmadan önce açıktır.
- **Oyun dosyaları:** logo, kapak, ekran görüntüsü ve arşiv `/api/dosya/:id` üzerinden yalnızca takım ve personel tarafından görülür. Oyun yayınlanınca görseller ve değerlendirilen sürümün arşivi herkese açılır.
- **HTML5 oynatma (kabul testi 23):** erişim yalnızca kısa ömürlü HMAC imzalı token ile (`/oyun-calistir/<token>/…`), oturum çerezi kullanılmadan verilir. Belge `CSP: sandbox allow-scripts` ile opak kökende çalışır; uygulamanın çerezlerine, depolamasına ve API'lerine erişemez.
- **Halkın favorisi (kabul testi 24):** oturum gerekmez; oy, e-postadaki tek kullanımlık bağlantıyla onaylanınca sayılır. Etkinlik başına e-posta başına tek onaylı oy, kısmi benzersiz indeksle zorunlu tutulur. Takım üyeleri kendi oyunlarına oy veremez.
- **Duyurular:** rol hedefli duyuru yalnızca o roldeki aktif üyelere görünür ve bildirilir; hedef boşsa tüm üyelere. Herkese açık işaretli duyuru etkinlik sayfasında da yayınlanır. Yayınlanmış duyuru değiştirilemez. Planlı yayını arka plan işi koşullu güncellemeyle tek kez sahiplenir, iki işçi aynı duyuruyu iki kez dağıtamaz.
- **Bildirimler:** kullanıcı yalnızca kendi bildirimini görür ve okundu işaretler; başkasının kimliği 404 alır. `(userId, dedupeKey)` benzersizdir, hatırlatmalar ve tekrar çalışan işler ikinci bildirim veya e-posta üretmez.
- **E-posta şablonları:** yalnızca sistem yöneticisi düzenler. Şablonda yalnızca o şablonun değişkenleri kullanılabilir; konu satırında satır sonu kabul edilmez (başlık enjeksiyonu).
- **Medya:** etkinliğe özel içerik yalnızca etkinlik üyelerine, herkese açık içerik herkese gösterilir. Gizlenmiş içeriği yalnızca yükleyen ve moderatör görür. Dosyalar `/api/dosya/:id` üzerinden aynı kuralla verilir. Etiketlenen kişi ve takım aynı etkinliğe ait olmalıdır. Aynı kişi bir içeriği bir kez bildirebilir; eşik (varsayılan 3) aşılınca içerik moderatör kararına kadar otomatik gizlenir. İçeriği yükleyen ve moderatör silebilir.
- **Belgeler (kabul testi 22):** belge PDF'i yalnızca sahibine ve organizatöre verilir. İptal edilen belgeyi sahibi indiremez; organizatör "İPTAL" damgalı kopyayı görür. Herkese açık doğrulama yalnızca belgede yazan bilgileri gösterir, iptal gerekçesini göstermez. Belge metni düzenleme anında dondurulur; şablon değişikliği eski belgeleri etkilemez.
- **Bütçe ve raporlar:** tutarlar, eğitmen hakedişleri ve dışa aktarım yalnızca organizatördedir; dışa aktarım denetim kaydına yazılır. Raporlarda e-posta, öğrenci numarası, telefon ve not ortalaması yer almaz.
- **Arşiv:** yalnızca yayımlanmış ve arşivlenmiş etkinlikler listelenir. Arşiv sayfası yalnızca ad soyad, takım, oyun, sonuç, herkese açık sponsor ve herkese açık fotoğrafları gösterir; iletişim bilgisi ve başvuru verisi içermez.
