"use client";
import { useCallback, useEffect, useState } from "react";
import { Copy, Link2 } from "lucide-react";
import { useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";

type Flat = { id: string; flat_number: string; block: string | null; floor: number | null; status: "OCCUPIED" | "VACANT"; default_headcount: number | null };

export default function Flats() {
  const { active, isAdmin } = useSession();
  const [flats, setFlats] = useState<Flat[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [inviteFor, setInviteFor] = useState<string | null>(null);
  const [inviteType, setInviteType] = useState<"OWNER" | "TENANT">("OWNER");
  const [link, setLink] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [draft, setDraft] = useState({ flat_number: "", block: "", floor: "" });
  const [f, setF] = useState({ flat_number: "", block: "", floor: "" });
  const [bulk, setBulk] = useState({ floors: "", perFloor: "", block: "" });

  const load = useCallback(async () => {
    if (!active) return;
    const { data } = await supabase().from("flats").select("*").eq("association_id", active.association_id).order("flat_number");
    setFlats((data ?? []) as Flat[]);
  }, [active]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase().from("flats").insert({
      association_id: active!.association_id,
      flat_number: f.flat_number,
      block: f.block || null,
      floor: f.floor ? Number(f.floor) : null,
    });
    setErr(error?.message ?? null);
    setF({ flat_number: "", block: "", floor: "" });
    load();
  }

  // e.g. 17 floors x 4 flats => 101..104, 201..204 ...
  async function generate(e: React.FormEvent) {
    e.preventDefault();
    const floors = Number(bulk.floors), per = Number(bulk.perFloor);
    const rows = [];
    for (let fl = 1; fl <= floors; fl++)
      for (let n = 1; n <= per; n++)
        rows.push({
          association_id: active!.association_id,
          flat_number: `${bulk.block}${fl}${String(n).padStart(2, "0")}`,
          block: bulk.block || null,
          floor: fl,
        });
    const { error } = await supabase().from("flats").upsert(rows, { onConflict: "association_id,flat_number", ignoreDuplicates: true });
    setErr(error?.message ?? null);
    load();
  }

  async function update(id: string, patch: Partial<Flat>) {
    const { error } = await supabase().from("flats").update(patch).eq("id", id);
    setErr(error?.message ?? null);
    load();
  }

  async function makeInvite(flatId: string) {
    const { data, error } = await supabase().rpc("create_invite", { p_flat: flatId, p_role: "RESIDENT", p_type: inviteType });
    setErr(error?.message ?? null);
    if (data) setLink(`${window.location.origin}/join/${data}`);
  }

  if (!isAdmin) return <p className="text-muted">Admins only.</p>;

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">Flat directory ({flats.length})</h1>
      {err && <p className="text-sm text-danger">{err}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <form onSubmit={add} className="card space-y-2">
          <h2 className="font-medium">Add a flat</h2>
          <input className="input" placeholder="Flat number (e.g. 1704)" required value={f.flat_number} onChange={(e) => setF({ ...f, flat_number: e.target.value })} />
          <div className="flex gap-2">
            <input className="input" placeholder="Block" value={f.block} onChange={(e) => setF({ ...f, block: e.target.value })} />
            <input className="input" type="number" placeholder="Floor" value={f.floor} onChange={(e) => setF({ ...f, floor: e.target.value })} />
          </div>
          <button className="btn">Add</button>
        </form>
        <form onSubmit={generate} className="card space-y-2">
          <h2 className="font-medium">Bulk generate</h2>
          <div className="flex gap-2">
            <input className="input" type="number" min={1} placeholder="Floors" required value={bulk.floors} onChange={(e) => setBulk({ ...bulk, floors: e.target.value })} />
            <input className="input" type="number" min={1} placeholder="Flats/floor" required value={bulk.perFloor} onChange={(e) => setBulk({ ...bulk, perFloor: e.target.value })} />
            <input className="input" placeholder="Block" value={bulk.block} onChange={(e) => setBulk({ ...bulk, block: e.target.value })} />
          </div>
          <button className="btn">Generate</button>
        </form>
      </div>
      {inviteFor && (
        <div className="card space-y-3 !border-primary">
          <div className="flex items-center justify-between">
            <b className="font-semibold">Invite to flat {flats.find((x) => x.id === inviteFor)?.flat_number}</b>
            <button className="text-sm text-muted" onClick={() => { setInviteFor(null); setLink(null); }}>Close</button>
          </div>
          <div className="flex rounded-xl bg-slate-200 p-1 sm:max-w-xs">
            {(["OWNER", "TENANT"] as const).map((t) => (
              <button type="button" key={t} onClick={() => { setInviteType(t); setLink(null); }}
                className={`flex-1 rounded-lg py-1.5 text-sm ${inviteType === t ? "bg-white font-medium shadow-sm" : "text-muted"}`}>{t === "OWNER" ? "Owner" : "Tenant"}</button>
            ))}
          </div>
          {!link ? (
            <button className="btn btn-sm" onClick={() => makeInvite(inviteFor)}>Create invite link</button>
          ) : (
            <div className="space-y-2">
              <div className="flex gap-2">
                <input readOnly className="input !text-xs" value={link} onFocus={(e) => e.target.select()} />
                <button className="btn btn-sm" onClick={() => navigator.clipboard.writeText(link)}><Copy size={14} /> Copy</button>
              </div>
              <p className="text-xs text-muted">Send this on WhatsApp. One person, valid 14 days. Joining is instant, no approval needed.</p>
            </div>
          )}
        </div>
      )}
      <div className="overflow-x-auto card p-0">
        <table className="table">
          <thead><tr><th>Flat</th><th>Block</th><th>Floor</th><th>Status</th><th>Default heads</th><th /></tr></thead>
          <tbody>
            {flats.map((x) =>
              editId === x.id ? (
                <tr key={x.id} className="bg-soft">
                  <td><input className="w-24 rounded border border-border px-2 py-1" value={draft.flat_number} onChange={(e) => setDraft({ ...draft, flat_number: e.target.value })} /></td>
                  <td><input className="w-20 rounded border border-border px-2 py-1" value={draft.block} onChange={(e) => setDraft({ ...draft, block: e.target.value })} /></td>
                  <td><input className="w-16 rounded border border-border px-2 py-1" type="number" value={draft.floor} onChange={(e) => setDraft({ ...draft, floor: e.target.value })} /></td>
                  <td colSpan={2} className="text-xs text-muted">Changing the number won&apos;t affect past bills.</td>
                  <td className="space-x-2">
                    <button className="btn btn-sm" onClick={async () => {
                      if (!draft.flat_number.trim()) return setErr("Flat number can't be empty.");
                      await update(x.id, { flat_number: draft.flat_number.trim(), block: draft.block.trim() || null, floor: draft.floor === "" ? null : Number(draft.floor) });
                      setEditId(null);
                    }}>Save</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => setEditId(null)}>Cancel</button>
                  </td>
                </tr>
              ) : (
                <tr key={x.id}>
                  <td className="font-medium">{x.flat_number}</td>
                  <td>{x.block ?? "—"}</td>
                  <td>{x.floor ?? "—"}</td>
                  <td>
                    <select className="rounded border border-border px-1 py-0.5" value={x.status} onChange={(e) => update(x.id, { status: e.target.value as Flat["status"] })}>
                      <option>OCCUPIED</option><option>VACANT</option>
                    </select>
                  </td>
                  <td>
                    <input
                      className="w-16 rounded border border-border px-1 py-0.5"
                      type="number" min={0} defaultValue={x.default_headcount ?? ""}
                      onBlur={(e) => update(x.id, { default_headcount: e.target.value === "" ? null : Number(e.target.value) })}
                    />
                  </td>
                  <td className="space-x-3 whitespace-nowrap">
                    <button className="text-sm font-medium text-primary" onClick={() => { setInviteFor(inviteFor === x.id ? null : x.id); setLink(null); }}><Link2 size={13} className="mr-1 inline" />Invite</button>
                    <button className="text-sm font-medium text-primary" onClick={() => { setEditId(x.id); setDraft({ flat_number: x.flat_number, block: x.block ?? "", floor: x.floor?.toString() ?? "" }); }}>Edit</button>
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
