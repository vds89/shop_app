import { dictionaries, type Locale } from "@/lib/i18n";
import type { LegalDoc } from "@/lib/legal";

export function LegalPage({ locale, title, doc }: { locale: Locale; title: string; doc: LegalDoc }) {
  const t = dictionaries[locale];
  return (
    <div className="wrap page max-w-3xl">
      <h1 className="display text-4xl sm:text-5xl">{title}</h1>
      <p className="mt-2 text-sm text-muted">{locale === "it" ? "Ultimo aggiornamento" : "Last updated"}: {doc.updated} · {t.shopName}</p>
      <div className="mt-8 flex flex-col gap-8">
        {doc.sections.map((s) => (
          <section key={s.h} aria-labelledby={`s-${s.h.replace(/\W+/g, "-")}`}>
            <h2 id={`s-${s.h.replace(/\W+/g, "-")}`} className="font-serif text-2xl font-medium">{s.h}</h2>
            {s.p.map((x, i) => (
              <p key={i} className="mt-3 leading-relaxed text-ink/90">{x}</p>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
