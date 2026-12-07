"use client";
import { use, useCallback, useEffect, useState } from "react";
import { useSession } from "@/lib/session";
import { inr, supabase } from "@/lib/supabase";

type Week = {
  id: string; week_number: number; start_date: string; end_date: string; status: "OPEN" | "LOCKED" | "BILLED";
  gross_cost: number | null; prev_balance: number; net_total_cost: number | null;
  total_headcount: number | null; cost_per_head: number | null; carry_forward_balance: number | null;
};
type Tanker = { id: string; delivery_date: string; amount: number; vendor_name: string | null; invoice_number: string | null };
type HC = { id: string; flat_id: string; count: number | null; updated_at: string; flats: { flat_number: string } | null };

export default function WeekPage({ params }: { params: Promise<{ weekId: string }> }) {
  const { weekId } = use(params);
  const { isAdmin, isStaff } = useSession();
  const [week, setWeek] = useState<Week | null>(null);
  const [tankers, setTankers] = useState<Tanker[]>([]);
  const [hcs, setHcs] = useState<HC[]>([]);
  const [onlyBlank, setOnlyBlank] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [t, setT] = useState({ delivery_date: "", amount: "", vendor_name: "", invoice_number: "" });

  const load = useCallback(async () => {
    const sb = supabase();
    const [w, tk, h] = await Promise.all([
      sb.from("billing_weeks").select("*").eq("id", weekId).single(),
      sb.from("tanker_entries").select("*").eq("week_id", weekId).order("delivery_date"),
      sb.from("headcounts").select("id,flat_id,count,updated_at,flats(flat_number)").eq("week_id", weekId),
    ]);
    setWeek(w.data as Week | null);
    setTankers((tk.data ?? []) as Tanker[]);
    const rows = ((h.data ?? []) as unknown as HC[]).sort((a, b) =>
      (a.flats?.flat_number ?? "").localeCompare(b.flats?.flat_number ?? "", undefined, { numeric: true }));
    setHcs(rows);
  }, [weekId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const run = async (p: PromiseLike<{ error: { message: string } | null }>, ok?: string) => {
    const { error } = await p;
    setErr(error?.message ?? null);
    setNote(error ? null : (ok ?? null));
    await load();
  };

  const saveCount = (id: string, v: string) =>
    run(supabase().from("headcounts").update({ count: v === "" ? null : Math.max(0, Math.floor(Number(v))) }).eq("id", id));

  async function addTanker(e: React.FormEvent) {
    e.preventDefault();
    await run(supabase().from("tanker_entries").insert({
      week_id: weekId, delivery_date: t.delivery_date, amount: Number(t.amount),
      vendor_name: t.vendor_name || null, invoice_number: t.invoice_number || null,
    }));
    setT({ delivery_date: "", amount: "", vendor_name: "", invoice_number: "" });
  }

  async function lock() {
    const unreported = hcs.filter((h) => h.count === null).length;
    if (unreported > 0 && !confirm(`${unreported} flat(s) are still unreported and will be billed as 0. Lock anyway?`)) return;
    const { error } = await supabase().rpc("lock_week", { p_week: weekId });
    setErr(error?.message ?? null);
    setNote(error ? null : "Week locked.");
    load();
  }

  if (!week) return <p className="text-muted">Loading…</p>;
  const open = week.status === "OPEN";
  const unreported = hcs.filter((h) => h.count === null).length;
  const shown = onlyBlank ? hcs.filter((h) => h.count === null) : hcs;
  const gross = tankers.reduce((s, x) => s + Number(x.amount), 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Week {week.week_number}</h1>
          <p className="text-xs text-muted">{week.start_date} → {week.end_date}</p>
        </div>
        <span className={`badge ${open ? "badge-warn" : week.status === "BILLED" ? "badge-ok" : ""}`}>{week.status}</span>
      </div>
      {err && <p className="card text-sm text-danger">{err}</p>}
      {note && <p className="card text-sm text-ok">{note}</p>}

      {!open && (
        <div className="card grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
          <div>Gross tanker cost<b className="block">{inr(week.gross_cost)}</b></div>
          <div>Previous balance<b className="block">{inr(week.prev_balance)}</b></div>
          <div>Net total (rounded up)<b className="block">{inr(week.net_total_cost)}</b></div>
          <div>Total headcount<b className="block">{week.total_headcount}</b></div>
          <div>Cost per head<b className="block">{inr(week.cost_per_head)}</b></div>
          <div>Carry-forward<b className="block">{inr(week.carry_forward_balance)}</b></div>
        </div>
      )}

      <section className="card space-y-3">
        <h2 className="font-semibold">Tanker deliveries <span className="font-normal text-muted">· total {inr(gross)}</span></h2>
        {tankers.length === 0 && <p className="text-sm text-muted">No tankers logged.</p>}
        {tankers.map((x) => (
          <div key={x.id} className="flex items-center justify-between border-b border-border pb-2 text-sm">
            <span>{x.delivery_date} {x.vendor_name && `· ${x.vendor_name}`} {x.invoice_number && `· #${x.invoice_number}`}</span>
            <span className="flex items-center gap-3">
              <b>{inr(x.amount)}</b>
              {isStaff && open && <button className="text-danger" onClick={() => run(supabase().from("tanker_entries").delete().eq("id", x.id))}>✕</button>}
            </span>
          </div>
        ))}
        {isStaff && open && (
          <form onSubmit={addTanker} className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <input className="input" type="date" required value={t.delivery_date} onChange={(e) => setT({ ...t, delivery_date: e.target.value })} />
            <input className="input" type="number" step="0.01" min="0" placeholder="Cost" required value={t.amount} onChange={(e) => setT({ ...t, amount: e.target.value })} />
            <input className="input" placeholder="Vendor" value={t.vendor_name} onChange={(e) => setT({ ...t, vendor_name: e.target.value })} />
            <input className="input" placeholder="Invoice #" value={t.invoice_number} onChange={(e) => setT({ ...t, invoice_number: e.target.value })} />
            <button className="btn">Add</button>
          </form>
        )}
      </section>

      <section className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Headcount {isStaff && <span className="font-normal text-muted">· {unreported} unreported</span>}</h2>
          {isStaff && open && (
            <div className="flex flex-wrap gap-2">
              <label className="flex items-center gap-1 text-sm">
                <input type="checkbox" checked={onlyBlank} onChange={(e) => setOnlyBlank(e.target.checked)} /> Unreported only
              </label>
              <button className="btn btn-ghost" onClick={async () => {
                const { data, error } = await supabase().rpc("copy_previous_week", { p_week: weekId });
                setErr(error?.message ?? null);
                setNote(error ? null : `Copied ${data} flat(s) from previous week.`);
                load();
              }}>Copy previous week</button>
            </div>
          )}
        </div>
        <p className="text-xs text-muted">Leave blank = unreported. Enter 0 if the flat is away or vacant.</p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((h) => (
            <label key={h.id} className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
              <span>
                <b>Flat {h.flats?.flat_number}</b>
                {h.count === null && <span className="badge badge-warn ml-2">Unreported</span>}
              </span>
              <input
                className="w-20 rounded border border-border px-2 py-1 text-right"
                type="number" min={0} inputMode="numeric" disabled={!open}
                defaultValue={h.count ?? ""} key={`${h.id}-${h.count}`}
                onBlur={(e) => (e.target.value === (h.count?.toString() ?? "") ? null : saveCount(h.id, e.target.value))}
              />
            </label>
          ))}
        </div>
      </section>

      {isAdmin && (
        <div className="flex gap-2">
          {open && <button className="btn" onClick={lock}>Lock week &amp; calculate</button>}
          {!open && <button className="btn btn-ghost" onClick={() => confirm("Unlock this week? This is audit-logged.") && run(supabase().rpc("unlock_week", { p_week: weekId }), "Week unlocked.")}>Unlock</button>}
        </div>
      )}
    </div>
  );
}
