/**
 * İçerik Güvenlik Politikası (CSP). Betikler istek başına üretilen nonce ile sınırlanır ('strict-dynamic'):
 * enjekte edilen bir <script> nonce'u bilmediği için çalışmaz (XSS'e ikinci savunma hattı).
 * Stil öznitelikleri etkinlik temasının renklerini taşıdığı için style-src 'unsafe-inline' gerekir;
 * stil enjeksiyonu betik çalıştıramaz.
 */
export function buildCsp(nonce: string, opts: { dev: boolean; https: boolean }): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(opts.dev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "blob:", "data:"],
    "font-src": ["'self'"],
    "connect-src": ["'self'"],
    "media-src": ["'self'"],
    // İzole HTML5 oyunlar aynı kökenden (/oyun-calistir) iframe ile açılır; kendi CSP'leri sandbox verir.
    "frame-src": ["'self'"],
    "worker-src": ["'self'", "blob:"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  const policy = Object.entries(directives).map(([k, v]) => `${k} ${v.join(" ")}`);
  // Yalnızca HTTPS ile yayında: http alt kaynakları https'e yükseltilir (yerel http testlerini bozmaz).
  if (opts.https) policy.push("upgrade-insecure-requests");
  return policy.join("; ");
}

/** 128 bit rastgele, base64 nonce (Web Crypto: hem Node hem Edge çalışma zamanında var). */
export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}
