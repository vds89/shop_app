import { redirect } from "next/navigation";
import { adminOrNull } from "@/lib/auth";
import { LoginForm } from "@/components/admin/AuthForms";

export default async function Login({ searchParams }: { searchParams: Promise<{ invited?: string }> }) {
  if (await adminOrNull()) redirect("/admin");
  const sp = await searchParams;
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <h1 className="display text-4xl">Accesso admin</h1>
      <p className="mb-6 mt-2 text-muted">Accesso solo su invito, con verifica in due passaggi.</p>
      {sp.invited ? <p role="status" className="mb-4 rounded-xl bg-[#dff0ec] p-3 font-medium text-[#00574e]">Account attivato. Ora puoi accedere.</p> : null}
      <LoginForm />
    </main>
  );
}
