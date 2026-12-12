import type { Metadata, Viewport } from "next";
import { Fraunces, Inter } from "next/font/google";
import "./globals.css";

/*
 * Fraunces — serif for prose. Variable font with `opsz` optical-size axis and
 * `SOFT` / `WONK` axes. `ss01` stylistic set is applied via globals.css .serif
 * utility. Italic variants included for the prototype's extensive italic use.
 */
const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  axes: ["opsz", "SOFT", "WONK"],
  style: ["normal", "italic"],
  display: "swap",
});

/*
 * Inter — sans-serif used only for small mono-label chrome (uppercase,
 * 0.18em letter-spacing, 10px, 500 weight). Never for prose.
 */
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

/*
 * Manifest, icon, apple-icon, and opengraph-image are picked up automatically
 * from the metadata-route files in `src/app/` — do not set them manually.
 */
export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXTAUTH_URL || "http://localhost:3000"),
  title: "Disciplina",
  description:
    "A contemplative practice journal — identities, habits, and a coach that has read everything you've written.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Disciplina",
  },
  openGraph: {
    title: "Disciplina",
    description:
      "A contemplative practice journal — identities, habits, and a coach that has read everything you've written.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Disciplina",
    description:
      "A contemplative practice journal — identities, habits, and a coach that has read everything you've written.",
  },
};

export const viewport: Viewport = {
  themeColor: "#0d0c0a",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${fraunces.variable} ${inter.variable}`}>
      <body>{children}</body>
    </html>
  );
}
