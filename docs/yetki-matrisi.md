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

## Etkinlik izinleri (Faz 1)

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
- *(Sonraki fazlar)* Jüri yalnızca kendi puanını, eğitmen yalnızca kendi hakedişini görür ve değiştirir. Katılımcı yalnızca kendi takımının yaratıcı girdilerini görür.
