"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "../../context/SessionContext";

export default function LoginPage() {
  const router = useRouter();
  const { role, setRole } = useSession();
  const [pickedRole, setPickedRole] = useState<"client" | "seller">(
    role === "seller" ? "seller" : "client"
  );

  const handleSelectRole = (nextRole: "client" | "seller") => {
    setPickedRole(nextRole);
    setRole(nextRole);
  };

  const handleContinueToOnboarding = () => {
    setRole(pickedRole);
    router.push("/onboarding");
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="space-y-1">
        <span className="inline-block rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-800">
          Step 1 of 2 · Choose Role
        </span>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Are you joining as a Client or Seller?
        </h1>
        <p className="text-sm text-slate-600">
          Pick your role to continue to onboarding—<strong>Clients</strong> connect
          Pollar and <strong>Sellers</strong> connect Phantom.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => handleSelectRole("client")}
          className={`rounded-xl border p-5 text-left transition ${
            pickedRole === "client"
              ? "border-blue-600 bg-blue-50/70 ring-2 ring-blue-600/20"
              : "border-slate-200 bg-white hover:bg-slate-50"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-base font-bold text-slate-900">Client</span>
            <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-semibold text-blue-800">
              Pollar Wallet
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Create and fund escrows, review deliverables, and raise disputes using
            Pollar.
          </p>
        </button>

        <button
          type="button"
          onClick={() => handleSelectRole("seller")}
          className={`rounded-xl border p-5 text-left transition ${
            pickedRole === "seller"
              ? "border-purple-600 bg-purple-50/70 ring-2 ring-purple-600/20"
              : "border-slate-200 bg-white hover:bg-slate-50"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-base font-bold text-slate-900">Seller</span>
            <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-[11px] font-semibold text-purple-800">
              Phantom Wallet
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Accept assigned contracts, submit work, and receive payouts using
            Phantom.
          </p>
        </button>
      </div>

      <div className="flex items-center justify-between pt-2">
        <span className="text-xs text-slate-500">
          Selected:{" "}
          <strong className="capitalize text-slate-800">{pickedRole}</strong> (
          {pickedRole === "client" ? "Pollar" : "Phantom"})
        </span>

        <button
          type="button"
          onClick={handleContinueToOnboarding}
          className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700"
        >
          Continue to Onboarding →
        </button>
      </div>
    </div>
  );
}