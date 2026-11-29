import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { dictionaries, isLocale, locales } from "@/lib/i18n";
import { indexingAllowed, siteUrl } from "@/lib/seo";
import { Fraunces, Inter } from "next/font/google";
import "../globals.css";

const display = Fraunces({ subsets: ["latin"], variable: "--font-display", axes: ["SOFT", "opsz"] });
const body = Inter({ subsets: ["latin"], variable: "--font-body" });

export const dynamic = "force-dynamic";

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = dictionaries[locale];
  return {
    metadataBase: new URL(siteUrl),
    title: { default: `${t.shopName} — ${t.home.title}`, template: `%s | ${t.shopName}` },
    description: t.home.description,
    robots: indexingAllowed ? undefined : { index: false, follow: false },
    openGraph: { siteName: t.shopName },
  };
}

export const viewport = { width: "device-width", initialScale: 1 };

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = dictionaries[locale];
  return (
    <html lang={locale} className={`${display.variable} ${body.variable}`}>
      <body className="flex min-h-screen flex-col">
        <a
          href="#main"
          className="absolute left-2 top-2 z-50 -translate-y-20 rounded-lg bg-ink px-4 py-2 text-white focus:translate-y-0"
        >
          {t.skip}
        </a>
        <Header locale={locale} />
        <main id="main" className="flex-1">
          {children}
        </main>
        <Footer locale={locale} />
      </body>
    </html>
  );
}
