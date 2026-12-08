"use client";
import { useCallback, useEffect, useState } from "react";
import { Copy } from "lucide-react";
import { useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";

type Row = {
  id: string;
  role: string;
  resident_type: string | null;
  status: string;
  created_at: string;
  profiles: { full_name: string | null; email: string | null; phone: string | null } | null;
  flats: { flat_number: string } | null;
};

type Invite = { id: string; token: string; role: string; resident_type: string | null; expires_at: string; used_at: string | null; revoked: boolean; flats: { flat_number: string } | null };

const initials = (n?: string | null) => (n ?? "?").split(" ").map((x) => x[0]).slice(0, 2).join("").toUpperCase();
const ago = (d: string) => {
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  return m < 60 ? `${Math.max(m, 1)} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

export default function Approvals() {
  const { active, isAdmin } = useSession();
  const [rows, setRows] = useState<Row[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [newLink, setNewLink] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!active) return;
    const { data } = await supabase()
      .from("memberships")
      .select("id,role,resident_type,status,created_at,profiles!memberships_user_id_fkey(full_name,email,phone),flats(flat_number)")
      .eq("association_id", active.association_id)
      .order("created_at", { ascending: false });
    setRows((data ?? []) as unknown as Row[]);
    const inv = await supabase().from("invites").select("id,token,role,resident_type,expires_at,used_at,revoked,flats(flat_number)")
      .eq("association_id", active.association_id).eq("revoked", false).is("used_at", null).gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false });
    setInvites((inv.data ?? []) as unknown as Invite[]);
  }, [active]);

  async function inviteCaretaker() {
    const { data, error } = await supabase().rpc("create_invite", { p_flat: null, p_role: "CARETAKER", p_type: null });
    setErr(error?.message ?? null);
    if (data) setNewLink(`${window.location.origin}/join/${data}`);
    load();
  }
  async function cancelInvite(id: string) {
    const { error } = await supabase().from("invites").update({ revoked: true }).eq("id", id);
    setErr(error?.message ?? null);
    load();
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function review(id: string, decision: string, role?: string) {
    const { error } = await supabase().rpc("review_membership", { p_membership: id, p_decision: decision, p_role: role ?? null });
    setErr(error?.message ?? null);
    load();
  }

  if (!isAdmin) return <p className="text-muted">Admins only.</p>;
  const pending = rows.filter((r) => r.status === "PENDING_APPROVAL");
  const others = rows.filter((r) => r.status !== "PENDING_APPROVAL");

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Approvals</h1>
      {err && <p className="card !bg-red-50 text-sm text-danger">{err}</p>}

      <div className="card !py-1">
        {pending.length === 0 && <p className="py-4 text-sm text-muted">No pending requests. New signups will show up here.</p>}
        {pending.map((r) => (
          <div key={r.id} className="row">
            <div className="flex items-center gap-3">
              <span className="avatar">{initials(r.profiles?.full_name)}</span>
              <div>
                <div className="font-medium">{r.profiles?.full_name ?? "Unnamed"}</div>
                <div className="text-xs text-muted">Flat {r.flats?.flat_number} · {r.resident_type === "TENANT" ? "Tenant" : "Owner"} · {ago(r.created_at)}</div>
                <div className="text-xs text-muted">{r.profiles?.email} {r.profiles?.phone}</div>
              </div>
            </div>
            <div className="flex gap-2">
              <button className="btn btn-ghost btn-sm" onClick={() => review(r.id, "REJECTED")}>Reject</button>
              <button className="btn btn-sm" onClick={() => review(r.id, "ACTIVE")}>Approve</button>
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between pt-2">
        <h2 className="font-semibold">Open invites</h2>
        <button className="btn btn-ghost btn-sm" onClick={inviteCaretaker}>Invite caretaker</button>
      </div>
      {newLink && (
        <div className="card flex gap-2 !border-primary">
          <input readOnly className="input !text-xs" value={newLink} onFocus={(e) => e.target.select()} />
          <button className="btn btn-sm" onClick={() => navigator.clipboard.writeText(newLink)}><Copy size={14} /> Copy</button>
        </div>
      )}
      <div className="card !py-1">
        {invites.length === 0 && <p className="py-3 text-sm text-muted">No open invites. Create one from the Flats page.</p>}
        {invites.map((i) => (
          <div key={i.id} className="row">
            <span className="text-sm">{i.role === "CARETAKER" ? "Caretaker" : `Flat ${i.flats?.flat_number} · ${i.resident_type === "TENANT" ? "Tenant" : "Owner"}`}
              <span className="block text-xs text-muted">expires {new Date(i.expires_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span></span>
            <span className="flex gap-3 text-sm">
              <button className="font-medium text-primary" onClick={() => navigator.clipboard.writeText(`${window.location.origin}/join/${i.token}`)}>Copy link</button>
              <button className="text-danger" onClick={() => cancelInvite(i.id)}>Cancel</button>
            </span>
          </div>
        ))}
      </div>

      <h2 className="pt-2 font-semibold">Members</h2>
      <div className="card !py-1">
        {others.length === 0 && <p className="py-3 text-sm text-muted">No members yet.</p>}
        {others.map((r) => (
          <div key={r.id} className="row flex-wrap">
            <div className="flex items-center gap-3">
              <span className="avatar !bg-slate-200 !text-slate-700">{initials(r.profiles?.full_name ?? r.profiles?.email)}</span>
              <div>
                <div className="font-medium">{r.profiles?.full_name ?? r.profiles?.email}</div>
                <div className="text-xs text-muted">{r.flats ? `Flat ${r.flats.flat_number}` : "No flat"}</div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              {r.status === "ACTIVE" ? (
                <select className="rounded-lg border border-border bg-white px-2 py-1 text-sm" value={r.role} onChange={(e) => review(r.id, "ACTIVE", e.target.value)}>
                  <option value="RESIDENT">Resident</option><option value="CARETAKER">Caretaker</option><option value="ADMIN">Admin</option>
                </select>
              ) : <span className="badge badge-warn">{r.status.toLowerCase()}</span>}
              {r.status === "ACTIVE" && <button className="text-sm text-danger" onClick={() => review(r.id, "REVOKED")}>Revoke</button>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
