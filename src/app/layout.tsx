import type { Metadata, Viewport } from "next";
import "./styles.css";

export const metadata: Metadata = {
  title: "Family Utils — aplicaciones para tu familia",
  description: "Aplicaciones útiles para organizar la vida familiar.",
  applicationName: "Family Utils",
  manifest: "/manifest.webmanifest?v=flower-1",
  icons: { icon: "/icon.svg?v=flower-1", apple: "/icon-180.png?v=flower-1" },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Family Utils",
  },
};

export const viewport: Viewport = {
  themeColor: "#f6f5f0",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es-AR" suppressHydrationWarning>
      <head>
        {/* Shared with the offline Reading shell. */}
        {/* eslint-disable-next-line @next/next/no-css-tags */}
        <link rel="stylesheet" href="/design/tokens.css" />
        {/* Initialize before paint. */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src="/design/theme.js" />
      </head>
      <body>{children}</body>
    </html>
  );
}
