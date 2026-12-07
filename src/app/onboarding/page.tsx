"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Opt = { id: string; name?: string; flat_number?: string };

export default function OnboardingPage() {
  const router = useRouter();
  const [tab, setTab] = useState<"join" | "create">("join");
  const [assocs, setAssocs] = useState<Opt[]>([]);
  const [flats, setFlats] = useState<Opt[]>([]);
  const [assoc, setAssoc] = useState("");
  const [flat, setFlat] = useState("");
  const [type, setType] = useState("OWNER");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    supabase().rpc("list_associations").then(({ data }: { data: unknown }) => setAssocs((data as Opt[]) ?? []));
  }, []);

  async function pickAssoc(id: string) {
    setAssoc(id);
    setFlat("");
    const { data } = await supabase().rpc("list_flats", { p_assoc: id });
    setFlats((data as Opt[]) ?? []);
  }

  async function join(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase().rpc("request_flat_access", { p_flat: flat, p_type: type });
    if (error) setMsg(error.message);
    else router.replace("/dashboard");
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase().rpc("create_association", { p_name: name, p_address: address || null });
    if (error) setMsg(error.message);
    else router.replace("/admin/flats");
  }

  return (
    <main className="mx-auto w-full max-w-md space-y-4 p-6">
      <h1 className="text-xl font-bold">Welcome</h1>
      <div className="flex gap-2">
        <button className={`btn ${tab === "join" ? "" : "btn-ghost"}`} onClick={() => setTab("join")}>Join my flat</button>
        <button className={`btn ${tab === "create" ? "" : "btn-ghost"}`} onClick={() => setTab("create")}>Register a society</button>
      </div>
      {tab === "join" ? (
        <form onSubmit={join} className="card space-y-3">
          <select className="input" required value={assoc} onChange={(e) => pickAssoc(e.target.value)}>
            <option value="">Select society</option>
            {assocs.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <select className="input" required value={flat} onChange={(e) => setFlat(e.target.value)} disabled={!assoc}>
            <option value="">Select flat</option>
            {flats.map((f) => <option key={f.id} value={f.id}>{f.flat_number}</option>)}
          </select>
          <select className="input" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="OWNER">Owner</option>
            <option value="TENANT">Tenant</option>
          </select>
          <button className="btn w-full">Request access</button>
          <p className="text-xs text-muted">An admin must approve you before you can see society data.</p>
        </form>
      ) : (
        <form onSubmit={create} className="card space-y-3">
          <input className="input" placeholder="Society name" required value={name} onChange={(e) => setName(e.target.value)} />
          <input className="input" placeholder="Address" value={address} onChange={(e) => setAddress(e.target.value)} />
          <button className="btn w-full">Create and become admin</button>
        </form>
      )}
      {msg && <p className="text-sm text-danger">{msg}</p>}
    </main>
  );
}
