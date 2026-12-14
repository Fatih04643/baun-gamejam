import "server-only";
import { revalidatePath } from "next/cache";
import { getActor, requireSession } from "@/server/auth/guards";
import { fromIstanbulLocal } from "@/lib/format";

/** Faz 5 eylemleri için ortak yardımcılar. Formdan gelen kimlikler güvenilmezdir; servisler yeniden doğrular. */
export const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};
export const bool = (fd: FormData, key: string) => fd.get(key) === "on" || fd.get(key) === "1" || fd.get(key) === "true";
export const file = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return v instanceof File && v.size > 0 ? v : null;
};
export const localDate = (fd: FormData, key: string) => fromIstanbulLocal(str(fd, key)) || null;

export async function actor() {
  return getActor((await requireSession()).user);
}

export function refreshEvent(eventId: string) {
  revalidatePath(`/panel/etkinlik/${eventId}`, "layout");
}
