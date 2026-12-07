"use client";
import { useCallback, useEffect, useState } from "react";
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

const initials = (n?: string | null) => (n ?? "?").split(" ").map((x) => x[0]).slice(0, 2).join("").toUpperCase();
const ago = (d: string) => {
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  return m < 60 ? `${Math.max(m, 1)} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

export default function Approvals() {
  const { active, isAdmin } = useSession();
  const [rows, setRows] = useState<Row[]>([]);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!active) return;
    const { data } = await supabase()
      .from("memberships")
      .select("id,role,resident_type,status,created_at,profiles(full_name,email,phone),flats(flat_number)")
      .eq("association_id", active.association_id)
      .order("created_at", { ascending: false });
    setRows((data ?? []) as unknown as Row[]);
  }, [active]);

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
