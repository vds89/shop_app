import Link from "next/link";
import { dictionaries, defaultLocale } from "@/lib/i18n";

export default function NotFound() {
  const t = dictionaries[defaultLocale];
  return (
    <div className="py-16 text-center">
      <h1 className="display text-4xl">{t.notFound.title}</h1>
      <p className="mt-3 text-muted">{t.notFound.text}</p>
      <Link href={`/${defaultLocale}`} className="btn mt-6">
        {t.notFound.home}
      </Link>
    </div>
  );
}
