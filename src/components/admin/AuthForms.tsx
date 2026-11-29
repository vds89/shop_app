"use client";

import { useActionState } from "react";
import { acceptInviteAction, loginAction, mfaAction, type FormState } from "@/app/admin/actions";

const initial: FormState = {};

function Err({ id, text }: { id: string; text?: string }) {
  return text ? (
    <p id={id} className="mt-1 text-sm font-medium text-highlight">
      {text}
    </p>
  ) : null;
}

function Message({ text }: { text?: string }) {
  return text ? (
    <p role="alert" className="rounded-xl bg-[#fadde2] p-3 text-sm font-medium text-[#8f1f37]">
      {text}
    </p>
  ) : null;
}

export function LoginForm() {
  const [s, action, pending] = useActionState(loginAction, initial);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Message text={s.message} />
      <div>
        <label htmlFor="email" className="mb-1 block text-sm font-medium">Email</label>
        <input id="email" name="email" type="email" autoComplete="username" required className="field" />
      </div>
      <div>
        <label htmlFor="password" className="mb-1 block text-sm font-medium">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className="field" />
      </div>
      <button className="btn" disabled={pending}>Continua</button>
    </form>
  );
}

export function MfaForm() {
  const [s, action, pending] = useActionState(mfaAction, initial);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Message text={s.message} />
      <div>
        <label htmlFor="code" className="mb-1 block text-sm font-medium">Codice a 6 cifre dall’app di autenticazione</label>
        <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required className="field tracking-widest" />
      </div>
      <button className="btn" disabled={pending}>Accedi</button>
    </form>
  );
}

export function InviteForm({ token }: { token: string }) {
  const [s, action, pending] = useActionState(acceptInviteAction, initial);
  const e = s.errors ?? {};
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <Message text={s.message} />
      <div>
        <label htmlFor="name" className="mb-1 block text-sm font-medium">Nome</label>
        <input id="name" name="name" defaultValue={s.values?.name} required className="field" aria-describedby="name-e" />
        <Err id="name-e" text={e.name} />
      </div>
      <div>
        <label htmlFor="password" className="mb-1 block text-sm font-medium">Password (almeno 12 caratteri)</label>
        <input id="password" name="password" type="password" autoComplete="new-password" minLength={12} required className="field" aria-describedby="pw-e" />
        <Err id="pw-e" text={e.password} />
      </div>
      <div>
        <label htmlFor="password2" className="mb-1 block text-sm font-medium">Ripeti la password</label>
        <input id="password2" name="password2" type="password" autoComplete="new-password" required className="field" aria-describedby="pw2-e" />
        <Err id="pw2-e" text={e.password2} />
      </div>
      <div>
        <label htmlFor="code" className="mb-1 block text-sm font-medium">Codice a 6 cifre generato dall’app</label>
        <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" required className="field tracking-widest" aria-describedby="code-e" />
        <Err id="code-e" text={e.code} />
      </div>
      <button className="btn" disabled={pending}>Attiva account</button>
    </form>
  );
}
