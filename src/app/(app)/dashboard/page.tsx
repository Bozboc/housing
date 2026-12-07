"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useSession } from "@/lib/session";

export default function Dashboard() {
  const { active, memberships, isStaff } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (isStaff) router.replace("/admin");
  }, [isStaff, router]);
  const pending = memberships.filter((m) => m.status === "PENDING_APPROVAL");

  if (!active) {
    return (
      <div className="card space-y-2">
        <h1 className="text-lg font-semibold">
          {pending.length ? "Awaiting approval" : "Get started"}
        </h1>
        {pending.length ? (
          <p className="text-sm text-muted">
            Your request for flat {pending.map((p) => p.flats?.flat_number).join(", ")} is pending. An admin will review it shortly.
          </p>
        ) : (
          <Link className="btn" href="/onboarding">Join a flat or register a society</Link>
        )}
      </div>
    );
  }

  const mods = active.associations?.enabled_modules ?? {};
  return (
    <div className="space-y-4">
      <div className="card">
        <h1 className="text-lg font-semibold">{active.associations?.name}</h1>
        <p className="text-sm text-muted">
          {active.role}
          {active.flats ? ` · Flat ${active.flats.flat_number}` : ""}
        </p>
      </div>
      {mods.water_tanker_billing && (
        <Link href="/water" className="card block hover:border-primary">
          <h2 className="font-semibold">Water tanker billing</h2>
          <p className="text-sm text-muted">Submit headcount, view tankers and your bills</p>
        </Link>
      )}
    </div>
  );
}
