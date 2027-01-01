/**
 * Faz 5 örnek verisi (sentetik): duyurular, sponsorlar, bütçe, envanter, çalışma alanları, ikram,
 * organizatör görevleri, galeri ve belgeler.
 *  - 2026 Güz: planlama verisi (sponsor, bütçe, ekipman, alan, ikram, görev) ve duyurular.
 *  - 2024 (arşiv): herkese açık fotoğraf albümü ve katılımcı/jüri belgeleri (biri iptal edilmiş).
 * Betik tekrar çalıştırıldığında var olan kayıtları atlar.
 */
import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type { PrismaClient } from "../src/generated/prisma/client";
import { demoAt, demoDay } from "./demo-dates";
import { DEFAULT_CERTIFICATE_TEMPLATES, generateCertificateNumber, renderCertificateText } from "../src/server/modules/certificates/certificates.rules";

const at = (iso: string) => new Date(`${iso}+03:00`);

async function putFile(db: PrismaClient, ownerId: string, data: Buffer, purpose: "MEDIA_PHOTO", name: string) {
  const key = `media/${randomUUID()}`;
  const full = path.resolve(process.env.STORAGE_DIR ?? "./storage", key);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, data);
  return db.storedFile.create({
    data: { ownerId, storageKey: key, originalName: name, mimeType: "image/webp", sizeBytes: data.length, sha256: createHash("sha256").update(data).digest("hex"), visibility: "PUBLIC", purpose },
  });
}

/** Sentetik "fotoğraf": düz renkli zemin üzerinde basit şekiller (gerçek kişi görüntüsü yok). */
async function demoPhoto(bg: string, fg: string, label: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="100%" height="100%" fill="${bg}"/>
<circle cx="300" cy="400" r="160" fill="${fg}" opacity=".8"/><rect x="560" y="240" width="460" height="320" rx="24" fill="${fg}" opacity=".5"/>
<text x="600" y="740" font-family="sans-serif" font-size="56" fill="#fff" text-anchor="middle">${label}</text></svg>`;
  const full = await sharp(Buffer.from(svg)).webp({ quality: 80 }).toBuffer();
  const thumb = await sharp(full).resize(480, 480, { fit: "cover" }).webp({ quality: 70 }).toBuffer();
  return { full, thumb };
}

async function seedPlanning(db: PrismaClient, users: Record<string, string>) {
  const event = await db.event.findUnique({ where: { slug: "baun-game-jam-2026-guz" } });
  if (!event) return;
  if (await db.sponsor.count({ where: { eventId: event.id } })) {
    console.log("  • 2026 Güz Faz 5 verisi zaten var, atlandı");
    return;
  }
  const organizerId = users["organizator@demo.balikesir.edu.tr"]!;

  const mainSponsor = await db.sponsor.create({
    data: { eventId: event.id, name: "Örnek Yazılım A.Ş.", category: "Ana sponsor", url: "https://example.com", supportType: "CASH", cashAmount: 25000, order: 0 },
  });
  await db.sponsor.create({ data: { eventId: event.id, name: "Kampüs Kırtasiye", category: "Destekçi", supportType: "IN_KIND", inKindDescription: "Not defteri, kalem, yapışkan not", inKindValue: 1800, order: 1 } });
  await db.sponsor.create({ data: { eventId: event.id, name: "Mahalle Fırını", category: "İkram destekçisi", supportType: "IN_KIND", inKindDescription: "Gece atıştırmalıkları", inKindValue: 2500, order: 2 } });

  await db.budgetEntry.createMany({
    data: [
      { eventId: event.id, kind: "INCOME", category: "Fakülte desteği", description: "Dekanlık etkinlik bütçesi", amount: 15000, occurredOn: demoAt("2026-11-01T00:00:00"), createdById: organizerId },
      { eventId: event.id, kind: "EXPENSE", category: "Ödül", description: "Birincilik ödülü (oyun kolu seti)", amount: 9000, occurredOn: demoAt("2026-12-01T00:00:00"), createdById: organizerId },
      { eventId: event.id, kind: "EXPENSE", category: "Basılı malzeme", description: "Afiş ve yaka kartı baskısı", amount: 2400, occurredOn: demoAt("2026-11-20T00:00:00"), createdById: organizerId },
      { eventId: event.id, kind: "EXPENSE", category: "Ulaşım", description: "Konuk jüri ulaşımı", amount: 1600, occurredOn: demoAt("2026-12-08T00:00:00"), sponsorId: mainSponsor.id, createdById: organizerId },
    ],
  });

  const laptops = await db.equipment.create({ data: { eventId: event.id, name: "Dizüstü bilgisayar", kind: "Bilgisayar", quantity: 6, notes: "Unity ve Godot kurulu" } });
  await db.equipment.create({ data: { eventId: event.id, name: "Çizim tableti", kind: "Tablet", quantity: 4 } });
  await db.equipment.create({ data: { eventId: event.id, name: "VR gözlük", kind: "Donanım", quantity: 1, notes: "Yalnızca gözetimli kullanım" } });

  const lab = await db.workspace.create({ data: { eventId: event.id, name: "Bilgisayar Lab 1", capacity: 12, notes: "Zemin kat" } });
  await db.workspace.create({ data: { eventId: event.id, name: "Toplantı salonu", capacity: 6 } });
  const teams = await db.team.findMany({ where: { eventId: event.id, isActive: true }, orderBy: { number: "asc" } });
  if (teams[0]) {
    await db.team.update({ where: { id: teams[0].id }, data: { workspaceId: lab.id } });
    await db.equipmentAllocation.create({ data: { equipmentId: laptops.id, teamId: teams[0].id, quantity: 2 } });
  }

  await db.cateringPlan.createMany({
    data: [
      { eventId: event.id, servedAt: demoAt("2027-01-03T13:00:00"), meal: "Öğle yemeği", headcount: 20, estimatedCost: 3000, supplier: "Yemekhane" },
      { eventId: event.id, servedAt: demoAt("2027-01-03T19:00:00"), meal: "Akşam yemeği", headcount: 20, estimatedCost: 3600, supplier: "Yemekhane" },
      { eventId: event.id, servedAt: demoAt("2027-01-04T01:00:00"), meal: "Gece atıştırmalığı", description: "Sponsor desteği", headcount: 20, estimatedCost: 0, supplier: "Mahalle Fırını" },
    ],
  });

  await db.organizerTask.createMany({
    data: [
      { eventId: event.id, title: "Jüri davetlerini gönder", status: "DONE", assigneeId: organizerId, createdById: organizerId },
      { eventId: event.id, title: "Laboratuvar anahtarlarını teslim al", status: "IN_PROGRESS", dueAt: demoAt("2027-01-01T17:00:00"), assigneeId: organizerId, createdById: organizerId },
      { eventId: event.id, title: "Kapanış sunumunu hazırla", status: "TODO", dueAt: demoAt("2027-01-05T12:00:00"), createdById: organizerId },
    ],
  });

  const now = new Date();
  await db.announcement.createMany({
    data: [
      { eventId: event.id, title: "Eğitim kampı programı yayında", body: "Takvimdeki oturumlara katılımınız devam oranına sayılır. Yoklama QR kodla alınacaktır.", audience: [], isPublic: true, publishAt: now, publishedAt: now, createdById: organizerId },
      { eventId: event.id, title: "Jüri değerlendirme rehberi", body: "Kriter açıklamalarını değerlendirme ekranında bulabilirsiniz. Gönderilen değerlendirme kilitlenir.", audience: ["JURY"], publishAt: now, publishedAt: now, createdById: organizerId },
      { eventId: event.id, title: "Game Jam başlıyor!", body: `Tema ${demoDay("2027-01-03T09:00:00")} günü saat 09:00'da açıklanacak. Ekipman taleplerinizi organizatöre iletin.`, audience: ["PARTICIPANT"], isPublic: true, publishAt: demoAt("2027-01-03T08:30:00"), createdById: organizerId },
    ],
  });
  // Yayınlanmış, rol hedefli duyuruların bildirimleri.
  const members = await db.eventMember.findMany({ where: { eventId: event.id, isActive: true }, select: { userId: true, role: true } });
  await db.notification.createMany({
    data: [
      ...members.map((m) => ({ userId: m.userId, eventId: event.id, kind: "announcement", title: "Eğitim kampı programı yayında", link: "/panel/duyurular", dedupeKey: `seed-ann-1` })),
      ...members.filter((m) => m.role === "JURY").map((m) => ({ userId: m.userId, eventId: event.id, kind: "announcement", title: "Jüri değerlendirme rehberi", link: "/panel/duyurular", dedupeKey: `seed-ann-2` })),
    ],
    skipDuplicates: true,
  });
  console.log("  • 2026 Güz: 3 sponsor, bütçe, ekipman, çalışma alanı, ikram, görev ve duyurular oluşturuldu");
}

async function seedArchive(db: PrismaClient, adminId: string) {
  const event = await db.event.findUnique({ where: { slug: "baun-game-jam-2024" } });
  if (!event) return;
  if (await db.mediaAlbum.count({ where: { eventId: event.id } })) {
    console.log("  • 2024 Faz 5 verisi zaten var, atlandı");
    return;
  }

  const album = await db.mediaAlbum.create({ data: { eventId: event.id, title: "Kapanış töreni", visibility: "PUBLIC", createdById: adminId } });
  const shots = [
    ["#0f766e", "#fbbf24", "Açılış"],
    ["#1e3a8a", "#f472b6", "Takım çalışması"],
    ["#7c2d12", "#34d399", "Gece kodlama"],
    ["#4c1d95", "#fde047", "Oyun deneme"],
    ["#0b1120", "#38bdf8", "Ödül töreni"],
  ] as const;
  for (const [bg, fg, label] of shots) {
    const { full, thumb } = await demoPhoto(bg, fg, label);
    const file = await putFile(db, adminId, full, "MEDIA_PHOTO", `${label}.webp`);
    const thumbFile = await putFile(db, adminId, thumb, "MEDIA_PHOTO", `${label}-k.webp`);
    await db.mediaItem.create({
      data: { eventId: event.id, albumId: album.id, uploaderId: adminId, kind: "PHOTO", fileId: file.id, thumbFileId: thumbFile.id, width: 1200, height: 800, caption: label, visibility: "PUBLIC" },
    });
  }

  // Belgeler: katılımcılara ve jüriye; birisi iptal edilmiş (kabul testi 22 gösterimi).
  const kinds = [
    { kind: "PARTICIPANT" as const, role: "PARTICIPANT" as const },
    { kind: "JURY" as const, role: "JURY" as const },
  ];
  let revoked = false;
  let count = 0;
  for (const { kind, role } of kinds) {
    const base = DEFAULT_CERTIFICATE_TEMPLATES[kind];
    const template = await db.certificateTemplate.create({
      data: { eventId: event.id, kind, title: base.title, body: base.body, signatoryName: "Prof. Dr. Demo Koordinatör", signatoryTitle: "Etkinlik Koordinatörü", updatedById: adminId },
    });
    const members = await db.eventMember.findMany({ where: { eventId: event.id, role, isActive: true }, include: { user: { select: { fullName: true } } } });
    for (const m of members) {
      const shouldRevoke = !revoked && kind === "PARTICIPANT";
      await db.certificate.create({
        data: {
          eventId: event.id,
          templateId: template.id,
          userId: m.userId,
          kind,
          number: generateCertificateNumber(event.year),
          recipientName: m.user.fullName,
          title: template.title,
          body: renderCertificateText(template.body, { ad: m.user.fullName, etkinlik: event.name, yil: String(event.year) }),
          signatoryName: template.signatoryName,
          signatoryTitle: template.signatoryTitle,
          accentColor: template.accentColor,
          issuedAt: at("2024-12-20T12:00:00"),
          issuedById: adminId,
          ...(shouldRevoke ? { status: "REVOKED" as const, revokedAt: at("2024-12-22T10:00:00"), revokedById: adminId, revokeReason: "Demo: hatalı düzenlenmiş belge" } : {}),
        },
      });
      if (shouldRevoke) revoked = true;
      count++;
    }
  }
  console.log(`  • 2024: ${shots.length} herkese açık fotoğraf, ${count} belge (1 iptal) oluşturuldu`);
}

export async function seedFaz5(db: PrismaClient, users: Record<string, string>, adminId: string) {
  await seedPlanning(db, users);
  await seedArchive(db, adminId);
}
