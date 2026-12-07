"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function OnboardingPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase().rpc("create_association", { p_name: name, p_address: address || null });
    if (error) setMsg(error.message);
    else router.replace("/admin/flats");
  }

  return (
    <main className="mx-auto w-full max-w-md p-5 pt-8">
      <p className="text-xs text-muted">Step 2 of 2</p>
      <div className="my-2 flex gap-1"><div className="bar flex-1"><i style={{ width: "100%" }} /></div><div className="bar flex-1"><i style={{ width: "100%" }} /></div></div>
      <h1 className="text-2xl font-semibold">Register your society</h1>
      <p className="text-muted">You&apos;ll become its admin and can invite residents.</p>
      <form onSubmit={create} className="mt-4">
        <label className="label">Society name</label>
        <input className="input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Lakeview Residency" />
        <label className="label">Address</label>
        <input className="input" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Whitefield, Bengaluru" />
        {msg && <p className="mt-3 text-sm text-danger">{msg}</p>}
        <button className="btn mt-5 w-full">Create society</button>
      </form>
      <p className="mt-6 rounded-xl bg-slate-100 p-3 text-center text-sm text-muted">
        Want to join an existing society? Ask your admin for an invite link. You can&apos;t pick a flat yourself.
      </p>
    </main>
  );
}
