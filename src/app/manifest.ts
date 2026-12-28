import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Restaurant Management System",
    short_name: "RMS",
    description: "Restaurant operations, orders, kitchen, cashier, and customer QR ordering.",
    start_url: "/login",
    display: "standalone",
    background_color: "#0a0a0b",
    theme_color: "#d4a34b",
    icons: [
      { src: "/favicon.ico", sizes: "any", type: "image/x-icon" },
    ],
  };
}
