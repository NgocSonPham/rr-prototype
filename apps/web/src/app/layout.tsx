import { LoadingHost } from "../components/loading-overlay";
import '../components/loading-overlay.css';
import { productMetadata, theme } from "../lib/product-seo";
import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, JetBrains_Mono, Lora } from "next/font/google";
import "./globals.css";

const beVietnam = Be_Vietnam_Pro({
  variable: "--font-be-vietnam",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
});

const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500"],
});

const lora = Lora({
  variable: "--font-lora",
  subsets: ["latin", "vietnamese"],
  weight: ["500", "600"],
});

export const metadata: Metadata = productMetadata();
export const viewport: Viewport = { themeColor: theme };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${beVietnam.variable} ${jetbrains.variable} ${lora.variable}`}>
      <body suppressHydrationWarning><script dangerouslySetInnerHTML={{ __html: "try { const raw = sessionStorage.getItem('rrProjectTarget'); sessionStorage.removeItem('rrProjectTarget'); const t = JSON.parse(raw); if (t && t.path === location.pathname && Date.now() < t.until) document.body.dataset.rrProject = ''; } catch {}" }} /><LoadingHost /><div id="rrPage">{children}</div></body>
    </html>
  );
}
