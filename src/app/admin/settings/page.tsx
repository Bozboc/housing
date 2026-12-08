"use client";
import { useEffect, useRef, useState } from "react";
import { useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";

const MODULES: Record<string, string> = {
  water_tanker_billing: "Water tanker billing",
  monthly_maintenance: "Monthly maintenance (coming soon)",
  notices: "Notices and polls (coming soon)",
};

export default function Settings() {
  const { active, isAdmin, refresh } = useSession();
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", address: "", currency: "INR" });
  const loadedFor = useRef<string | null>(null); // fill the form once; a late duplicate response must not overwrite typing

  useEffect(() => {
    if (!active) return;
    supabase().from("associations").select("name,address,currency").eq("id", active.association_id).single()
      .then(({ data }: { data: { name: string; address: string | null; currency: string } | null }) => {
        if (data && loadedFor.current !== active.association_id) {
          loadedFor.current = active.association_id;
          setForm({ name: data.name, address: data.address ?? "", currency: data.currency });
        }
      });
  }, [active]);

  if (!isAdmin || !active?.associations) return <p className="text-muted">Admins only.</p>;
  const mods = active.associations.enabled_modules;

  async function saveDetails(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase()
      .from("associations")
      .update({ name: form.name.trim(), address: form.address.trim() || null, currency: form.currency })
      .eq("id", active!.association_id);
    setErr(error?.message ?? null);
    setNote(error ? null : "Society details saved.");
    refresh();
  }

  async function toggle(key: string, on: boolean) {
    const { error } = await supabase()
      .from("associations")
      .update({ enabled_modules: { ...mods, [key]: on } })
      .eq("id", active!.association_id);
    setErr(error?.message ?? null);
    refresh();
  }

  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-xl font-semibold">Society settings</h1>
      {err && <p className="card !bg-red-50 text-sm text-danger">{err}</p>}
      {note && <p className="card !bg-green-50 text-sm text-ok">{note}</p>}

      <form onSubmit={saveDetails} className="card">
        <b className="font-semibold">Society details</b>
        <label className="label">Name</label>
        <input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <label className="label">Address</label>
        <input className="input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Whitefield, Bengaluru" />
        <label className="label">Currency</label>
        <select className="input" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
          <option value="INR">INR (₹)</option>
        </select>
        <button className="btn mt-4">Save details</button>
      </form>

      <div className="card space-y-1">
        <b className="font-semibold">Modules</b>
        {Object.entries(MODULES).map(([k, label]) => (
          <label key={k} className="row cursor-pointer">
            <span>{label}</span>
            <input type="checkbox" className="h-5 w-5 accent-primary" checked={!!mods[k]} onChange={(e) => toggle(k, e.target.checked)} />
          </label>
        ))}
      </div>
    </div>
  );
}
