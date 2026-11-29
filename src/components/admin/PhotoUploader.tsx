"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { finalizeUploadsAction, prepareUploadsAction, uploadMediaAction } from "@/app/admin/actions";

const MAX_BYTES = 10 * 1024 * 1024;

export function PhotoUploader({
  productId, direct, bucket, slotsLeft,
}: { productId: number; direct: boolean; bucket: string; slotsLeft: number }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  if (slotsLeft <= 0) return <p className="mt-4 text-sm text-muted">Hai raggiunto il massimo di foto per questo prodotto.</p>;

  const hint = "JPEG, PNG o WebP, fino a 10 MB ciascuna; puoi usare la fotocamera del telefono. L’originale resta privato; sul sito va una copia ridimensionata senza metadati (es. posizione GPS).";

  if (!direct) {
    return (
      <form action={uploadMediaAction} className="mt-4 flex flex-col gap-3">
        <input type="hidden" name="id" value={productId} />
        <label htmlFor="photos" className="text-sm font-medium">Aggiungi foto</label>
        <input id="photos" name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple className="field py-2" />
        <button className="btn btn-sm">Carica</button>
        <p className="text-xs text-muted">{hint}</p>
      </form>
    );
  }

  async function upload() {
    const files = Array.from(input.current?.files ?? []);
    if (files.length === 0) return setMsg({ kind: "err", text: "Scegli almeno una foto." });
    if (files.length > slotsLeft) return setMsg({ kind: "err", text: `Puoi aggiungere ancora ${slotsLeft} foto.` });
    const big = files.find((f) => f.size > MAX_BYTES);
    if (big) return setMsg({ kind: "err", text: `${big.name}: supera 10 MB.` });
    setBusy(true);
    setMsg(null);
    try {
      const prep = await prepareUploadsAction(productId, files.length);
      if (!prep.ok) throw new Error(prep.error);
      const supa = createClient(prep.uploads[0].url, prep.uploads[0].key, { auth: { persistSession: false } });
      const ids: string[] = [];
      for (const [i, u] of prep.uploads.entries()) {
        const { error } = await supa.storage.from(bucket).uploadToSignedUrl(u.path, u.token, files[i], {
          contentType: files[i].type || "application/octet-stream",
        });
        if (error) throw new Error(`${files[i].name}: caricamento non riuscito.`);
        ids.push(u.id);
      }
      const r = await finalizeUploadsAction(productId, ids);
      if (r.errors.length) setMsg({ kind: "err", text: r.errors.join(" ") });
      else setMsg({ kind: "ok", text: `${r.ok} foto caricate.` });
      if (input.current) input.current.value = "";
      router.refresh();
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Caricamento non riuscito." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 flex flex-col gap-3">
      <label htmlFor="photos" className="text-sm font-medium">Aggiungi foto</label>
      <input id="photos" ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple className="field py-2" disabled={busy} />
      <button type="button" className="btn btn-sm" onClick={upload} disabled={busy}>
        {busy ? "Caricamento…" : "Carica"}
      </button>
      <p role="status" aria-live="polite" className={`text-sm font-medium ${msg?.kind === "err" ? "text-highlight" : "text-accent"}`}>{msg?.text}</p>
      <p className="text-xs text-muted">{hint}</p>
    </div>
  );
}
