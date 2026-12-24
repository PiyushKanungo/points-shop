import type { Metadata } from "next";
import { Familjen_Grotesk, Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { ConciergePanel } from "@/components/ConciergePanel";
import { ExploreTracker } from "@/components/ExploreTracker";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const familjen = Familjen_Grotesk({ variable: "--font-familjen", subsets: ["latin"] });

const siteUrl = process.env.SITE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  openGraph: {
    title: "Piyush's Points Shop",
    description: "Earn points, spend them on real SFCC help.",
    siteName: "Piyush's Points Shop",
    type: "website",
  },
  title: { default: "Piyush's Points Shop", template: "%s · Piyush's Points Shop" },
  description:
    "Piyush's Points Shop is a free side project by Piyush Kanungo, a Salesforce B2C Commerce developer. Earn points by saying hi, then spend them on SFCC questions, resume reviews, career chats and mock interviews.",
  authors: [{ name: "Piyush Kanungo", url: "https://www.piyushkanungo.com/" }],
  twitter: { card: "summary_large_image" },
  // Google Search Console ownership check for the old https://points-shop.vercel.app/ property
  verification: { google: "R5F0b-OC-qP1KDTLUzoGL8QhvZ_FJM-RvT9cpjXgHTo" },
};

// Tells Google the site's own name, so results show "Piyush's Points Shop" instead of the
// host's brand ("Vercel") on the shared vercel.app domain.
const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "Piyush's Points Shop",
  alternateName: ["Points Shop", "Piyush Kanungo Points Shop"],
  url: `${siteUrl}/`,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${familjen.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
        />
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 btn-primary"
        >
          Skip to content
        </a>
        <Header />
        <main id="main" className="page-main w-full flex-1">
          {children}
        </main>
        <Footer githubUrl={process.env.GITHUB_URL} bmacUrl={process.env.BMAC_URL} />
        <ConciergePanel />
        <Suspense fallback={null}>
          <ExploreTracker />
        </Suspense>
      </body>
    </html>
  );
}
