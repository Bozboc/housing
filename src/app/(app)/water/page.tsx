"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import HeadcountCard from "@/components/HeadcountCard";
import { useSession } from "@/lib/session";
import { inr, supabase } from "@/lib/supabase";

type Week = {
  id: string; week_number: number; start_date: string; end_date: string;
  status: "OPEN" | "LOCKED" | "BILLED"; net_total_cost: number | null; cost_per_head: number | null;
};

const pill = { OPEN: "badge-warn", LOCKED: "", BILLED: "badge-ok" } as const;
const fmt = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

export default function Water() {
  const { active, isStaff, memberships, myFlatIds } = useSession();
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

  if (!active) return <p className="card text-sm text-muted">Waiting for approval.</p>;

  const open = weeks.filter((w) => w.status === "OPEN");
  const past = weeks.filter((w) => w.status !== "OPEN");
  const myFlats = memberships.filter((m) => m.status === "ACTIVE" && m.flat_id && myFlatIds.includes(m.flat_id));

  const list = (items: Week[]) =>
    items.map((w) => (
      <Link key={w.id} href={`${base}/water/${w.id}`} className="card flex items-center justify-between !p-3 hover:border-primary">
        <div>
          <div className="font-medium">Week {w.week_number}</div>
          <div className="text-xs text-muted">{fmt(w.start_date)} – {fmt(w.end_date)}</div>
        </div>
        <div className="flex items-center gap-2">
          <div className="text-right">
            <span className={`badge ${pill[w.status]}`}>{w.status === "OPEN" ? "Open" : w.status === "LOCKED" ? "Locked" : "Billed"}</span>
            {w.status !== "OPEN" && <div className="mt-0.5 text-xs text-muted">{inr(w.cost_per_head)} / head</div>}
          </div>
          <ChevronRight size={16} className="text-muted" />
        </div>
      </Link>
    ));

  if (!isStaff) {
    return (
      <>
        <h1 className="text-xl font-semibold">Water</h1>
        {open.length === 0 && <p className="card text-sm text-muted">No weeks are open for headcount right now.</p>}
        {open.flatMap((w) => myFlats.map((f) => <HeadcountCard key={`${w.id}-${f.flat_id}`} week={w} flatId={f.flat_id!} flatNumber={f.flats?.flat_number ?? ""} />))}
        {past.length > 0 && <h2 className="pt-2 text-sm font-medium text-muted">Past weeks</h2>}
        {list(past)}
      </>
    );
  }

  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">Water weeks</h1>
      <form onSubmit={addWeek} className="card flex flex-wrap items-end gap-3">
        <label className="text-sm text-muted">New week starting
          <input className="input mt-1" type="date" required value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <button className="btn"><Plus size={16} /> Add week</button>
        {err && <p className="w-full text-sm text-danger">{err}</p>}
      </form>
      {weeks.length === 0 && <p className="text-sm text-muted">No weeks yet. Add the first one above.</p>}
      <div className="grid gap-2 sm:grid-cols-2">{list(weeks)}</div>
    </div>
  );
}
