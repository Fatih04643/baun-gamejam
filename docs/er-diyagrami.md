# ER diyagramı

> Faz 1 kapsamı: kimlik ve yetki, etkinlik ve tema, başvuru, değerlendirme ve kabul, ayrıca altyapı tabloları.
> Eğitim, yoklama, hakediş, takım, yarışma, jüri, sertifika ve bütçe tabloları sonraki fazlarda eklenecek.
> Kaynak: [`prisma/schema.prisma`](../prisma/schema.prisma). Bu diyagram GitHub'da Mermaid olarak görüntülenir.

```mermaid
erDiagram
    User ||--o| StudentProfile : "öğrenci bilgisi"
    User ||--o{ Session : "oturumlar"
    User ||--o{ AuthToken : "tek kullanımlık token"
    User ||--o{ EventMember : "etkinlik rolleri"
    User ||--o{ Application : "kabul sonrası bağlanır"
    User ||--o{ ApplicationScore : "puan verir"
    User ||--o{ ApplicationNote : "not yazar"
    User ||--o{ AuditLog : "işlem yapar"
    User ||--o{ StoredFile : "yükler"

    Event ||--o{ EventMember : "üyeler"
    Event ||--o{ EventPhase : "aşamalar"
    Event ||--o{ EventQuota : "kontenjan"
    Event ||--o{ EventTheme : "tema sürümleri"
    Event |o--o| EventTheme : "aktif tema"
    Event ||--o{ EventFaq : "SSS"
    Event ||--o{ ApplicationFieldConfig : "form alanları"
    Event ||--o{ EvaluationCriterion : "kriterler"
    Event ||--o{ Application : "başvurular"
    Event |o--o{ Event : "kopyalandığı etkinlik"

    Faculty ||--o{ Department : "bölümler"
    Faculty ||--o{ Application : ""
    Department ||--o{ Application : ""

    Application ||--|| StoredFile : "transkript"
    Application ||--o{ ApplicationScore : "puanlar"
    Application ||--o{ ApplicationNote : "özel notlar"
    Application ||--o| ParticipationInvitation : "katılım daveti"
    Application ||--o{ AuthToken : "başvuru erişimi"
    EvaluationCriterion ||--o{ ApplicationScore : ""

    StoredFile ||--o{ EventTheme : "logo / kapak / arka plan"

    User {
        uuid id PK
        string email UK
        string passwordHash "argon2id"
        bool isActive
        bool isSystemAdmin
        bool mustChangePassword
    }
    Session {
        varchar64 id PK "token SHA-256"
        uuid userId FK
        timestamptz expiresAt
        timestamptz revokedAt
    }
    AuthToken {
        uuid id PK
        enum purpose
        varchar64 tokenHash UK
        uuid eventId FK "başvuru erişimi bu etkinlikle sınırlı"
        timestamptz expiresAt
        timestamptz usedAt "tek kullanımlık"
    }
    EventMember {
        uuid id PK
        uuid eventId FK
        uuid userId FK
        enum role
        bool isActive
    }
    Event {
        uuid id PK
        string slug UK
        int year
        enum status "DRAFT/PUBLISHED/ARCHIVED"
        uuid activeThemeId FK, UK
        uuid copiedFromId FK
        json settings "zod ile doğrulanır"
        timestamptz decisionsPublishedAt "sonuçların açıklandığı an"
    }
    EventQuota {
        uuid eventId FK
        enum category
        int seats
        int waitlistSize
    }
    EventTheme {
        uuid id PK
        uuid eventId FK
        int version "eventId ile UK"
        string primaryColor
        json layout
    }
    Application {
        uuid id PK
        uuid eventId FK
        string studentNumber "eventId ile UK"
        string email "eventId ile UK"
        decimal gpa
        enum category
        enum status
        uuid transcriptFileId FK, UK
        decimal computedScore
    }
    ApplicationScore {
        uuid applicationId FK
        uuid criterionId FK
        uuid scorerId FK
        decimal score
    }
    ParticipationInvitation {
        uuid applicationId FK, UK
        enum status
        timestamptz expiresAt
        bool fromWaitlist
    }
    EmailOutbox {
        uuid id PK
        uuid eventId FK "izleme ekranı kapsamı"
        enum status
        int attempts
        timestamptz nextAttemptAt
    }
    AuditLog {
        uuid id PK
        uuid actorId FK
        uuid eventId FK
        string action
        json metadata "gizli bilgi ayıklanır"
    }
    RateLimitBucket {
        string key PK
        int count
        timestamptz resetAt
    }
```

## Bütünlük kısıtları ve gerekçeleri

| Kısıt | Amaç | İlgili kabul testi |
|---|---|---|
| `Application @@unique([eventId, studentNumber])` ve `@@unique([eventId, email])` | Aynı etkinliğe mükerrer başvuruyu veritabanı seviyesinde engeller; eş zamanlı iki istek gelse bile ikincisi `P2002` alır | 01 |
| `Application @@index([studentNumber, status])` | Önceki yıllarda reddedilen adayların hızlı tespiti | 03 |
| `EventQuota @@unique([eventId, category])` + `SELECT … FOR UPDATE` | Son kontenjan için eş zamanlı iki kabulün kotayı aşmasını engeller | 02 |
| `ParticipationInvitation.applicationId @unique` | Bir başvuruya en fazla bir davet | 02 |
| `EventTheme @@unique([eventId, version])`, satırlar güncellenmez | Geçmiş temalar korunur; yeni tema eskiyi etkilemez | 20 |
| `EventMember @@unique([eventId, userId, role])` + `isActive` | Aynı rol iki kez atanmaz; ayrılan üyenin yetkisi pasifleştirilir, geçmiş korunur | 12 |
| `AuthToken.tokenHash @unique`, `usedAt` | Token tek kullanımlıktır, veritabanında yalnızca özeti tutulur | 05 |
| `EmailOutbox` (aynı transaction) | E-posta hatası kabul kaydını geri almaz, işçi tekrar dener | 04 |
| `EventQuota` satırı `FOR UPDATE` ile kilitlenir | Eşzamanlı davetler kontenjanı aşamaz; dolu koltuk = bekleyen + onaylanan davet | 02 |
| `Application.previouslyRejectedCount` | Önceki etkinliklerde reddedilen öğrenci işaretlenir ve bonus alır | 03 |
| `AuthToken.eventId` | Başvuru erişim token'ı yalnızca verildiği etkinlikte geçerlidir | 06 |
| `onDelete: Restrict` (Application → Event, Faculty, StoredFile) | Geçmiş etkinliklerin başvuru verisi yanlışlıkla silinemez | 18 |
