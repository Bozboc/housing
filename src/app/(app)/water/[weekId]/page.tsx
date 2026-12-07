"use client";
import { use, useCallback, useEffect, useState } from "react";
import { Lock, LockOpen, Plus, X } from "lucide-react";
import { useSession } from "@/lib/session";
import { inr, supabase } from "@/lib/supabase";

type Week = {
  id: string; week_number: number; start_date: string; end_date: string; status: "OPEN" | "LOCKED" | "BILLED";
  gross_cost: number | null; prev_balance: number; net_total_cost: number | null;
  total_headcount: number | null; cost_per_head: number | null; carry_forward_balance: number | null;
};
type Tanker = { id: string; delivery_date: string; amount: number; vendor_name: string | null; invoice_number: string | null };
type HC = { id: string; flat_id: string; count: number | null; updated_at: string; flats: { flat_number: string } | null };

const fmt = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

export default function WeekPage({ params }: { params: Promise<{ weekId: string }> }) {
  const { weekId } = use(params);
  const { isAdmin, isStaff } = useSession();
  const [week, setWeek] = useState<Week | null>(null);
  const [tankers, setTankers] = useState<Tanker[]>([]);
  const [hcs, setHcs] = useState<HC[]>([]);
  const [onlyBlank, setOnlyBlank] = useState(false);
  const [adding, setAdding] = useState(false);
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
    setAdding(false);
  }

  async function lock() {
    const blank = hcs.filter((h) => h.count === null).length;
    if (blank > 0 && !confirm(`${blank} flat(s) are still unreported and will be billed as 0. Lock anyway?`)) return;
    const { error } = await supabase().rpc("lock_week", { p_week: weekId });
    setErr(error?.message ?? null);
    setNote(error ? null : "Week locked.");
    load();
  }

  if (!week) return <p className="text-muted">Loading…</p>;
  const open = week.status === "OPEN";
  const unreported = hcs.filter((h) => h.count === null).length;
  const shown = onlyBlank ? hcs.filter((h) => h.count === null) : hcs;

  // Live estimate while OPEN (server recomputes the real numbers on lock)
  const gross = tankers.reduce((s, x) => s + Number(x.amount), 0);
  const heads = hcs.reduce((s, h) => s + (h.count ?? 0), 0);
  const adjusted = gross - Number(week.prev_balance);
  const estNet = adjusted > 0 ? Math.ceil(adjusted) : 0;
  const estRate = heads > 0 && estNet > 0 ? Math.ceil((estNet / heads) * 100) / 100 : 0;

  const summary = open
    ? [["Gross", inr(gross)], ["Previous balance", inr(week.prev_balance)], ["Net (rounded up)", inr(estNet)], ["Total heads", String(heads)], ["Per head", inr(estRate)]]
    : [["Gross", inr(week.gross_cost)], ["Previous balance", inr(week.prev_balance)], ["Net (rounded up)", inr(week.net_total_cost)], ["Total heads", String(week.total_headcount)], ["Per head", inr(week.cost_per_head)], ["Carry-forward", inr(week.carry_forward_balance)]];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Week {week.week_number}</h1>
        <span className="text-muted">{fmt(week.start_date)} – {fmt(week.end_date)}</span>
        <span className={`badge ${open ? "badge-warn" : week.status === "BILLED" ? "badge-ok" : ""}`}>{open ? "Open" : week.status === "LOCKED" ? "Locked" : "Billed"}</span>
      </div>
      {err && <p className="card !border-red-200 !bg-red-50 text-sm text-danger">{err}</p>}
      {note && <p className="card !border-green-200 !bg-green-50 text-sm text-ok">{note}</p>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_240px]">
        <div className="space-y-4">
          <section className="card">
            <div className="flex items-center justify-between">
              <b className="font-semibold">Tankers</b>
              {isStaff && open && <button className="btn btn-ghost btn-sm" onClick={() => setAdding(!adding)}><Plus size={14} /> Add</button>}
            </div>
            {tankers.length === 0 && <p className="py-2 text-sm text-muted">No tankers logged yet.</p>}
            {tankers.map((x) => (
              <div key={x.id} className="row text-sm">
                <span>{fmt(x.delivery_date)}{x.vendor_name && ` · ${x.vendor_name}`}{x.invoice_number && <span className="text-muted"> · #{x.invoice_number}</span>}</span>
                <span className="flex items-center gap-3">
                  <b className="font-medium">{inr(x.amount)}</b>
                  {isStaff && open && <button aria-label="Remove tanker" className="text-muted hover:text-danger" onClick={() => run(supabase().from("tanker_entries").delete().eq("id", x.id))}><X size={15} /></button>}
                </span>
              </div>
            ))}
            {isStaff && open && adding && (
              <form onSubmit={addTanker} className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-3 sm:grid-cols-4">
                <input className="input" type="date" required value={t.delivery_date} onChange={(e) => setT({ ...t, delivery_date: e.target.value })} />
                <input className="input" type="number" step="0.01" min="0" placeholder="Cost (₹)" required value={t.amount} onChange={(e) => setT({ ...t, amount: e.target.value })} />
                <input className="input" placeholder="Vendor" value={t.vendor_name} onChange={(e) => setT({ ...t, vendor_name: e.target.value })} />
                <input className="input" placeholder="Invoice #" value={t.invoice_number} onChange={(e) => setT({ ...t, invoice_number: e.target.value })} />
                <button className="btn col-span-2 sm:col-span-4">Save tanker</button>
              </form>
            )}
          </section>

          <section className="card">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <b className="font-semibold">Headcount {isStaff && unreported > 0 && <span className="badge badge-warn ml-1">{unreported} unreported</span>}</b>
              {isStaff && open && (
                <div className="flex gap-2">
                  <button className={`btn btn-sm ${onlyBlank ? "" : "btn-ghost"}`} onClick={() => setOnlyBlank(!onlyBlank)}>Unreported only</button>
                  <button className="btn btn-ghost btn-sm" onClick={async () => {
                    const { data, error } = await supabase().rpc("copy_previous_week", { p_week: weekId });
                    setErr(error?.message ?? null);
                    setNote(error ? null : `Copied ${data} flat(s) from the previous week.`);
                    load();
                  }}>Copy last week</button>
                </div>
              )}
            </div>
            <p className="mb-3 text-xs text-muted">Blank means unreported. Enter 0 if the flat is away or vacant.</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {shown.map((h) => (
                <label key={h.id} className={`chip ${h.count === null ? "unreported" : ""}`}>
                  <b className="text-sm font-medium">{h.flats?.flat_number}</b>
                  <input
                    className="w-14 rounded-md border border-border px-1.5 py-1 text-right text-sm"
                    type="number" min={0} inputMode="numeric" placeholder="—" disabled={!open}
                    defaultValue={h.count ?? ""} key={`${h.id}-${h.count}`}
                    onBlur={(e) => (e.target.value === (h.count?.toString() ?? "") ? null : saveCount(h.id, e.target.value))}
                  />
                </label>
              ))}
            </div>
          </section>
        </div>

        <aside className="card h-fit lg:sticky lg:top-4">
          <p className="text-xs text-muted">{open ? "Live preview" : "Frozen calculation"}</p>
          {summary.map(([k, v]) => (
            <div key={k} className="row text-sm"><span className="text-muted">{k}</span><b className="font-medium">{v}</b></div>
          ))}
          {isAdmin && open && <button className="btn mt-3 w-full" onClick={lock}><Lock size={15} /> Lock week</button>}
          {isAdmin && !open && (
            <button className="btn btn-ghost mt-3 w-full" onClick={() => confirm("Unlock this week? This is audit-logged.") && run(supabase().rpc("unlock_week", { p_week: weekId }), "Week unlocked.")}>
              <LockOpen size={15} /> Unlock
            </button>
          )}
        </aside>
      </div>
    </div>
  );
}
