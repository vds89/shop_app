"use client";

import { useActionState } from "react";
import { saveProductAction, type FormState } from "@/app/admin/actions";

export type ProductFormValues = Record<string, string> & { id?: string };

const initial: FormState = {};

function Field({
  name, label, errors, children, hint,
}: { name: string; label: string; errors: Record<string, string>; children: React.ReactNode; hint?: string }) {
  return (
    <div>
      <label htmlFor={name} className="mb-1 block text-sm font-medium">{label}</label>
      {children}
      {hint ? <p id={`${name}-h`} className="mt-1 text-xs text-muted">{hint}</p> : null}
      {errors[name] ? <p id={`${name}-e`} className="mt-1 text-sm font-medium text-highlight">{errors[name]}</p> : null}
    </div>
  );
}

export function ProductForm({
  initialValues, isNew, status,
}: { initialValues: ProductFormValues; isNew: boolean; status?: string }) {
  const [state, action, pending] = useActionState(saveProductAction, initial);
  const v = { ...initialValues, ...(state.values ?? {}) };
  const e = state.errors ?? {};
  const d = (n: string) => ({
    id: n,
    name: n,
    defaultValue: v[n] ?? "",
    className: "field",
    "aria-invalid": e[n] ? (true as const) : undefined,
    "aria-describedby": e[n] ? `${n}-e` : undefined,
  });
  const check = (n: string, label: string) => (
    <label className="flex min-h-11 items-center gap-3">
      <input type="checkbox" name={n} defaultChecked={v[n] === "on" || v[n] === "1"} className="h-5 w-5" />
      {label}
    </label>
  );

  return (
    <form action={action} className="flex flex-col gap-8" noValidate>
      {initialValues.id ? <input type="hidden" name="id" value={initialValues.id} /> : null}
      {state.message ? (
        <p role="alert" className="rounded-xl bg-[#fadde2] p-3 font-medium text-[#8f1f37]">{state.message}</p>
      ) : null}

      <fieldset className="grid gap-4 rounded-xl border border-line bg-surface p-5 sm:grid-cols-2">
        <legend className="px-2 font-serif text-xl">Dati principali</legend>
        <Field name="sku" label="SKU" errors={e}><input {...d("sku")} maxLength={40} /></Field>
        <Field name="price" label="Prezzo (€)" errors={e} hint="Es. 28,00 — salvato in centesimi."><input {...d("price")} inputMode="decimal" /></Field>
        <Field name="category" label="Categoria" errors={e}>
          <select {...d("category")}>
            <option value="ceramics">Ceramica</option>
            <option value="textiles">Tessuti</option>
            <option value="jewellery">Gioielli</option>
            <option value="woodwork">Legno</option>
          </select>
        </Field>
        <Field name="availability" label="Disponibilità" errors={e}>
          <select {...d("availability")}>
            <option value="in_stock">Disponibile (pronta consegna)</option>
            <option value="made_to_order">Su ordinazione</option>
            <option value="sold_out">Esaurito</option>
          </select>
        </Field>
        <Field name="lead_time_days" label="Giorni lavorativi di preparazione" errors={e}><input {...d("lead_time_days")} inputMode="numeric" /></Field>
        <Field name="dimensions" label="Dimensioni" errors={e}><input {...d("dimensions")} maxLength={100} /></Field>
        <Field name="weight_g" label="Peso (g)" errors={e}><input {...d("weight_g")} inputMode="numeric" /></Field>
        <Field name="low_stock_threshold" label="Avviso scorta bassa a" errors={e}><input {...d("low_stock_threshold")} inputMode="numeric" /></Field>
        {isNew ? (
          <Field name="initial_stock" label="Scorta iniziale" errors={e}><input {...d("initial_stock")} inputMode="numeric" /></Field>
        ) : null}
        <Field name="channel" label="Canale di vendita attivo" errors={e} hint="Un pezzo unico va assegnato a un solo canale finché non c'è una sincronizzazione verificata.">
          <select {...d("channel")}>
            <option value="shop">Negozio proprio</option>
            <option value="etsy">Etsy</option>
            <option value="instagram">Instagram / Pinterest (traffico)</option>
            <option value="other">Altro</option>
          </select>
        </Field>
        <input type="hidden" name="tone" value={v.tone ?? "#c9a98a"} />
        <div className="sm:col-span-2">
          {check("one_off", "Pezzo unico")}
          {check("personalization", "Personalizzazione disponibile (regole da definire con il consulente)")}
          {check("featured", "In evidenza in home")}
        </div>
      </fieldset>

      {(["it", "en"] as const).map((l) => (
        <fieldset key={l} className="grid gap-4 rounded-xl border border-line bg-surface p-5">
          <legend className="px-2 font-serif text-xl">{l === "it" ? "Testi in italiano (obbligatorio)" : "Testi in inglese (facoltativo)"}</legend>
          {l === "en" ? <p className="text-sm text-muted">Se lasci vuoto, il prodotto non compare in inglese: nessuna traduzione viene inventata.</p> : null}
          <Field name={`${l}_name`} label="Nome" errors={e}><input {...d(`${l}_name`)} maxLength={120} /></Field>
          <Field name={`${l}_short`} label="Frase breve" errors={e}><input {...d(`${l}_short`)} maxLength={200} /></Field>
          <Field name={`${l}_description`} label="Descrizione" errors={e}><textarea {...d(`${l}_description`)} rows={5} maxLength={3000} /></Field>
          <Field name={`${l}_materials`} label="Materiali" errors={e} hint="Scrivi solo materiali verificati."><input {...d(`${l}_materials`)} maxLength={300} /></Field>
          <Field name={`${l}_care`} label="Cura" errors={e}><input {...d(`${l}_care`)} maxLength={500} /></Field>
          <Field name={`${l}_warnings`} label="Avvertenze" errors={e}><input {...d(`${l}_warnings`)} maxLength={800} /></Field>
        </fieldset>
      ))}

      <div className="flex flex-wrap items-center gap-3">
        <button className="btn" disabled={pending}>{isNew ? "Crea bozza" : "Salva modifiche"}</button>
        {!isNew && status !== "published" ? (
          <button className="btn btn-wheat" name="intent" value="publish" disabled={pending}>Salva e pubblica</button>
        ) : null}
      </div>
    </form>
  );
}
