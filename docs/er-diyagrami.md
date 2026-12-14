# ER diyagramı

> Faz 1–4 kapsamı: kimlik ve yetki, etkinlik ve tema, başvuru, değerlendirme ve kabul, eğitim kampı, yoklama, eğitmen ücretleri, yaratıcı girdiler, takımlar, Game Jam, oyun teslimi, jüri ve halk oylaması, ayrıca altyapı tabloları.
> Sertifika, sponsor ve bütçe tabloları sonraki fazlarda eklenecek. Faz 4 tabloları aşağıda ayrı bir diyagramdadır.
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

## Faz 4: takımlar, Game Jam, oyunlar ve jüri

```mermaid
erDiagram
    Event ||--o{ CreativeInput : "yaratıcı girdiler"
    User ||--o{ CreativeInput : "yazar"
    Event ||--o{ TeamFormation : "oluşturma geçmişi"
    TeamFormation ||--o{ Team : "üretir"
    Event ||--o{ Team : "takımlar"
    Team ||--o{ TeamMember : "üyeler"
    User ||--o{ TeamMember : "üyelik"
    Event ||--o{ TeamChange : "değişiklik geçmişi"
    Team ||--o{ TeamTask : "görevler"
    Team ||--o{ DevlogEntry : "devlog"
    Team ||--o{ SupportRequest : "destek talepleri"
    SupportRequest ||--o{ SupportMessage : "mesajlar"
    Event ||--o| GameJam : "yarışma takvimi"
    GameJam ||--o| JamTheme : "gizli tema"
    GameJam ||--o{ DeadlineExtension : "süre uzatmaları"
    Team ||--o| Game : "oyun"
    Game ||--o{ GameVersion : "sürümler"
    Game |o--o| GameVersion : "kesin sürüm"
    GameVersion ||--o{ GameBuildFile : "HTML5 dosyaları"
    Game ||--o{ GameScreenshot : "ekran görüntüleri"
    Game ||--o{ GameCredit : "ekip ve görevler"
    Event ||--o{ JuryCriterion : "jüri kriterleri"
    Game ||--o{ JuryEvaluation : "değerlendirmeler"
    User ||--o{ JuryEvaluation : "jüri"
    JuryEvaluation ||--o{ JuryScore : "puanlar"
    JuryCriterion ||--o{ JuryScore : "kriter"
    Event ||--o{ AwardCategory : "ödül kategorileri"
    AwardCategory ||--o{ AwardResult : "dondurulmuş sıralama"
    Game ||--o{ AwardResult : "ödüller"
    Game ||--o{ PublicVote : "halk oyları"

    CreativeInput {
        uuid id PK
        enum kind "CONCEPT | COLOR | SENTENCE"
        int slot
        string value "renk: #RRGGBB (CHECK)"
    }
    Team {
        uuid id PK
        int number "aktifler arasında benzersiz"
        string name
        string repoUrl "yalnızca github.com"
        boolean isActive
    }
    TeamMember {
        uuid id PK
        uuid eventId FK
        uuid userId FK
        enum category
        boolean isActive "etkinlik başına tek aktif üyelik"
    }
    GameJam {
        uuid id PK
        timestamptz themeRevealAt
        timestamptz startsAt
        timestamptz endsAt
        timestamptz votingStartsAt
        timestamptz votingEndsAt
        timestamptz resultsPublishedAt
    }
    GameVersion {
        uuid id PK
        int number "oyun başına benzersiz"
        boolean isHtml5
        uuid buildFileId FK
    }
    GameBuildFile {
        uuid id PK
        string path "temizlenmiş, sürüm başına benzersiz"
        string storageKey "rastgele"
    }
    JuryCriterion {
        uuid id PK
        string key
        int minScore
        int maxScore
        int weight "1–100, toplam 100"
    }
    JuryEvaluation {
        uuid id PK
        uuid juryId FK
        enum status "DRAFT | SUBMITTED"
        uuid versionId "değerlendirilen sürüm"
    }
    PublicVote {
        uuid id PK
        string emailHash "ham e-posta saklanmaz"
        string tokenHash UK
        timestamptz confirmedAt
    }
```

## Faz 5: bildirim, medya, belge, sponsor ve bütçe

```mermaid
erDiagram
    Event ||--o{ Announcement : "duyurur"
    User ||--o{ Notification : "alır"
    Event ||--o{ MediaAlbum : "albüm"
    Event ||--o{ MediaItem : "paylaşım"
    MediaAlbum |o--o{ MediaItem : "içerir"
    MediaItem ||--o{ MediaLike : ""
    MediaItem ||--o{ MediaComment : ""
    MediaItem ||--o{ MediaTag : "kişi/takım"
    MediaItem ||--o{ MediaReport : "bildirim"
    Event ||--o{ CertificateTemplate : "şablon"
    CertificateTemplate |o--o{ Certificate : ""
    User ||--o{ Certificate : "sahip"
    AwardCategory |o--o{ Certificate : "ödül"
    Event ||--o{ Sponsor : ""
    Sponsor |o--o{ BudgetEntry : "kaynak"
    Event ||--o{ BudgetEntry : "gelir/gider"
    Event ||--o{ Equipment : "envanter"
    Equipment ||--o{ EquipmentAllocation : "tahsis"
    Event ||--o{ Workspace : "alan"
    Workspace |o--o{ Team : "kullanır"
    Event ||--o{ CateringPlan : "ikram"
    Event ||--o{ OrganizerTask : "görev"

    Notification {
        uuid userId FK
        string dedupeKey "UK (userId, dedupeKey)"
        timestamptz readAt
    }
    Announcement {
        enum_array audience "boş = herkes"
        bool isPublic
        timestamptz publishAt
        timestamptz publishedAt
    }
    EmailTemplateOverride {
        string templateKey UK
        string subject
        text body
        bool isActive
    }
    MediaItem {
        enum kind "PHOTO | VIDEO"
        enum visibility "PUBLIC | EVENT"
        enum status "VISIBLE | HIDDEN"
        uuid fileId "WebP, EXIF silinmiş"
        uuid thumbFileId
    }
    Certificate {
        string number UK "BGJ-YYYY-XXXX-XXXX-XXXX"
        enum kind
        enum status "ISSUED | REVOKED"
        text body "düzenlenme anında dondurulur"
        timestamptz revokedAt
    }
    Sponsor {
        enum supportType "CASH | IN_KIND"
        decimal cashAmount
        decimal inKindValue
        bool isPublic
    }
    BudgetEntry {
        enum kind "INCOME | EXPENSE"
        decimal amount
        date occurredOn
    }
    Equipment {
        int quantity
    }
    EquipmentAllocation {
        int quantity
        timestamptz returnedAt
    }
    Workspace {
        string name "UK (eventId, name)"
        int capacity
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
| `TeamMember_active_member_unique` kısmi benzersiz indeksi `(eventId, userId) WHERE isActive` | Bir katılımcı aynı anda yalnızca bir takımda olabilir; eşzamanlı manuel değişiklikler çakışmaz | 10, 12 |
| `pg_advisory_xact_lock('teams:<etkinlik>')` | Takım oluşturma, manuel değişiklik ve yaratıcı girdi kaydı birbiriyle yarışmaz; ön izleme ile uygulama arasında katılımcı listesi değişirse uygulama reddedilir | 10 |
| `JamTheme` ayrı tablo + sorguda `themeRevealAt <= now()` | Tema, açıklanma anından önce organizatör dışındaki hiçbir yanıta yüklenmez | 11 |
| `GameJam` satırı `FOR SHARE`/`FOR UPDATE` | Teslim penceresi kontrolü ile süre uzatma yarışmaz; son tarihten sonraki değişiklik reddedilir | 13 |
| `GameVersion @@unique([gameId, number])` + oyun satırı `FOR UPDATE` | Eşzamanlı yüklemelerde sürüm numarası çakışmaz; sürümler değiştirilmez (geçmiş) | 13 |
| `JuryEvaluation @@unique([gameId, juryId])` + satır kilidi | Jüri başına oyun başına tek değerlendirme; gönderilen değerlendirme kilitlenir | 14 |
| `JuryCriterion` CHECK (ağırlık 1–100, `max > min`) + servis toplam = 100 | Geçersiz ağırlık seti kaydedilemez | 15 |
| `GameBuildFile @@unique([versionId, path])`, `storageKey` rastgele | Oyun dosyası yalnızca (sürüm, temiz yol) eşleşmesiyle bulunur; kullanıcı yolu diske ulaşmaz | 23 |
| `PublicVote_confirmed_unique` kısmi benzersiz indeksi `(eventId, emailHash) WHERE confirmedAt IS NOT NULL` | Aynı e-postanın eşzamanlı onayları tek oy sayılır | 24 |
| `AwardResult` (açıklanma anında yazılır) | Sonuçlar dondurulur; sonradan değişen veri açıklanmış sıralamayı etkilemez | — |
| `Certificate_active_unique` kısmi benzersiz indeksi `(eventId, userId, kind, ödül) WHERE status = 'ISSUED'` + `pg_advisory_xact_lock` | Aynı kişiye aynı türde ikinci geçerli belge düzenlenemez (eşzamanlı istek dahil); iptal edilen belgenin yerine yenisi düzenlenebilir | 22 |
| `Certificate.number @unique` (rastgele, 60 bit) + CHECK (iptal ⇒ `revokedAt` dolu; ödül belgesi ⇒ kategori dolu) | Belge numarası tahmin edilemez; iptal durumu tutarlıdır | 22 |
| `Notification @@unique([userId, dedupeKey])` | Hatırlatma ve duyuru bildirimleri tekrar çalışmada çoğalmaz; e-posta yalnızca yeni bildirim için kuyruğa yazılır | — |
| `MediaReport_open_unique` kısmi benzersiz indeksi | Aynı kişi aynı içeriği bir kez (açık bildirim) bildirebilir; otomatik gizleme eşiği şişirilemez | — |
| `MediaTag` CHECK (kişi XOR takım), `MediaItem` CHECK (fotoğraf ⇒ dosya, video ⇒ bağlantı) | Geçersiz etiket ve içerik kaydı yazılamaz | — |
| `Equipment` satırı `FOR UPDATE` + CHECK (adet > 0) | Eşzamanlı tahsisler stoku aşamaz; tahsis edilenin altına stok düşürülemez | — |
| `Workspace @@unique([eventId, name])` + kapasite kontrolü | Aynı adla iki alan olmaz; takım kapasitesi aşan alana atanamaz | — |
| CHECK (tutarlar ≥ 0, renk `#RRGGBB`) | Bütçe ve belge verisi uygulama hatasında bile bozulamaz | — |
