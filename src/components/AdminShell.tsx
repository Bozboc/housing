"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Building, Building2, Droplets, LayoutDashboard, LogOut, Receipt, ToggleRight, UserCheck, UserRound } from "lucide-react";
import { SessionProvider, useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";

function Guarded({ children }: { children: ReactNode }) {
  const { active, isAdmin, isStaff, fullName } = useSession();
  const path = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!isStaff) router.replace("/dashboard"); // residents have no business here
  }, [isStaff, router]);

  if (!isStaff) return <div className="p-8 text-center text-muted">Redirecting…</div>;

  const mods = active?.associations?.enabled_modules ?? {};
  const water = !!mods.water_tanker_billing;
  const links = [
    { href: "/admin", label: "Overview", icon: LayoutDashboard, show: true, exact: true },
    { href: "/admin/water", label: "Water", icon: Droplets, show: water },
    { href: "/admin/statements", label: "Bills", icon: Receipt, show: water },
    { href: "/admin/approvals", label: "Approvals", icon: UserCheck, show: isAdmin },
    { href: "/admin/flats", label: "Flats", icon: Building, show: isAdmin },
    { href: "/admin/settings", label: "Settings", icon: ToggleRight, show: isAdmin },
    { href: "/admin/profile", label: "Profile", icon: UserRound, show: true },
  ].filter((l) => l.show);

  const logout = async () => {
    await supabase().auth.signOut();
    router.replace("/login");
  };

  return (
    <div className="min-h-screen md:flex">
      {/* Sidebar (desktop) */}
      <aside className="no-print hidden w-56 flex-none flex-col border-r border-border bg-surface p-4 md:flex">
        <div className="flex items-center gap-2 font-semibold text-primary"><Building2 size={20} /> My Housing</div>
        <span className="badge mt-2 self-start">{isAdmin ? "Admin" : "Caretaker"}</span>
        <nav className="mt-5 flex-1 space-y-1">
          {links.map((l) => {
            const on = l.exact ? path === l.href : path.startsWith(l.href);
            return (
              <Link key={l.href} href={l.href} className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm ${on ? "bg-soft font-medium text-primary" : "text-slate-600 hover:bg-slate-50"}`}>
                <l.icon size={17} /> {l.label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-border pt-3 text-sm">
          <div className="truncate font-medium">{fullName || "You"}</div>
          <div className="truncate text-xs text-muted">{active?.associations?.name}</div>
          <button onClick={logout} className="mt-2 flex items-center gap-1.5 text-muted hover:text-foreground"><LogOut size={14} /> Log out</button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar (mobile) */}
        <header className="no-print sticky top-0 z-10 border-b border-border bg-surface md:hidden">
          <div className="flex items-center justify-between px-4 py-3">
            <span className="font-semibold text-primary">{active?.associations?.name} <span className="badge ml-1">{isAdmin ? "Admin" : "Caretaker"}</span></span>
            <button onClick={logout} aria-label="Log out" className="text-muted"><LogOut size={18} /></button>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-3 pb-2">
            {links.map((l) => {
              const on = l.exact ? path === l.href : path.startsWith(l.href);
              return (
                <Link key={l.href} href={l.href} className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-sm ${on ? "bg-primary text-white" : "bg-slate-100 text-slate-600"}`}>
                  <l.icon size={14} /> {l.label}
                </Link>
              );
            })}
          </nav>
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 space-y-4 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}

export default function AdminShell({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <Guarded>{children}</Guarded>
    </SessionProvider>
  );
}
