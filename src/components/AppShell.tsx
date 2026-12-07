"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { SessionProvider, useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";

function Nav() {
  const { active, isAdmin } = useSession();
  const path = usePathname();
  const router = useRouter();
  const mods = active?.associations?.enabled_modules ?? {};
  const links = [
    { href: "/dashboard", label: "Home", show: true },
    { href: "/water", label: "Water", show: !!mods.water_tanker_billing },
    { href: "/statements", label: "Bills", show: !!mods.water_tanker_billing },
    { href: "/approvals", label: "Approvals", show: isAdmin },
    { href: "/flats", label: "Flats", show: isAdmin },
    { href: "/settings", label: "Modules", show: isAdmin },
  ].filter((l) => l.show);

  return (
    <header className="no-print sticky top-0 z-10 border-b border-border bg-surface">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-3">
        <span className="font-bold text-primary">{active?.associations?.name ?? "My Housing"}</span>
        <button
          className="text-sm text-muted"
          onClick={async () => {
            await supabase().auth.signOut();
            router.replace("/login");
          }}
        >
          Log out
        </button>
      </div>
      <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-3 pb-2">
        {links.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className={`whitespace-nowrap rounded-full px-3 py-1 text-sm ${path.startsWith(l.href) ? "bg-primary text-white" : "text-muted hover:bg-slate-100"}`}
          >
            {l.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <Nav />
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-4 p-4">{children}</main>
    </SessionProvider>
  );
}
