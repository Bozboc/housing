"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";

export default function Profile() {
  const { userId, fullName, email, memberships, refresh } = useSession();
  const router = useRouter();
  const [form, setForm] = useState({ full_name: fullName, phone: "" });
  const [note, setNote] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    supabase().from("profiles").select("phone").eq("id", userId).maybeSingle()
      .then(({ data }: { data: { phone: string | null } | null }) => setForm((f) => ({ ...f, phone: data?.phone ?? "" })));
  }, [userId]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase().from("profiles").update({ full_name: form.full_name.trim(), phone: form.phone.trim() || null }).eq("id", userId);
    setErr(error?.message ?? null);
    setNote(error ? null : "Profile saved.");
    refresh();
  }

  return (
    <div className="mx-auto w-full max-w-xl space-y-3">
      <h1 className="text-xl font-semibold">Profile</h1>
      {err && <p className="card !bg-red-50 text-sm text-danger">{err}</p>}
      {note && <p className="card !bg-green-50 text-sm text-ok">{note}</p>}
      <form onSubmit={save} className="card">
        <label className="label !mt-0">Full name</label>
        <input className="input" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
        <label className="label">Phone</label>
        <input className="input" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <label className="label">Email</label>
        <input className="input bg-slate-50 text-muted" value={email} disabled />
        <button className="btn mt-4">Save profile</button>
      </form>
      <div className="card">
        <b className="font-semibold">Your homes</b>
        {memberships.length === 0 && <p className="text-sm text-muted">No flats linked yet.</p>}
        {memberships.map((m) => (
          <div key={m.id} className="row">
            <span>{m.associations?.name}{m.flats ? ` · Flat ${m.flats.flat_number}` : ""}<span className="block text-xs text-muted">{m.role.toLowerCase()}{m.resident_type ? ` · ${m.resident_type.toLowerCase()}` : ""}</span></span>
            <span className={`badge ${m.status === "ACTIVE" ? "badge-ok" : "badge-warn"}`}>{m.status === "PENDING_APPROVAL" ? "Pending" : m.status.toLowerCase()}</span>
          </div>
        ))}
      </div>
      <button className="btn btn-ghost w-full" onClick={async () => { await supabase().auth.signOut(); router.replace("/login"); }}>
        <LogOut size={16} /> Log out
      </button>
    </div>
  );
}
