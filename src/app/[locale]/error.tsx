"use client";

import { useParams } from "next/navigation";
import { dictionaries, isLocale, defaultLocale } from "@/lib/i18n";

export default function Error({ retry }: { error: Error; retry: () => void }) {
  const params = useParams<{ locale: string }>();
  const t = dictionaries[isLocale(params.locale) ? params.locale : defaultLocale];
  return (
    <div className="py-16 text-center" role="alert">
      <h1 className="display text-4xl">{t.error.title}</h1>
      <p className="mt-3 text-muted">{t.error.text}</p>
      <button type="button" className="btn mt-6" onClick={() => retry()}>
        {t.error.retry}
      </button>
    </div>
  );
}

