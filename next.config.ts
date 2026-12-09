import type { NextConfig } from "next";

/**
 * Tüm yanıtlara eklenen güvenlik başlıkları (OWASP Secure Headers).
 * İçerik Güvenlik Politikası (CSP) nonce gerektirdiği için ileride proxy.ts içinde üretilecek.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(process.env.NODE_ENV === "production"
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]
    : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["@node-rs/argon2", "pg", "nodemailer"],
  experimental: {
    // Transkript en fazla 10 MB, eğitim materyali en fazla 20 MB; form alanları için küçük bir pay bırakılır.
    serverActions: { bodySizeLimit: "21mb" },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
