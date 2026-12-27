import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import type { ReactNode } from "react";

import { brand } from "@/config/brand";
import { env } from "@/config/env";

import { Footer } from "./_shell/footer";
import { Header } from "./_shell/header";
import { WebVitals } from "./_shell/web-vitals";

import "./globals.css";

const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-archivo",
});

export const metadata: Metadata = {
  // Canonical links must be absolute. Read at build time.
  metadataBase: new URL(env.APP_ORIGIN ?? "http://localhost:3000"),
  title: { default: brand.name, template: `%s · ${brand.name}` },
  description: brand.tagline,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={archivo.variable}>
      <body className="flex min-h-dvh flex-col font-sans antialiased">
        <a href="#content" className="skip-link">
          Skip to content
        </a>
        <Header />
        {/* A screen tall from the start: content that streams in would otherwise
            push a footer that was in view. */}
        <main id="content" tabIndex={-1} className="mx-auto min-h-svh w-full max-w-page flex-1 px-4 py-12 sm:px-6 lg:px-10">
          {children}
        </main>
        <Footer />
        <WebVitals />
      </body>
    </html>
  );
}
