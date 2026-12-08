"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "./supabase";

export type Membership = {
  id: string;
  association_id: string;
  flat_id: string | null;
  role: "RESIDENT" | "CARETAKER" | "ADMIN";
  resident_type: "OWNER" | "TENANT" | null;
  status: "PENDING_APPROVAL" | "ACTIVE" | "REJECTED" | "REVOKED";
  associations: { id: string; name: string; enabled_modules: Record<string, boolean> } | null;
  flats: { flat_number: string } | null;
};

type Ctx = {
  userId: string;
  fullName: string;
  email: string;
  memberships: Membership[];
  active: Membership | null; // the ACTIVE membership in use
  isAdmin: boolean;
  isStaff: boolean; // caretaker or admin
  myFlatIds: string[];
  refresh: () => Promise<void>;
};

const SessionCtx = createContext<Ctx | null>(null);
export const useSession = () => useContext(SessionCtx)!;

const rank = { ADMIN: 3, CARETAKER: 2, RESIDENT: 1 } as const;

export function SessionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<{ userId: string; fullName: string; email: string; memberships: Membership[] } | null>(null);

  const refresh = useCallback(async () => {
    const sb = supabase();
    const { data } = await sb.auth.getUser();
    if (!data.user) {
      router.replace("/login");
      return;
    }
    const { data: ms } = await sb
      .from("memberships")
      .select("*, associations(id,name,enabled_modules), flats(flat_number)")
      .eq("user_id", data.user.id);
    const { data: pr } = await sb.from("profiles").select("full_name").eq("id", data.user.id).maybeSingle();
    setState({ userId: data.user.id, fullName: pr?.full_name ?? "", email: data.user.email ?? "", memberships: (ms ?? []) as unknown as Membership[] });
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh]);

  // Memoised so consumers' effects don't re-run (and wipe in-progress form input) on every render.
  const value = useMemo<Ctx | null>(() => {
    if (!state) return null;
    const activeList = state.memberships.filter((m) => m.status === "ACTIVE");
    const active = [...activeList].sort((a, b) => rank[b.role] - rank[a.role])[0] ?? null;
    const sameAssoc = activeList.filter((m) => m.association_id === active?.association_id);
    return {
      userId: state.userId,
      fullName: state.fullName,
      email: state.email,
      memberships: state.memberships,
      active,
      isAdmin: sameAssoc.some((m) => m.role === "ADMIN"),
      isStaff: sameAssoc.some((m) => m.role === "ADMIN" || m.role === "CARETAKER"),
      myFlatIds: sameAssoc.map((m) => m.flat_id).filter((x): x is string => !!x),
      refresh,
    };
  }, [state, refresh]);

  if (!value) return <div className="p-8 text-center text-muted">Loading…</div>;
  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}
