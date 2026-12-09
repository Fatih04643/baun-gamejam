/**
 * Entegrasyon testlerinde `next/headers` yerine geçen bellek içi çerez/başlık deposu.
 * Servisler (ör. oturum açma) gerçek istek bağlamı olmadan çalıştırılabilir.
 */
type Cookie = { name: string; value: string };
const jar = new Map<string, Cookie>();

export const testCookies = {
  clear: () => jar.clear(),
  get: (name: string) => jar.get(name)?.value,
};

export async function cookies() {
  return {
    get: (name: string) => jar.get(name),
    set: (name: string, value: string) => void jar.set(name, { name, value }),
    delete: (name: string) => void jar.delete(name),
  };
}

export async function headers() {
  return new Headers({ "x-forwarded-for": "127.0.0.1", "user-agent": "vitest" });
}
