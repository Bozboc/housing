"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useSession } from "@/lib/session";
import { inr, supabase } from "@/lib/supabase";

type Week = {
  id: string; week_number: number; start_date: string; end_date: string;
  status: "OPEN" | "LOCKED" | "BILLED"; net_total_cost: number | null; cost_per_head: number | null;
};

const badge = { OPEN: "badge-warn", LOCKED: "", BILLED: "badge-ok" } as const;

export default function Water() {
  const { active, isStaff } = useSession();
  const base = usePathname().startsWith("/admin") ? "/admin" : "";
  const [weeks, setWeeks] = useState<Week[]>([]);
  const [start, setStart] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!active) return;
    const { data } = await supabase().from("billing_weeks").select("*").eq("association_id", active.association_id).order("week_number", { ascending: false });
    setWeeks((data ?? []) as Week[]);
  }, [active]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function addWeek(e: React.FormEvent) {
    e.preventDefault();
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    const { error } = await supabase().rpc("create_week", {
      p_assoc: active!.association_id, p_start: start, p_end: end.toISOString().slice(0, 10),
    });
    setErr(error?.message ?? null);
    setStart("");
    load();
  }

  if (!active) return <p className="text-muted">Waiting for approval.</p>;

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">Water billing weeks</h1>
      {isStaff && (
        <form onSubmit={addWeek} className="card flex flex-wrap items-end gap-2">
          <label className="text-sm">New week starting
            <input className="input mt-1" type="date" required value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <button className="btn">Add week</button>
          {err && <p className="w-full text-sm text-danger">{err}</p>}
        </form>
      )}
      {weeks.length === 0 && <p className="text-sm text-muted">No weeks yet.</p>}
      {weeks.map((w) => (
        <Link key={w.id} href={`${base}/water/${w.id}`} className="card flex items-center justify-between hover:border-primary">
          <div>
            <div className="font-medium">Week {w.week_number}</div>
            <div className="text-xs text-muted">{w.start_date} → {w.end_date}</div>
          </div>
          <div className="text-right">
            <span className={`badge ${badge[w.status]}`}>{w.status}</span>
            {w.status !== "OPEN" && <div className="text-xs text-muted">{inr(w.cost_per_head)}/head</div>}
          </div>
        </Link>
      ))}
    </div>
  );
}
