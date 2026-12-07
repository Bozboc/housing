"use client";
import { useCallback, useEffect, useState } from "react";
import { Check, Minus, Plus } from "lucide-react";
import { supabase } from "@/lib/supabase";

export type OpenWeek = { id: string; week_number: number; start_date: string; end_date: string };

const fmt = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

// One flat's headcount for one OPEN week, big tap-friendly stepper.
export default function HeadcountCard({ week, flatId, flatNumber }: { week: OpenWeek; flatId: string; flatNumber: string }) {
  const [row, setRow] = useState<{ id: string; count: number | null } | null>(null);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase().from("headcounts").select("id,count").eq("week_id", week.id).eq("flat_id", flatId).maybeSingle();
    setRow(data);
  }, [week.id, flatId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function set(n: number) {
    if (!row) return;
    const next = Math.max(0, n);
    setRow({ ...row, count: next });
    setSaved(false);
    const { error } = await supabase().from("headcounts").update({ count: next }).eq("id", row.id);
    setErr(error?.message ?? null);
    setSaved(!error);
  }

  const count = row?.count ?? null;
  return (
    <div className="card">
      <div className="flex items-center justify-between">
        <b className="font-semibold">Week {week.week_number}</b>
        <span className="badge badge-warn">Open</span>
      </div>
      <p className="text-xs text-muted">{fmt(week.start_date)} – {fmt(week.end_date)}</p>
      <p className="mt-3 text-sm">How many people stayed in flat {flatNumber}?</p>
      <div className="stepper">
        <button aria-label="Fewer" disabled={!row || count === 0} onClick={() => set((count ?? 1) - 1)}><Minus size={18} /></button>
        <output>{count ?? "—"}</output>
        <button className="plus" aria-label="More" disabled={!row} onClick={() => set((count ?? 0) + 1)}><Plus size={18} /></button>
      </div>
      <p className="text-center text-xs text-muted">
        {err ? <span className="text-danger">{err}</span>
          : saved ? <span className="inline-flex items-center gap-1"><Check size={13} className="text-ok" /> Saved · enter 0 if away</span>
          : count === null ? "Not reported yet" : "Enter 0 if away"}
      </p>
    </div>
  );
}
