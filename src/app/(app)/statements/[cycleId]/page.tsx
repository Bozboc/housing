"use client";
import { use, useCallback, useEffect, useMemo, useState } from "react";
import { useSession } from "@/lib/session";
import { inr, supabase } from "@/lib/supabase";

type Week = {
  id: string; week_number: number; gross_cost: number; prev_balance: number;
  net_total_cost: number; total_headcount: number; cost_per_head: number; carry_forward_balance: number;
};
type HC = { week_id: string; flat_id: string; count: number | null };
type Inv = { id: string; flat_id: string; grand_total: number; payment_status: "UNPAID" | "PAID" | "PARTIAL"; payment_note: string | null; flats: { flat_number: string } | null };

export default function Cycle({ params }: { params: Promise<{ cycleId: string }> }) {
  const { cycleId } = use(params);
  const { isAdmin, isStaff, myFlatIds } = useSession();
  const [label, setLabel] = useState("");
  const [weeks, setWeeks] = useState<Week[]>([]);
  const [hcs, setHcs] = useState<HC[]>([]);
  const [invs, setInvs] = useState<Inv[]>([]);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    const sb = supabase();
    const [c, cw, inv] = await Promise.all([
      sb.from("billing_cycles").select("label").eq("id", cycleId).single(),
      sb.from("billing_cycle_weeks").select("week_id").eq("cycle_id", cycleId),
      sb.from("flat_invoices").select("id,flat_id,grand_total,payment_status,payment_note,flats(flat_number)").eq("cycle_id", cycleId),
    ]);
    setLabel(c.data?.label ?? "");
    const ids = ((cw.data ?? []) as { week_id: string }[]).map((x) => x.week_id);
    const [w, h] = await Promise.all([
      sb.from("billing_weeks").select("*").in("id", ids).order("week_number"),
      sb.from("headcounts").select("week_id,flat_id,count").in("week_id", ids),
    ]);
    setWeeks((w.data ?? []) as Week[]);
    setHcs((h.data ?? []) as HC[]);
    const rows = ((inv.data ?? []) as unknown as Inv[]).sort((a, b) =>
      (a.flats?.flat_number ?? "").localeCompare(b.flats?.flat_number ?? "", undefined, { numeric: true }));
    setInvs(rows);
  }, [cycleId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const count = useMemo(() => {
    const m = new Map<string, number>();
    hcs.forEach((h) => m.set(`${h.week_id}:${h.flat_id}`, h.count ?? 0));
    return (w: string, f: string) => m.get(`${w}:${f}`) ?? 0;
  }, [hcs]);

  function exportCsv() {
    const head = ["Flat", ...weeks.flatMap((w) => [`W${w.week_number} heads`, `W${w.week_number} bill`]), "Grand total", "Status"];
    const rows = invs.map((i) => [
      i.flats?.flat_number,
      ...weeks.flatMap((w) => [count(w.id, i.flat_id), (count(w.id, i.flat_id) * w.cost_per_head).toFixed(2)]),
      i.grand_total, i.payment_status,
    ]);
    const csv = [head, ...rows].map((r) => r.join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `${label || "statement"}.csv`;
    a.click();
  }

  async function setStatus(id: string, status: string) {
    const { error } = await supabase().rpc("set_payment_status", { p_invoice: id, p_status: status });
    setErr(error?.message ?? null);
    load();
  }

  const mine = invs.filter((i) => myFlatIds.includes(i.flat_id));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">{label}</h1>
        {isStaff && (
          <div className="no-print flex gap-2">
            <button className="btn btn-ghost" onClick={exportCsv}>CSV</button>
            <button className="btn btn-ghost" onClick={() => window.print()}>PDF / Print</button>
          </div>
        )}
      </div>
      {err && <p className="text-sm text-danger">{err}</p>}

      {mine.map((i) => (
        <div key={i.id} className="card space-y-2">
          <div className="flex items-center justify-between">
            <b>Flat {i.flats?.flat_number} — {inr(i.grand_total)}</b>
            <span className={`badge ${i.payment_status === "PAID" ? "badge-ok" : "badge-warn"}`}>{i.payment_status}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Week</th><th>Tanker cost</th><th>Prev bal.</th><th>Net</th><th>Building heads</th><th>Rate/head</th><th>Your heads</th><th>Your bill</th></tr></thead>
              <tbody>
                {weeks.map((w) => (
                  <tr key={w.id}>
                    <td>{w.week_number}</td><td>{inr(w.gross_cost)}</td><td>{inr(w.prev_balance)}</td><td>{inr(w.net_total_cost)}</td>
                    <td>{w.total_headcount}</td><td>{inr(w.cost_per_head)}</td>
                    <td>{count(w.id, i.flat_id)}</td><td>{inr(count(w.id, i.flat_id) * w.cost_per_head)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      {isStaff && (
        <div className="overflow-x-auto card p-0">
          <table className="table">
            <thead>
              <tr>
                <th>Flat</th>
                {weeks.map((w) => <th key={w.id} colSpan={2}>Week {w.week_number}</th>)}
                <th>Grand total</th>
                <th className="no-print">Payment</th>
              </tr>
              <tr>
                <th />
                {weeks.map((w) => <><th key={`${w.id}h`}>Heads</th><th key={`${w.id}b`}>Bill</th></>)}
                <th /><th className="no-print" />
              </tr>
            </thead>
            <tbody>
              {invs.map((i) => (
                <tr key={i.id}>
                  <td><b>{i.flats?.flat_number}</b></td>
                  {weeks.map((w) => <><td key={`${w.id}h`}>{count(w.id, i.flat_id)}</td><td key={`${w.id}b`}>{(count(w.id, i.flat_id) * w.cost_per_head).toFixed(2)}</td></>)}
                  <td><b>{inr(i.grand_total)}</b></td>
                  <td className="no-print">
                    {isAdmin ? (
                      <select className="rounded border border-border px-1" value={i.payment_status} onChange={(e) => setStatus(i.id, e.target.value)}>
                        <option>UNPAID</option><option>PAID</option><option>PARTIAL</option>
                      </select>
                    ) : i.payment_status}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th>Total</th>
                {weeks.map((w) => <><th key={`${w.id}h`}>{w.total_headcount}</th><th key={`${w.id}b`}>{inr(w.net_total_cost)}</th></>)}
                <th>{inr(invs.reduce((s, i) => s + Number(i.grand_total), 0))}</th><th className="no-print" />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
