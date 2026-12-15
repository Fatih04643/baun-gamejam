import { Client } from "pg";
import { E2E_DATABASE_URL } from "./env";

/** Testlerin doğrudan okuma yapması için (ör. e-posta kuyruğundaki doğrulama bağlantısı). Yalnızca SELECT. */
export async function query<T extends Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const client = new Client({ connectionString: E2E_DATABASE_URL });
  await client.connect();
  try {
    return (await client.query<T>(sql, params)).rows;
  } finally {
    await client.end();
  }
}

export async function eventId(slug: string): Promise<string> {
  const [row] = await query<{ id: string }>(`SELECT id FROM "Event" WHERE slug = $1`, [slug]);
  if (!row) throw new Error(`Etkinlik yok: ${slug}`);
  return row.id;
}
