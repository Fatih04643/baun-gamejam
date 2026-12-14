import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";

/**
 * PDF üretimi için ortak yardımcılar (sertifika ve raporlar). Türkçe karakterler için TTF gömülür;
 * PDF yalnızca metin ve vektör çizimden oluşur (betik, form, gömülü dosya içermez).
 */
let fontBytes: Promise<Buffer> | null = null;
function loadFont() {
  fontBytes ??= readFile(path.join(process.cwd(), "assets", "fonts", "Geist-Regular.ttf"));
  return fontBytes;
}

export async function createPdf(title: string) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await loadFont(), { subset: true });
  doc.setTitle(title);
  doc.setCreator("BAÜN Game Jam Platformu");
  doc.setProducer("BAÜN Game Jam Platformu");
  doc.setCreationDate(new Date());
  return { doc, font };
}

export function hexToRgb(hex: string) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return rgb(0.06, 0.46, 0.43);
  return rgb(parseInt(m[1]!, 16) / 255, parseInt(m[2]!, 16) / 255, parseInt(m[3]!, 16) / 255);
}

/** Metni verilen genişliğe sığacak satırlara böler. */
export function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) line = candidate;
      else {
        if (line) lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return lines;
}

export function drawCentered(page: PDFPage, text: string, y: number, font: PDFFont, size: number, color = rgb(0.1, 0.1, 0.12)) {
  const width = font.widthOfTextAtSize(text, size);
  page.drawText(text, { x: (page.getWidth() - width) / 2, y, size, font, color });
}

/** Basit tablo sayfalı yazım (raporlar için). Sütun genişlikleri oransal verilir. */
export async function tablePdf(options: {
  title: string;
  subtitle?: string;
  sections: Array<{ heading: string; columns: string[]; widths?: number[]; rows: Array<Array<string | number>> ; note?: string }>;
}) {
  const { doc, font } = await createPdf(options.title);
  const margin = 40;
  const size = 9;
  let page = doc.addPage([595.28, 841.89]); // A4 dikey
  let y = page.getHeight() - margin;
  const usable = page.getWidth() - margin * 2;

  const newPage = () => {
    page = doc.addPage([595.28, 841.89]);
    y = page.getHeight() - margin;
  };
  const ensure = (h: number) => {
    if (y - h < margin) newPage();
  };

  page.drawText(options.title, { x: margin, y: y - 16, size: 16, font });
  y -= 24;
  if (options.subtitle) {
    page.drawText(options.subtitle, { x: margin, y: y - 10, size: 9, font, color: rgb(0.4, 0.4, 0.45) });
    y -= 18;
  }

  for (const section of options.sections) {
    ensure(40);
    y -= 14;
    page.drawText(section.heading, { x: margin, y, size: 12, font, color: rgb(0.06, 0.46, 0.43) });
    y -= 6;
    const weights = section.widths ?? section.columns.map(() => 1);
    const total = weights.reduce((a, b) => a + b, 0);
    const widths = weights.map((w) => (w / total) * usable);
    const drawRow = (cells: Array<string | number>, header: boolean) => {
      const wrapped = cells.map((c, i) => wrapText(String(c ?? ""), font, size, widths[i]! - 6).slice(0, 4));
      const h = Math.max(...wrapped.map((l) => l.length)) * (size + 2) + 6;
      ensure(h);
      if (header) page.drawRectangle({ x: margin, y: y - h, width: usable, height: h, color: rgb(0.93, 0.95, 0.95) });
      let x = margin;
      wrapped.forEach((lines, i) => {
        lines.forEach((line, li) => page.drawText(line, { x: x + 3, y: y - (li + 1) * (size + 2), size, font }));
        x += widths[i]!;
      });
      y -= h;
      page.drawLine({ start: { x: margin, y }, end: { x: margin + usable, y }, thickness: 0.3, color: rgb(0.8, 0.8, 0.82) });
    };
    y -= 4;
    drawRow(section.columns, true);
    if (section.rows.length === 0) drawRow(["Kayıt yok."], false);
    for (const row of section.rows) drawRow(row, false);
    if (section.note) {
      ensure(16);
      y -= 12;
      page.drawText(section.note, { x: margin, y, size: 8, font, color: rgb(0.4, 0.4, 0.45) });
    }
  }

  const pages = doc.getPages();
  pages.forEach((p, i) =>
    p.drawText(`${i + 1} / ${pages.length}`, { x: p.getWidth() - margin - 30, y: 20, size: 8, font, color: rgb(0.5, 0.5, 0.55) }),
  );
  return Buffer.from(await doc.save());
}
