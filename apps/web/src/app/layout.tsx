import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/dm-sans";
import "./globals.css";
import { AppShell } from "@/components/app-shell";
import { Providers } from "@/components/providers";
import { initializeAppearance } from "@/lib/theme-preference";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.PUBLIC_APP_URL ?? "http://localhost:3000"),
  title: { default: "AI Business Analyst", template: "%s · AI Business Analyst" },
  description: "A workspace for business intelligence dashboards and data analysis.",
  icons: { icon: "/brand.png", apple: "/brand.png" },
  openGraph: {
    type: "website",
    siteName: "AI Business Analyst",
    title: "AI Business Analyst",
    description: "A workspace for business intelligence dashboards and data analysis.",
    images: [{ url: "/brand.png", width: 922, height: 843, alt: "AI Business Analyst logo" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "AI Business Analyst",
    description: "A workspace for business intelligence dashboards and data analysis.",
    images: ["/brand.png"],
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: initializeAppearance }} />
      </head>
      <body>
        <Providers><AppShell>{children}</AppShell></Providers>
      </body>
    </html>
  );
}
