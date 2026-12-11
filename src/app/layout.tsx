import type { Metadata, Viewport } from "next";
// Fonts are bundled with the app, so the build does not depend on fetching them from Google.
import "@fontsource-variable/montserrat/wght.css";
import "@fontsource-variable/open-sans/wght.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "AT-WMS", template: "%s · AT-WMS" },
  description: "Agri Technovation warehouse management: open orders, receiving, LPNs, QC release, storage, production and traceability.",
  robots: { index: false, follow: false },
  applicationName: "AT-WMS",
};

export const viewport: Viewport = { themeColor: "#006838", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-AU">
      <body className="antialiased">{children}</body>
    </html>
  );
}
