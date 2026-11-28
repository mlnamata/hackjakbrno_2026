import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Pacientský portál je na /pacient (somnoflow.reachout.cz/pacient). Staré odkazy /aplikace z už vydaných
  // QR kódů a SMS trvale přesměrujeme, aby dál fungovaly.
  async redirects() {
    return [
      { source: "/aplikace", destination: "/pacient", permanent: true },
      { source: "/aplikace/:path*", destination: "/pacient/:path*", permanent: true },
    ];
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
