import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SomnoFlow – vaše terapie",
    short_name: "SomnoFlow",
    description: "Přehled terapie spánkové apnoe a upozornění ze spánkové ambulance",
    start_url: "/",
    display: "standalone",
    background_color: "#F2F6F6",
    theme_color: "#0B3A40",
    lang: "cs",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
