import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "VaultKeep NG | Zero-Knowledge Backup & Verified Recovery",
  description:
    "Client-side AES-256 encrypted backups with automated SHA-256 restore verification and Backblaze B2 offsite replication.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-sb-bg font-sans text-sb-fg antialiased selection:bg-sb-brand/30 selection:text-sb-fg">
        {children}
      </body>
    </html>
  );
}
