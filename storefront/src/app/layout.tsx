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
    type: "website",
  },
  title: { default: "Piyush's Points Shop", template: "%s · Piyush's Points Shop" },
  description:
    "Earn points by saying hi, spend them on real SFCC help from Piyush Kanungo, a Salesforce B2C Commerce developer: questions, resume reviews, career chats and mock interviews.",
  authors: [{ name: "Piyush Kanungo", url: "https://piyush-kanungo-portfolio.vercel.app/" }],
  twitter: { card: "summary_large_image" },
  // Google Search Console ownership check for https://points-shop.vercel.app/
  verification: { google: "R5F0b-OC-qP1KDTLUzoGL8QhvZ_FJM-RvT9cpjXgHTo" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${familjen.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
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
