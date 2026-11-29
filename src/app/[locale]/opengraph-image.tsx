import { ImageResponse } from "next/og";
import { dictionaries, isLocale, defaultLocale } from "@/lib/i18n";

export const alt = "Bottega Demo";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = dictionaries[isLocale(locale) ? locale : defaultLocale];
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: 80,
          background: "#fcebe3",
          color: "#3e012f",
        }}
      >
        <div style={{ fontSize: 28, color: "#00574e", display: "flex" }}>{t.home.heroKicker}</div>
        <div style={{ fontSize: 84, fontWeight: 700, display: "flex" }}>{t.shopName}</div>
        <div style={{ fontSize: 36, marginTop: 20, display: "flex" }}>{t.home.title}</div>
      </div>
    ),
    size,
  );
}
