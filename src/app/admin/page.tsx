"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";

export default function AdminHome() {
  const { active, isAdmin } = useSession();
  const [pending, setPending] = useState(0);
  const [openWeeks, setOpenWeeks] = useState(0);

  useEffect(() => {
    if (!active) return;
    const sb = supabase();
    if (isAdmin)
      sb.from("memberships").select("id", { count: "exact", head: true })
        .eq("association_id", active.association_id).eq("status", "PENDING_APPROVAL")
        .then(({ count }: { count: number | null }) => setPending(count ?? 0));
    sb.from("billing_weeks").select("id", { count: "exact", head: true })
      .eq("association_id", active.association_id).eq("status", "OPEN")
      .then(({ count }: { count: number | null }) => setOpenWeeks(count ?? 0));
  }, [active, isAdmin]);

  const tiles = [
    { href: "/admin/water", title: "Water weeks", sub: `${openWeeks} open`, show: true },
    { href: "/admin/statements", title: "Bills", sub: "Statements and payments", show: true },
    { href: "/admin/approvals", title: "Approvals", sub: `${pending} pending`, show: isAdmin },
    { href: "/admin/flats", title: "Flats", sub: "Directory and occupancy", show: isAdmin },
    { href: "/admin/settings", title: "Modules", sub: "Enable or disable features", show: isAdmin },
  ].filter((t) => t.show);

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">{isAdmin ? "Admin panel" : "Caretaker panel"}</h1>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((t) => (
          <Link key={t.href} href={t.href} className="card hover:border-primary">
            <div className="font-semibold">{t.title}</div>
            <div className="text-sm text-muted">{t.sub}</div>
          </Link>
        ))}
      </div>
    </div>
  );
}
