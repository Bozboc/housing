"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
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
  const [state, setState] = useState<{ userId: string; memberships: Membership[] } | null>(null);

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
    setState({ userId: data.user.id, memberships: (ms ?? []) as unknown as Membership[] });
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh]);

  if (!state) return <div className="p-8 text-center text-muted">Loading…</div>;

  const activeList = state.memberships.filter((m) => m.status === "ACTIVE");
  const active = [...activeList].sort((a, b) => rank[b.role] - rank[a.role])[0] ?? null;
  const sameAssoc = activeList.filter((m) => m.association_id === active?.association_id);
  const value: Ctx = {
    userId: state.userId,
    memberships: state.memberships,
    active,
    isAdmin: sameAssoc.some((m) => m.role === "ADMIN"),
    isStaff: sameAssoc.some((m) => m.role === "ADMIN" || m.role === "CARETAKER"),
    myFlatIds: sameAssoc.map((m) => m.flat_id).filter((x): x is string => !!x),
    refresh,
  };
  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}
