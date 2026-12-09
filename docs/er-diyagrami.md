# ER diyagramı

> Faz 1–3 kapsamı: kimlik ve yetki, etkinlik ve tema, başvuru, değerlendirme ve kabul, eğitim kampı, yoklama, eğitmen ücretleri, ayrıca altyapı tabloları.
> Takım, yarışma, jüri, sertifika ve bütçe tabloları sonraki fazlarda eklenecek.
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

    Event ||--o{ TrainingSession : "eğitim programı"
    TrainingSession ||--o{ TrainingStaff : "eğitmen / yardımcı"
    User ||--o{ TrainingStaff : "görev alır"
    TrainingSession ||--o{ TrainingMaterial : "materyaller"
    TrainingMaterial |o--o| StoredFile : "dosya"
    TrainingSession ||--o{ TrainingQuestion : "sorular"
    TrainingSession ||--o{ TrainingFeedback : "değerlendirmeler"
    TrainingSession ||--o{ AttendanceRecord : "yoklama"
    User ||--o{ AttendanceRecord : "katılımcı"
    AttendanceRecord ||--o{ AttendanceChange : "değişiklik geçmişi"
    TrainingSession ||--o{ AttendanceQrCode : "süreli QR"
    Event ||--o{ FeeRate : "ücret tarifeleri"
    TrainingStaff ||--o| Payout : "hakediş"
    Payout ||--o{ PayoutAdjustment : "düzeltmeler"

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
    TrainingSession {
        uuid id PK
        uuid eventId FK
        timestamptz startsAt
        timestamptz endsAt "CHECK endsAt > startsAt"
        int plannedMinutes
        enum status "SCHEDULED | CANCELLED"
    }
    AttendanceRecord {
        uuid id PK
        uuid sessionId FK "UK (sessionId, userId)"
        uuid userId FK
        enum status "PRESENT | LATE | EXCUSED | ABSENT"
        enum method "MANUAL | QR"
    }
    AttendanceQrCode {
        uuid id PK
        string tokenHash UK "sha256, ham kod saklanmaz"
        timestamptz expiresAt
    }
    FeeRate {
        uuid id PK
        enum role "INSTRUCTOR | ASSISTANT"
        uuid userId "boşsa rol varsayılanı"
        uuid sessionId "boşsa tüm eğitimler"
        decimal hourlyRate
        bool isActive "kapsam başına tek aktif"
    }
    Payout {
        uuid id PK
        uuid staffId FK,UK
        int minutes
        decimal hourlyRate "anlık görüntü"
        decimal amount
        enum status "PENDING | APPROVED | PAID"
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
| `AttendanceQrCode.tokenHash @unique`, `expiresAt` | QR kodu kısa ömürlüdür (varsayılan 60 sn), veritabanında yalnızca özeti tutulur; süresi dolan kod reddedilir | 08 |
| `AttendanceRecord @@unique([sessionId, userId])` | Aynı oturuma ikinci yoklama (eşzamanlı istek dahil) veritabanında engellenir | 09 |
| `AttendanceChange` (yalnızca ekleme) | Yoklama değişikliklerinin kim, ne zaman, hangi gerekçeyle yaptığı korunur | 08–09 |
| `Payout.hourlyRate` anlık görüntü + `FeeRate.isActive` (eski tarife silinmez) | Tarife değişince yalnızca "ödeme bekliyor" hakedişler yeniden hesaplanır; onaylı/ödenmiş tutar değişmez | 16 |
| `FeeRate_active_unique` kısmi benzersiz indeksi | Aynı kapsamda (etkinlik, rol, kişi, eğitim) iki aktif tarife olamaz | 16 |
| `PayoutAdjustment` (gerekçe zorunlu) + `AuditLog` | Süre/tutar düzeltmeleri silinemez şekilde kaydedilir; ödenmiş hakediş düzeltilemez | 17 |
| `Payout.staffId @unique` | Bir görev için tek hakediş; ikinci onay çakışma hatası verir | 16–17 |
| CHECK kısıtları (`endsAt > startsAt`, `rating 1–5`, `minutes 0–1440`, tutarlar ≥ 0) | Geçersiz veri uygulama hatasında bile veritabanına yazılamaz | — |
