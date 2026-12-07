"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertTriangle, Lock, UserPlus } from "lucide-react";
import { useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";

type W = { id: string; week_number: number; status: string };

export default function AdminHome() {
  const { active, isAdmin, fullName } = useSession();
  const [flats, setFlats] = useState(0);
  const [pending, setPending] = useState(0);
  const [weeks, setWeeks] = useState<W[]>([]);
  const [reported, setReported] = useState({ done: 0, total: 0 });

  useEffect(() => {
    if (!active) return;
    const sb = supabase();
    const a = active.association_id;
    sb.from("flats").select("id", { count: "exact", head: true }).eq("association_id", a).then(({ count }: { count: number | null }) => setFlats(count ?? 0));
    if (isAdmin)
      sb.from("memberships").select("id", { count: "exact", head: true }).eq("association_id", a).eq("status", "PENDING_APPROVAL")
        .then(({ count }: { count: number | null }) => setPending(count ?? 0));
    sb.from("billing_weeks").select("id,week_number,status").eq("association_id", a).order("week_number", { ascending: false })
      .then(async ({ data }: { data: W[] | null }) => {
        const ws = data ?? [];
        setWeeks(ws);
        const cur = ws.find((w) => w.status === "OPEN");
        if (cur) {
          const { data: hc } = await sb.from("headcounts").select("count").eq("week_id", cur.id);
          const rows = (hc ?? []) as { count: number | null }[];
          setReported({ done: rows.filter((r) => r.count !== null).length, total: rows.length });
        }
      });
  }, [active, isAdmin]);

  const open = weeks.filter((w) => w.status === "OPEN");
  const locked = weeks.filter((w) => w.status === "LOCKED");
  const cur = open[open.length - 1];
  const unreported = reported.total - reported.done;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">{greeting}{fullName ? `, ${fullName.split(" ")[0]}` : ""}</h1>
        <p className="text-sm text-muted">{active?.associations?.name}</p>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="stat"><span className="text-sm text-muted">Flats</span><b>{flats}</b></div>
        {isAdmin && <div className="stat"><span className="text-sm text-muted">Pending approvals</span><b>{pending}</b></div>}
        <div className="stat"><span className="text-sm text-muted">Unreported</span><b className={unreported ? "text-warn" : ""}>{unreported}</b></div>
        <div className="stat"><span className="text-sm text-muted">Open weeks</span><b>{open.length}</b></div>
      </div>

      <div className="card">
        <b className="font-semibold">Needs attention</b>
        {pending === 0 && unreported === 0 && locked.length === 0 && <p className="py-3 text-sm text-muted">You&apos;re all caught up.</p>}
        {isAdmin && pending > 0 && (
          <div className="row"><span className="flex items-center gap-2 text-sm"><UserPlus size={16} className="text-muted" /> {pending} resident{pending > 1 ? "s" : ""} waiting for approval</span>
            <Link href="/admin/approvals" className="btn btn-sm">Review</Link></div>
        )}
        {cur && unreported > 0 && (
          <div className="row"><span className="flex items-center gap-2 text-sm"><AlertTriangle size={16} className="text-warn" /> Week {cur.week_number} has {unreported} unreported flat{unreported > 1 ? "s" : ""}</span>
            <Link href={`/admin/water/${cur.id}`} className="btn btn-ghost btn-sm">Open week</Link></div>
        )}
        {isAdmin && locked.length > 0 && (
          <div className="row"><span className="flex items-center gap-2 text-sm"><Lock size={16} className="text-muted" /> {locked.length} locked week{locked.length > 1 ? "s" : ""} ready to bill</span>
            <Link href="/admin/statements" className="btn btn-ghost btn-sm">Publish</Link></div>
        )}
      </div>

      {cur && (
        <div className="card">
          <div className="mb-2 flex justify-between text-sm"><b className="font-semibold">Week {cur.week_number} headcount</b><span className="text-muted">{reported.done} of {reported.total} reported</span></div>
          <div className="bar"><i style={{ width: `${reported.total ? (reported.done / reported.total) * 100 : 0}%` }} /></div>
        </div>
      )}
    </div>
  );
}
