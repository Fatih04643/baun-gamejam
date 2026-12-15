import type { NextConfig } from "next";

/**
 * Tüm yanıtlara eklenen güvenlik başlıkları (OWASP Secure Headers).
 * İçerik Güvenlik Politikası (CSP) istek başına nonce gerektirdiği için src/proxy.ts içinde üretilir.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(process.env.NODE_ENV === "production"
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]
    : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["@node-rs/argon2", "pg", "nodemailer", "sharp", "pdf-lib", "@pdf-lib/fontkit"],
  experimental: {
    // Transkript en fazla 10 MB, eğitim materyali ve oyun arşivi en fazla 20 MB; form alanları için küçük bir pay bırakılır.
    serverActions: { bodySizeLimit: "21mb" },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Uygulama sayfaları hiçbir çerçeveye gömülemez (clickjacking). İstisna: izole oyun dosyaları yalnızca
      // kendi sitemizdeki oyun sayfasına gömülebilir (o yolun CSP'si frame-ancestors 'self' verir).
      { source: "/:path((?!oyun-calistir/).*)", headers: [{ key: "X-Frame-Options", value: "DENY" }] },
      { source: "/oyun-calistir/:path*", headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }] },
    ];
  },
};

export default nextConfig;
