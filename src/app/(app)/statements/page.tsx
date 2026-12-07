"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useSession } from "@/lib/session";
import { inr, supabase } from "@/lib/supabase";

type Cycle = { id: string; label: string; published_at: string };
type Week = { id: string; week_number: number; net_total_cost: number | null; cost_per_head: number | null };

export default function Statements() {
  const { active, isAdmin } = useSession();
  const base = usePathname().startsWith("/admin") ? "/admin" : "";
  const [cycles, setCycles] = useState<Cycle[]>([]);
  const [locked, setLocked] = useState<Week[]>([]);
  const [sel, setSel] = useState<string[]>([]);
  const [label, setLabel] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!active) return;
    const sb = supabase();
    const [c, w] = await Promise.all([
      sb.from("billing_cycles").select("*").eq("association_id", active.association_id).order("published_at", { ascending: false }),
      sb.from("billing_weeks").select("id,week_number,net_total_cost,cost_per_head").eq("association_id", active.association_id).eq("status", "LOCKED").order("week_number"),
    ]);
    setCycles((c.data ?? []) as Cycle[]);
    setLocked((w.data ?? []) as Week[]);
  }, [active]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function publish(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase().rpc("publish_cycle", { p_assoc: active!.association_id, p_label: label, p_weeks: sel });
    setErr(error?.message ?? null);
    if (!error) { setSel([]); setLabel(""); }
    load();
  }

  if (!active) return <p className="text-muted">Waiting for approval.</p>;

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">Billing statements</h1>
      {isAdmin && (
        <form onSubmit={publish} className="card space-y-3">
          <h2 className="font-medium">Publish a statement</h2>
          {locked.length === 0 && <p className="text-sm text-muted">No locked weeks waiting to be billed.</p>}
          {locked.map((w) => (
            <label key={w.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={sel.includes(w.id)}
                onChange={(e) => setSel(e.target.checked ? [...sel, w.id] : sel.filter((x) => x !== w.id))} />
              Week {w.week_number} · net {inr(w.net_total_cost)} · {inr(w.cost_per_head)}/head
            </label>
          ))}
          <input className="input" placeholder="Label, e.g. March 2026" required value={label} onChange={(e) => setLabel(e.target.value)} />
          {err && <p className="text-sm text-danger">{err}</p>}
          <button className="btn" disabled={sel.length === 0}>Publish statement</button>
        </form>
      )}
      {cycles.map((c) => (
        <Link key={c.id} href={`${base}/statements/${c.id}`} className="card block hover:border-primary">
          <div className="font-medium">{c.label}</div>
          <div className="text-xs text-muted">Published {new Date(c.published_at).toLocaleDateString()}</div>
        </Link>
      ))}
    </div>
  );
}
