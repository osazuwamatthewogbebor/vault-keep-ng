import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VaultKeep NG — Verified Backup & Recovery",
  description: "Encrypted backups with automated SHA-256 restore verification.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-vk-stone text-vk-ink antialiased">{children}</body>
    </html>
  );
}
