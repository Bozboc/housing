"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Droplets, House, Receipt, ShieldCheck, User } from "lucide-react";
import { SessionProvider, useSession } from "@/lib/session";

const initials = (n: string) => n.split(" ").map((x) => x[0]).slice(0, 2).join("").toUpperCase() || "?";

// Resident area (owners and tenants): top bar + bottom tab bar, phone-first.
function Shell({ children }: { children: ReactNode }) {
  const { active, isStaff, fullName } = useSession();
  const path = usePathname();
  const mods = active?.associations?.enabled_modules ?? {};
  const tabs = [
    { href: "/dashboard", label: "Home", icon: House, show: true },
    { href: "/water", label: "Water", icon: Droplets, show: !!mods.water_tanker_billing },
    { href: "/statements", label: "Bills", icon: Receipt, show: !!mods.water_tanker_billing },
    { href: "/profile", label: "Profile", icon: User, show: true },
  ].filter((t) => t.show);

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-lg flex-col bg-background">
      <header className="no-print flex items-center justify-between border-b border-border bg-surface px-4 py-3">
        <div>
          <div className="font-semibold">{active?.associations?.name ?? "My Housing"}</div>
          {active?.flats && <div className="text-xs text-muted">Flat {active.flats.flat_number}{active.resident_type ? ` · ${active.resident_type === "OWNER" ? "Owner" : "Tenant"}` : ""}</div>}
        </div>
        <div className="flex items-center gap-3">
          {isStaff && <Link href="/admin" className="flex items-center gap-1 text-sm font-medium text-primary"><ShieldCheck size={16} /> Admin</Link>}
          <span className="avatar">{initials(fullName)}</span>
        </div>
      </header>
      <main className="flex-1 space-y-3 p-4 pb-24">{children}</main>
      <nav className="no-print fixed bottom-0 left-1/2 flex w-full max-w-lg -translate-x-1/2 justify-around border-t border-border bg-surface pb-2 pt-1.5">
        {tabs.map((t) => {
          const on = path.startsWith(t.href);
          return (
            <Link key={t.href} href={t.href} className={`flex flex-col items-center gap-0.5 px-4 py-1 text-[11px] ${on ? "font-medium text-primary" : "text-muted"}`}>
              <t.icon size={21} />
              {t.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <Shell>{children}</Shell>
    </SessionProvider>
  );
}
