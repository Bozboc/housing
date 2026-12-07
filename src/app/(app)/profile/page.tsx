"use client";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";

export default function Profile() {
  const { fullName, email, memberships } = useSession();
  const router = useRouter();
  return (
    <>
      <div className="card flex items-center gap-3">
        <span className="avatar !h-12 !w-12 !text-base">{fullName.split(" ").map((x) => x[0]).slice(0, 2).join("").toUpperCase() || "?"}</span>
        <div><div className="font-semibold">{fullName || "Resident"}</div><div className="text-sm text-muted">{email}</div></div>
      </div>
      <div className="card">
        <b className="font-semibold">Your homes</b>
        {memberships.length === 0 && <p className="text-sm text-muted">No flats linked yet.</p>}
        {memberships.map((m) => (
          <div key={m.id} className="row">
            <span>{m.associations?.name}{m.flats ? ` · Flat ${m.flats.flat_number}` : ""}<span className="block text-xs text-muted">{m.role.toLowerCase()}{m.resident_type ? ` · ${m.resident_type.toLowerCase()}` : ""}</span></span>
            <span className={`badge ${m.status === "ACTIVE" ? "badge-ok" : "badge-warn"}`}>{m.status === "PENDING_APPROVAL" ? "Pending" : m.status.toLowerCase()}</span>
          </div>
        ))}
      </div>
      <button className="btn btn-ghost w-full" onClick={async () => { await supabase().auth.signOut(); router.replace("/login"); }}>
        <LogOut size={16} /> Log out
      </button>
    </>
  );
}
