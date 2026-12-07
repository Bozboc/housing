"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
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
      else router.replace("/dashboard");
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
    <main className="mx-auto w-full max-w-sm p-6 pt-16">
      <h1 className="text-2xl font-bold text-primary">My Housing</h1>
      <p className="mb-6 text-sm text-muted">Society management and water billing</p>
      <form onSubmit={submit} className="card space-y-3">
        <h2 className="font-semibold">{mode === "login" ? "Log in" : "Create account"}</h2>
        {mode === "signup" && (
          <>
            <input className="input" placeholder="Full name" required value={form.full_name} onChange={set("full_name")} />
            <input className="input" placeholder="Phone" value={form.phone} onChange={set("phone")} />
          </>
        )}
        <input className="input" type="email" placeholder="Email" required value={form.email} onChange={set("email")} />
        <input className="input" type="password" placeholder="Password (min 6)" minLength={6} required value={form.password} onChange={set("password")} />
        {msg && <p className="text-sm text-danger">{msg}</p>}
        <button className="btn w-full" disabled={busy}>{mode === "login" ? "Log in" : "Sign up"}</button>
        <button type="button" className="w-full text-sm text-primary" onClick={() => setMode(mode === "login" ? "signup" : "login")}>
          {mode === "login" ? "New resident? Create an account" : "Have an account? Log in"}
        </button>
      </form>
    </main>
  );
}
