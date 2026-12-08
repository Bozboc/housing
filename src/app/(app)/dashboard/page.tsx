"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import HeadcountCard, { type OpenWeek } from "@/components/HeadcountCard";
import { useSession } from "@/lib/session";
import { inr, supabase } from "@/lib/supabase";

type Invoice = { id: string; grand_total: number; payment_status: string; billing_cycles: { label: string } | null; flats: { flat_number: string } | null };

export default function Dashboard() {
  const { active, memberships, isStaff, fullName, myFlatIds } = useSession();
  const router = useRouter();
  const [weeks, setWeeks] = useState<OpenWeek[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);

  useEffect(() => {
    if (isStaff) router.replace("/admin");
  }, [isStaff, router]);

  useEffect(() => {
    if (!active || isStaff) return;
    const sb = supabase();
    sb.from("billing_weeks").select("id,week_number,start_date,end_date").eq("association_id", active.association_id).eq("status", "OPEN")
      .order("week_number", { ascending: false }).limit(4).then(({ data }: { data: OpenWeek[] | null }) => setWeeks(data ?? []));
    sb.from("flat_invoices").select("id,grand_total,payment_status,billing_cycles(label),flats(flat_number)").order("id", { ascending: false }).limit(3)
      .then(({ data }: { data: unknown }) => setInvoices((data ?? []) as Invoice[]));
  }, [active, isStaff]);

  const pending = memberships.filter((m) => m.status === "PENDING_APPROVAL");
  if (!active) {
    return (
      <div className="card space-y-3 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-soft text-primary"><Clock size={22} /></div>
        <h1 className="text-lg font-semibold">{pending.length ? "Waiting for approval" : "Get started"}</h1>
        {pending.length ? (
          <p className="text-sm text-muted">Your request for flat {pending.map((p) => p.flats?.flat_number).join(", ")} is with the society admin. You&apos;ll see your dashboard as soon as it&apos;s approved.</p>
        ) : (
          <>
            <p className="text-sm text-muted">Joining a society? Open the invite link your admin sent you.</p>
            <Link className="btn" href="/onboarding">Register a society</Link>
          </>
        )}
      </div>
    );
  }

  const flats = memberships.filter((m) => m.status === "ACTIVE" && m.flat_id && myFlatIds.includes(m.flat_id));
  return (
    <>
      <h1 className="text-xl font-semibold">Hi {fullName.split(" ")[0] || "there"}</h1>
      {weeks.length === 0 && <p className="card text-sm text-muted">No weeks are open for headcount right now.</p>}
      {weeks.flatMap((w) =>
        flats.map((f) => <HeadcountCard key={`${w.id}-${f.flat_id}`} week={w} flatId={f.flat_id!} flatNumber={f.flats?.flat_number ?? ""} />),
      )}
      {invoices.length > 0 && (
        <div className="card">
          <b className="font-semibold">Your recent bills</b>
          {invoices.map((i) => (
            <div key={i.id} className="row">
              <span><span className="font-medium">{i.billing_cycles?.label}</span><span className="block text-xs text-muted">Flat {i.flats?.flat_number}</span></span>
              <span className="text-right"><b className="font-semibold">{inr(i.grand_total)}</b>
                <span className={`badge ml-2 ${i.payment_status === "PAID" ? "badge-ok" : "badge-slate"}`}>{i.payment_status === "PAID" ? "Paid" : i.payment_status === "PARTIAL" ? "Partial" : "Unpaid"}</span></span>
            </div>
          ))}
          <Link href="/statements" className="mt-2 block text-sm font-medium text-primary">See all bills</Link>
        </div>
      )}
    </>
  );
}
