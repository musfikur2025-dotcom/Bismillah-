import "./globals.css";
import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "বিসমিল্লাহ এজেন্ট",
  description: "Personal AI agent — Bengali & English",
  manifest: "/manifest.json",
  appleWebApp: { capable: true, title: "Bismillah", statusBarStyle: "black-translucent" },
  icons: { icon: "/icon-192.png", apple: "/apple-icon.png" },
};
export const viewport: Viewport = {
  themeColor: "#05080f", width: "device-width", initialScale: 1, maximumScale: 1, viewportFit: "cover",
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="bn">
      <body>{children}</body>
    </html>
  );
}
