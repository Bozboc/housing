"use client";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, CircleAlert } from "lucide-react";
import { supabase } from "@/lib/supabase";

type Invite = { valid: boolean; reason: string | null; society: string | null; flat_number: string | null; role: string; resident_type: string | null };

export default function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const router = useRouter();
  const [inv, setInv] = useState<Invite | null>(null);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [mode, setMode] = useState<"signup" | "login">("signup");
  const [form, setForm] = useState({ full_name: "", phone: "", email: "", password: "" });
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  useEffect(() => {
    const sb = supabase();
    sb.rpc("get_invite", { p_token: token }).then(({ data }: { data: unknown }) => setInv(((data as Invite[]) ?? [])[0] ?? null));
    sb.auth.getSession().then(({ data }: { data: { session: unknown } }) => setSignedIn(!!data.session));
  }, [token]);

  async function accept() {
    const { error } = await supabase().rpc("accept_invite", { p_token: token });
    if (error) { setMsg(error.message); return false; }
    localStorage.removeItem("pending_invite");
    router.replace("/dashboard");
    return true;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const sb = supabase();
    localStorage.setItem("pending_invite", token);
    if (mode === "login") {
      const { error } = await sb.auth.signInWithPassword({ email: form.email, password: form.password });
      if (error) setMsg(error.message); else await accept();
    } else {
      const { data, error } = await sb.auth.signUp({
        email: form.email, password: form.password,
        options: { data: { full_name: form.full_name, phone: form.phone } },
      });
      if (error) setMsg(error.message);
      else if (data.session) await accept();
      else setMsg("Check your email to confirm your account, then log in. Your invite will be applied automatically.");
    }
    setBusy(false);
  }

  const who = inv?.role === "CARETAKER" ? "as caretaker" : `to Flat ${inv?.flat_number} as ${inv?.resident_type === "TENANT" ? "a tenant" : "an owner"}`;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center p-6">
      <div className="mb-6 flex items-center gap-2 font-semibold text-primary"><Building2 size={20} /> My Housing</div>
      {!inv && <p className="text-muted">Checking your invite…</p>}
      {inv && !inv.valid && (
        <div className="card flex gap-3 !bg-red-50 text-sm text-danger">
          <CircleAlert size={18} className="mt-0.5 flex-none" /> {inv.reason}
        </div>
      )}
      {inv?.valid && (
        <>
          <div className="card !bg-soft">
            <p className="text-xs text-muted">You&apos;re invited</p>
            <p className="text-lg font-semibold">{inv.society}</p>
            <p className="text-sm text-muted">Joining {who}</p>
          </div>

          {signedIn ? (
            <>
              {msg && <p className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-danger">{msg}</p>}
              <button className="btn mt-4 w-full" onClick={accept}>Join {inv.society}</button>
            </>
          ) : (
            <form onSubmit={submit} className="mt-2">
              <h1 className="mt-3 text-xl font-semibold">{mode === "signup" ? "Create your account" : "Log in to join"}</h1>
              {mode === "signup" && (
                <>
                  <label className="label">Full name</label>
                  <input className="input" required value={form.full_name} onChange={set("full_name")} />
                  <label className="label">Phone</label>
                  <input className="input" inputMode="tel" value={form.phone} onChange={set("phone")} />
                </>
              )}
              <label className="label">Email</label>
              <input className="input" type="email" required value={form.email} onChange={set("email")} />
              <label className="label">Password</label>
              <input className="input" type="password" required minLength={6} value={form.password} onChange={set("password")} />
              {msg && <p className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-danger">{msg}</p>}
              <button className="btn mt-5 w-full" disabled={busy}>{mode === "signup" ? "Create account & join" : "Log in & join"}</button>
              <p className="mt-4 text-center text-sm text-muted">
                {mode === "signup" ? "Already have an account? " : "New here? "}
                <button type="button" className="font-medium text-primary" onClick={() => { setMode(mode === "signup" ? "login" : "signup"); setMsg(null); }}>
                  {mode === "signup" ? "Log in" : "Create an account"}
                </button>
              </p>
            </form>
          )}
        </>
      )}
    </main>
  );
}
