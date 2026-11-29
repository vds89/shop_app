import { redirect } from "next/navigation";
import { adminOrNull, pendingMfaUser } from "@/lib/auth";
import { MfaForm } from "@/components/admin/AuthForms";

export default async function Mfa() {
  if (await adminOrNull()) redirect("/admin");
  if (!(await pendingMfaUser())) redirect("/admin/login");
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <h1 className="display text-4xl">Verifica in due passaggi</h1>
      <p className="mb-6 mt-2 text-muted">Inserisci il codice dell’app di autenticazione.</p>
      <MfaForm />
    </main>
  );
}
