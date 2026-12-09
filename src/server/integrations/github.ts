import "server-only";
import { getEnv } from "../env";

/**
 * GitHub profil özeti. Harici servis kesintisi sistemi ETKİLEMEZ (kabul testi 21):
 *  - 4 sn zaman aşımı, hata halinde { ok: false } döner, hiçbir zaman fırlatmaz.
 *  - Başarılı yanıt 1 saat, hata 5 dakika bellekte önbelleğe alınır (hız sınırını ve gecikmeyi azaltır).
 */
export interface GithubSummary {
  login: string;
  publicRepos: number;
  followers: number;
  createdAt: string;
  topLanguages: string[];
  recentRepos: Array<{ name: string; url: string; stars: number; language: string | null; pushedAt: string }>;
}

export type GithubResult =
  | { ok: true; data: GithubSummary }
  | { ok: false; reason: "notFound" | "unavailable" };

const cache = new Map<string, { expires: number; value: GithubResult }>();
const OK_TTL = 60 * 60 * 1000;
const ERR_TTL = 5 * 60 * 1000;

let fetchImpl: typeof fetch = (...args) => fetch(...args);
/** Testlerde kesinti senaryosu için. */
export function setGithubFetch(fn: typeof fetch | null) {
  fetchImpl = fn ?? ((...args) => fetch(...args));
  cache.clear();
}

async function call(path: string): Promise<Response> {
  const token = getEnv().GITHUB_TOKEN;
  return fetchImpl(`https://api.github.com${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "baun-gamejam-platform",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    signal: AbortSignal.timeout(4000),
    cache: "no-store",
  });
}

export async function getGithubSummary(username: string): Promise<GithubResult> {
  const key = username.toLowerCase();
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;

  let value: GithubResult;
  try {
    const userRes = await call(`/users/${encodeURIComponent(username)}`);
    if (userRes.status === 404) {
      value = { ok: false, reason: "notFound" };
    } else if (!userRes.ok) {
      value = { ok: false, reason: "unavailable" };
    } else {
      const user = (await userRes.json()) as { login: string; public_repos: number; followers: number; created_at: string };
      const reposRes = await call(`/users/${encodeURIComponent(username)}/repos?sort=pushed&per_page=30`);
      const repos = reposRes.ok
        ? ((await reposRes.json()) as Array<{
            name: string;
            html_url: string;
            stargazers_count: number;
            language: string | null;
            pushed_at: string;
            fork: boolean;
          }>)
        : [];
      const languageCounts = new Map<string, number>();
      for (const r of repos) if (r.language) languageCounts.set(r.language, (languageCounts.get(r.language) ?? 0) + 1);

      value = {
        ok: true,
        data: {
          login: user.login,
          publicRepos: user.public_repos,
          followers: user.followers,
          createdAt: user.created_at,
          topLanguages: [...languageCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([l]) => l),
          recentRepos: repos
            .filter((r) => !r.fork)
            .slice(0, 5)
            .map((r) => ({ name: r.name, url: r.html_url, stars: r.stargazers_count, language: r.language, pushedAt: r.pushed_at })),
        },
      };
    }
  } catch {
    value = { ok: false, reason: "unavailable" };
  }

  cache.set(key, { expires: Date.now() + (value.ok ? OK_TTL : ERR_TTL), value });
  return value;
}
