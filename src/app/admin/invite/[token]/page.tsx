import QRCode from "qrcode";
import { db } from "@/lib/db";
import { newTotpSecret, otpauthUri, userByInvite } from "@/lib/auth";
import { InviteForm } from "@/components/admin/AuthForms";

export const metadata = { referrer: "no-referrer" } as const;

export default async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const user = await userByInvite(token);
  if (!user) {
    return (
      <main className="mx-auto max-w-md px-4 py-16">
        <h1 className="display text-4xl">Invito non valido</h1>
        <p className="mt-3 text-muted">Il link è scaduto o già usato. Chiedi un nuovo invito.</p>
      </main>
    );
  }
  let secret = user.totp_secret;
  if (!secret) {
    secret = newTotpSecret();
    await db.exec("UPDATE users SET totp_secret = ? WHERE id = ? AND totp_secret IS NULL", [secret, user.id]);
    const stored = await db.one<{ totp_secret: string }>("SELECT totp_secret FROM users WHERE id = ?", [user.id]);
    secret = stored!.totp_secret;
  }
  const uri = otpauthUri(user.email, secret);
  const svg = await QRCode.toString(uri, { type: "svg", margin: 1, width: 192 });
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <h1 className="display text-4xl">Attiva il tuo account</h1>
      <p className="mt-2 text-muted">{user.email}</p>
      <ol className="mb-6 mt-4 list-decimal pl-5 text-muted">
        <li>Scansiona il QR con un’app di autenticazione (o inserisci la chiave a mano).</li>
        <li>Scegli una password e inserisci il codice a 6 cifre.</li>
      </ol>
      <div className="mb-2 inline-block rounded-xl bg-white p-2" role="img" aria-label="QR code per l'app di autenticazione" dangerouslySetInnerHTML={{ __html: svg }} />
      <p className="mb-6 break-all text-sm">Chiave manuale: <code className="font-mono">{secret}</code></p>
      <InviteForm token={token} />
    </main>
  );
}
