import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  distDir: process.env.PROFANUS_DISTDIR || '.next',
  reactStrictMode: true,
  typedRoutes: true,
  experimental: {
    // Navegação entre telas já visitadas nos últimos 30 s reutiliza o payload
    // RSC no cliente; o dado continua sendo revalidado na próxima visita.
    staleTimes: { dynamic: 30, static: 180 },
  },
  headers: async () => [
    { source: "/(.*)",
      headers: [
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
        {
          key: "Permissions-Policy",
          value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
        }
      ] },
    {
      source: "/og.png",
      headers: [{ key: "Cross-Origin-Resource-Policy", value: "cross-origin" }],
    },
    {
      source: "/icon.svg",
      headers: [{ key: "Cross-Origin-Resource-Policy", value: "cross-origin" }],
    },
  ]
};

export default config;
