"use client";

import { useActionState } from "react";
import { dictionaries, type Locale } from "@/lib/i18n";
import { withdrawalAction, type WithdrawalState } from "../checkout/actions";

export function WithdrawalForm({ locale, ref0 }: { locale: Locale; ref0: string }) {
  const t = dictionaries[locale].withdrawal;
  const [s, action, pending] = useActionState(withdrawalAction.bind(null, locale), {} as WithdrawalState);
  if (s.ok) {
    return (
      <div role="status" className="rounded-xl bg-[#dff0ec] p-5">
        <h2 className="font-serif text-2xl text-[#00574e]">{t.ok}</h2>
        <p className="mt-2">{s.ok}</p>
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-4">
      {s.error ? <p role="alert" className="rounded-xl bg-[#fadde2] p-3 font-medium text-[#8f1f37]">{s.error}</p> : null}
      <div>
        <label htmlFor="ref" className="mb-1 block text-sm font-medium">{t.ref}</label>
        <input id="ref" name="ref" defaultValue={ref0} required maxLength={20} autoCapitalize="characters" className="field" />
      </div>
      <div>
        <label htmlFor="email" className="mb-1 block text-sm font-medium">{t.email}</label>
        <input id="email" name="email" type="email" required autoComplete="email" className="field" />
      </div>
      <div>
        <label htmlFor="message" className="mb-1 block text-sm font-medium">{t.message}</label>
        <textarea id="message" name="message" rows={3} maxLength={1000} className="field" />
      </div>
      <button className="btn self-start" disabled={pending}>{t.submit}</button>
    </form>
  );
}
