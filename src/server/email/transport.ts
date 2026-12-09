import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { getEnv } from "../env";

export interface OutgoingEmail {
  id: string;
  to: string;
  subject: string;
  text: string;
}

export interface EmailTransport {
  send(email: OutgoingEmail): Promise<void>;
}

/**
 * Geliştirme taşıyıcısı: e-postayı göndermek yerine storage/mail/<id>.txt dosyasına yazar.
 * Doğrulama/aktivasyon bağlantıları bu dosyalardan açılabilir.
 */
class FileTransport implements EmailTransport {
  async send(email: OutgoingEmail) {
    const dir = path.resolve(getEnv().STORAGE_DIR, "mail");
    await mkdir(dir, { recursive: true });
    const body = `Kime: ${email.to}\nKonu: ${email.subject}\n\n${email.text}\n`;
    await writeFile(path.join(dir, `${new Date().toISOString().replace(/[:.]/g, "-")}-${email.id}.txt`), body, "utf8");
    console.info(`[e-posta] ${email.to} ← "${email.subject}" (storage/mail)`);
  }
}

class SmtpTransport implements EmailTransport {
  constructor(private readonly url: string) {}

  async send(email: OutgoingEmail) {
    const { createTransport } = await import("nodemailer");
    const transporter = createTransport(this.url);
    await transporter.sendMail({
      from: getEnv().EMAIL_FROM,
      to: email.to,
      subject: email.subject,
      text: email.text,
    });
  }
}

let override: EmailTransport | null = null;

/** Testlerde başarısız/sahte taşıyıcı enjekte etmek için. */
export function setEmailTransport(transport: EmailTransport | null) {
  override = transport;
}

export function getEmailTransport(): EmailTransport {
  if (override) return override;
  const url = getEnv().SMTP_URL;
  return url ? new SmtpTransport(url) : new FileTransport();
}
