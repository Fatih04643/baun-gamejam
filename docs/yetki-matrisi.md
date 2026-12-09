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

## Etkinlik izinleri (Faz 1–2)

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

Sistem yöneticisi tüm etkinlik izinlerine sahiptir. Global izinler (`event.create`, `user.manage`, `reference.manage`) yalnızca sistem yöneticisindedir. Tek istisna: bir etkinliğin organizatörü o etkinliği **kopyalayarak** yeni bir taslak açabilir.

## Kaynak sahipliği kuralları (rolün ötesinde)

- Sorgular her zaman `eventId` ile kapsamlanır. Başka bir etkinliğe ait kayıt kimliği gönderilirse yanıt "bulunamadı" olur (IDOR/BOLA koruması).
- Arşivlenmiş etkinliklerde değişiklik yapılamaz.
- Etkinliğin son organizatörü kaldırılamaz (bunu yalnızca sistem yöneticisi yapabilir).
- **Başvuru sahibi** yalnızca doğruladığı e-postaya ve o etkinliğe bağlı başvuruyu görür ve günceller. Erişim token'ı başka bir etkinlikte geçersizdir. Sonuçlar açıklanana kadar karar yerine "değerlendiriliyor" görür. Puanlar ve manuel karar gerekçesi ona hiç gönderilmez.
- **Transkript** yalnızca ilgili etkinlikte `application.viewTranscript` izni olan kişiye, oturum kontrolüyle `/api/dosya/:id` üzerinden verilir. Yetkisiz istek 404 alır ve her görüntüleme denetim kaydına yazılır.
- **Puanlama:** değerlendirici kimliği oturumdan alınır, istemciden alınmaz. Organizatör yalnızca kendi puanını ve kendi özel notlarını görür ve değiştirir. Sonuçlar açıklandıktan sonra puan, kriter ve kararlar kilitlenir.
- **Katılım daveti** yalnızca davet edilen kişi (başvurunun bağlı olduğu kullanıcı) tarafından onaylanır veya reddedilir.
- *(Sonraki fazlar)* Jüri yalnızca kendi puanını, eğitmen yalnızca kendi hakedişini görür ve değiştirir. Katılımcı yalnızca kendi takımının yaratıcı girdilerini görür.
