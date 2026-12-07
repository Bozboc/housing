"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Building, CircleCheck } from "lucide-react";
import { supabase } from "@/lib/supabase";

type Opt = { id: string; name?: string; flat_number?: string };

export default function OnboardingPage() {
  const router = useRouter();
  const [tab, setTab] = useState<"join" | "create">("join");
  const [assocs, setAssocs] = useState<Opt[]>([]);
  const [flats, setFlats] = useState<Opt[]>([]);
  const [assoc, setAssoc] = useState("");
  const [flat, setFlat] = useState("");
  const [type, setType] = useState<"OWNER" | "TENANT">("OWNER");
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
    setFlats(((data as Opt[]) ?? []).sort((a, b) => (a.flat_number ?? "").localeCompare(b.flat_number ?? "", undefined, { numeric: true })));
  }

  async function join(e: React.FormEvent) {
    e.preventDefault();
    if (!flat) return setMsg("Pick your flat first.");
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
    <main className="mx-auto w-full max-w-md p-5 pt-8">
      {tab === "join" ? (
        <>
          <p className="text-xs text-muted">Step 2 of 2</p>
          <div className="my-2 flex gap-1"><div className="bar flex-1"><i style={{ width: "100%" }} /></div><div className="bar flex-1"><i style={{ width: "100%" }} /></div></div>
          <h1 className="text-2xl font-semibold">Find your home</h1>
          <form onSubmit={join} className="mt-4">
            <label className="label">Society</label>
            <div className="space-y-2">
              {assocs.length === 0 && <p className="card text-sm text-muted">No societies yet. Register yours below.</p>}
              {assocs.map((a) => (
                <button type="button" key={a.id} onClick={() => pickAssoc(a.id)}
                  className={`card flex w-full items-center gap-3 !p-3 text-left ${assoc === a.id ? "!border-primary !bg-soft" : ""}`}>
                  <Building size={20} className="text-primary" />
                  <span className="flex-1 font-medium">{a.name}</span>
                  {assoc === a.id && <CircleCheck size={18} className="text-primary" />}
                </button>
              ))}
            </div>
            {assoc && (
              <>
                <label className="label">Your flat</label>
                <div className="grid grid-cols-4 gap-2">
                  {flats.map((f) => (
                    <button type="button" key={f.id} onClick={() => setFlat(f.id)} className={`pick ${flat === f.id ? "on" : ""}`}>{f.flat_number}</button>
                  ))}
                </div>
                {flats.length === 0 && <p className="text-sm text-muted">The admin hasn&apos;t added flats yet.</p>}
              </>
            )}
            <label className="label">You are</label>
            <div className="flex rounded-xl bg-slate-200 p-1">
              {(["OWNER", "TENANT"] as const).map((t) => (
                <button type="button" key={t} onClick={() => setType(t)}
                  className={`flex-1 rounded-lg py-2 text-sm ${type === t ? "bg-white font-medium shadow-sm" : "text-muted"}`}>
                  {t === "OWNER" ? "Owner" : "Tenant"}
                </button>
              ))}
            </div>
            {msg && <p className="mt-3 text-sm text-danger">{msg}</p>}
            <button className="btn mt-5 w-full">Request access</button>
            <p className="mt-2 text-center text-xs text-muted">An admin will approve you before you can see anything.</p>
          </form>
          <button className="mt-6 w-full text-center text-sm text-primary" onClick={() => { setTab("create"); setMsg(null); }}>
            Setting up a new society? Register it
          </button>
        </>
      ) : (
        <>
          <h1 className="text-2xl font-semibold">Register your society</h1>
          <p className="text-muted">You&apos;ll become its admin.</p>
          <form onSubmit={create} className="mt-4">
            <label className="label">Society name</label>
            <input className="input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Lakeview Residency" />
            <label className="label">Address</label>
            <input className="input" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Whitefield, Bengaluru" />
            {msg && <p className="mt-3 text-sm text-danger">{msg}</p>}
            <button className="btn mt-5 w-full">Create society</button>
          </form>
          <button className="mt-6 w-full text-center text-sm text-primary" onClick={() => { setTab("join"); setMsg(null); }}>
            Back to joining a flat
          </button>
        </>
      )}
    </main>
  );
}
