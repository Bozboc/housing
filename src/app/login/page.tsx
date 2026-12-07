"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Building2, Check } from "lucide-react";
import { supabase } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [form, setForm] = useState({ email: "", password: "", full_name: "", phone: "" });
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const sb = supabase();
    if (mode === "login") {
      const { error } = await sb.auth.signInWithPassword({ email: form.email, password: form.password });
      if (error) setMsg(error.message);
      else {
        const pending = localStorage.getItem("pending_invite");
        router.replace(pending ? `/join/${pending}` : "/dashboard");
      }
    } else {
      const { data, error } = await sb.auth.signUp({
        email: form.email,
        password: form.password,
        options: { data: { full_name: form.full_name, phone: form.phone } },
      });
      if (error) setMsg(error.message);
      else if (data.session) router.replace("/onboarding");
      else setMsg("Check your email to confirm your account, then log in.");
    }
    setBusy(false);
  }

  return (
    <main className="grid min-h-screen md:grid-cols-2">
      <section className="hidden flex-col justify-between bg-primary p-10 text-teal-50 md:flex">
        <div className="flex items-center gap-2 text-lg font-semibold text-white">
          <Building2 size={22} /> My Housing
        </div>
        <div>
          <h2 className="text-3xl font-semibold leading-tight text-white">Water bills that add up, every week.</h2>
          <ul className="mt-6 space-y-3 text-teal-100">
            {["Residents enter headcount in seconds", "Rounding and carry-forward handled for you", "Every rupee traced to a tanker bill"].map((t) => (
              <li key={t} className="flex items-center gap-2"><Check size={16} /> {t}</li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-teal-200">Built for apartment societies</p>
      </section>

      <section className="flex items-center justify-center bg-white p-6">
        <form onSubmit={submit} className="w-full max-w-sm">
          <div className="mb-6 flex items-center gap-2 font-semibold text-primary md:hidden"><Building2 size={20} /> My Housing</div>
          {mode === "signup" && (
            <>
              <p className="text-xs text-muted">Step 1 of 2</p>
              <div className="my-2 flex gap-1"><div className="bar flex-1"><i style={{ width: "100%" }} /></div><div className="bar flex-1" /></div>
            </>
          )}
          <h1 className="text-2xl font-semibold">{mode === "login" ? "Welcome back" : "Create your account"}</h1>
          <p className="mb-2 text-muted">{mode === "login" ? "Log in to your society" : "For society admins. Residents join through an invite link from their admin."}</p>

          {mode === "signup" && (
            <>
              <label className="label">Full name</label>
              <input className="input" required placeholder="Asha Menon" value={form.full_name} onChange={set("full_name")} />
              <label className="label">Phone</label>
              <input className="input" placeholder="98765 43210" inputMode="tel" value={form.phone} onChange={set("phone")} />
            </>
          )}
          <label className="label">Email</label>
          <input className="input" type="email" required placeholder="name@example.com" value={form.email} onChange={set("email")} />
          <label className="label">Password</label>
          <input className="input" type="password" required minLength={6} placeholder="At least 6 characters" value={form.password} onChange={set("password")} />

          {msg && <p className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-danger">{msg}</p>}
          <button className="btn mt-5 w-full" disabled={busy}>
            {mode === "login" ? "Log in" : "Continue"} {mode === "signup" && <ArrowRight size={16} />}
          </button>
          <p className="mt-4 text-center text-sm text-muted">
            {mode === "login" ? "Setting up a society? " : "Have an account? "}
            <button type="button" className="font-medium text-primary" onClick={() => { setMode(mode === "login" ? "signup" : "login"); setMsg(null); }}>
              {mode === "login" ? "Register it" : "Log in"}
            </button>
          </p>
        </form>
      </section>
    </main>
  );
}
