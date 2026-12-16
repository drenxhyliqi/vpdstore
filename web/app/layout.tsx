import type { Metadata } from "next";
import { Inter } from "next/font/google";

import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "latin-ext"],
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3100",
  ),
  title: { default: "VPD Store", template: "%s | VPD Store" },
  description:
    "VPD Store – blini online me pagesë në dorëzim në gjithë Kosovën.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="sq">
      <body
        className={`${inter.variable} bg-surface font-sans text-ink antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
