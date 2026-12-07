"use client";
import { useState } from "react";
import { useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";

const MODULES: Record<string, string> = {
  water_tanker_billing: "Water tanker billing",
  monthly_maintenance: "Monthly maintenance (coming soon)",
  notices: "Notices & polls (coming soon)",
};

export default function Settings() {
  const { active, isAdmin, refresh } = useSession();
  const [err, setErr] = useState<string | null>(null);
  if (!isAdmin || !active?.associations) return <p className="text-muted">Admins only.</p>;
  const mods = active.associations.enabled_modules;

  async function toggle(key: string, on: boolean) {
    const { error } = await supabase()
      .from("associations")
      .update({ enabled_modules: { ...mods, [key]: on } })
      .eq("id", active!.association_id);
    setErr(error?.message ?? null);
    refresh();
  }

  return (
    <div className="space-y-3">
      <h1 className="text-lg font-semibold">Modules</h1>
      {err && <p className="text-sm text-danger">{err}</p>}
      <div className="card space-y-3">
        {Object.entries(MODULES).map(([k, label]) => (
          <label key={k} className="flex items-center justify-between">
            <span>{label}</span>
            <input type="checkbox" className="h-5 w-5" checked={!!mods[k]} onChange={(e) => toggle(k, e.target.checked)} />
          </label>
        ))}
      </div>
    </div>
  );
}
