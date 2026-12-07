"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { SessionProvider, useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";

function Guarded({ children }: { children: ReactNode }) {
  const { active, isAdmin, isStaff } = useSession();
  const path = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!isStaff) router.replace("/dashboard"); // residents have no business here
  }, [isStaff, router]);

  if (!isStaff) return <div className="p-8 text-center text-muted">Redirecting…</div>;

  const mods = active?.associations?.enabled_modules ?? {};
  const links = [
    { href: "/admin", label: "Overview", show: true, exact: true },
    { href: "/admin/water", label: "Water", show: !!mods.water_tanker_billing },
    { href: "/admin/statements", label: "Bills", show: !!mods.water_tanker_billing },
    { href: "/admin/approvals", label: "Approvals", show: isAdmin },
    { href: "/admin/flats", label: "Flats", show: isAdmin },
    { href: "/admin/settings", label: "Modules", show: isAdmin },
  ].filter((l) => l.show);

  return (
    <>
      <header className="no-print sticky top-0 z-10 border-b border-border bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-3">
          <span className="font-bold text-primary">
            {active?.associations?.name} <span className="badge ml-1">{isAdmin ? "Admin" : "Caretaker"}</span>
          </span>
          <div className="flex items-center gap-3 text-sm text-muted">
            <button
              onClick={async () => {
                await supabase().auth.signOut();
                router.replace("/login");
              }}
            >
              Log out
            </button>
          </div>
        </div>
        <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-3 pb-2">
          {links.map((l) => {
            const on = l.exact ? path === l.href : path.startsWith(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                className={`whitespace-nowrap rounded-full px-3 py-1 text-sm ${on ? "bg-primary text-white" : "text-muted hover:bg-slate-100"}`}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-4 p-4">{children}</main>
    </>
  );
}

export default function AdminShell({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <Guarded>{children}</Guarded>
    </SessionProvider>
  );
}
