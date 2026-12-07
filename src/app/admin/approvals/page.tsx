"use client";
import { useCallback, useEffect, useState } from "react";
import { useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";

type Row = {
  id: string;
  role: string;
  resident_type: string | null;
  status: string;
  profiles: { full_name: string | null; email: string | null; phone: string | null } | null;
  flats: { flat_number: string } | null;
};

export default function Approvals() {
  const { active, isAdmin } = useSession();
  const [rows, setRows] = useState<Row[]>([]);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!active) return;
    const { data } = await supabase()
      .from("memberships")
      .select("id,role,resident_type,status,profiles(full_name,email,phone),flats(flat_number)")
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
      <h1 className="text-lg font-semibold">Signup requests</h1>
      {err && <p className="text-sm text-danger">{err}</p>}
      {pending.length === 0 && <p className="text-sm text-muted">No pending requests.</p>}
      {pending.map((r) => (
        <div key={r.id} className="card flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-medium">{r.profiles?.full_name ?? "Unnamed"} · Flat {r.flats?.flat_number}</div>
            <div className="text-xs text-muted">{r.resident_type} · {r.profiles?.email} {r.profiles?.phone}</div>
          </div>
          <div className="flex gap-2">
            <button className="btn" onClick={() => review(r.id, "ACTIVE")}>Approve</button>
            <button className="btn btn-ghost" onClick={() => review(r.id, "REJECTED")}>Reject</button>
          </div>
        </div>
      ))}
      <h2 className="pt-2 font-semibold">Members</h2>
      <div className="overflow-x-auto card p-0">
        <table className="table">
          <thead><tr><th>Name</th><th>Flat</th><th>Role</th><th>Status</th><th /></tr></thead>
          <tbody>
            {others.map((r) => (
              <tr key={r.id}>
                <td>{r.profiles?.full_name ?? r.profiles?.email}</td>
                <td>{r.flats?.flat_number ?? "—"}</td>
                <td>
                  {r.status === "ACTIVE" ? (
                    <select className="rounded border border-border px-1" value={r.role} onChange={(e) => review(r.id, "ACTIVE", e.target.value)}>
                      <option>RESIDENT</option><option>CARETAKER</option><option>ADMIN</option>
                    </select>
                  ) : r.role}
                </td>
                <td><span className={`badge ${r.status === "ACTIVE" ? "badge-ok" : "badge-warn"}`}>{r.status}</span></td>
                <td>{r.status === "ACTIVE" && <button className="text-sm text-danger" onClick={() => review(r.id, "REVOKED")}>Revoke</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
