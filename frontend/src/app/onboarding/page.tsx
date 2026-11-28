"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "../../context/SessionContext";

export default function OnboardingPage() {
  const router = useRouter();
  const { role, walletAddress, isPollarVerified, setRole, logout } =
    useSession();

  const [selectedRole, setSelectedRole] = useState<"client" | "seller">(
    role === "seller" ? "seller" : "client"
  );

  useEffect(() => {
    if (role === "client" || role === "seller") {
      setSelectedRole(role);
    }
  }, [role]);

  const handleSelectRole = (nextRole: "client" | "seller") => {
    setSelectedRole(nextRole);
    setRole(nextRole);
    router.push(`/onboarding/${nextRole}`);
  };

  const handleCancel = () => {
    logout();
    router.push("/login");
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="space-y-1">
        <span className="inline-block rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-800">
          Onboarding
        </span>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Complete Your ProofPay Profile
        </h1>
        <p className="text-sm text-slate-600">
          Profile fields are grayed out and pre-configured for the demo.
        </p>
      </div>

      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700">
            Account Details
          </span>
          <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
            Demo Locked
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-500">
              Full Name
            </label>
            <input
              type="text"
              disabled
              value={
                isPollarVerified
                  ? "Demo User (Pollar Verified)"
                  : "Demo User (ProofPay)"
              }
              className="mt-1 w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-400"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500">
              Email / Contact
            </label>
            <input
              type="text"
              disabled
              value="demo.user@proofpay.dev"
              className="mt-1 w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-400"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500">
              Display Handle
            </label>
            <input
              type="text"
              disabled
              value={
                walletAddress
                  ? `${walletAddress.slice(0, 6)}...${walletAddress.slice(-4)}`
                  : "@proofpay_member"
              }
              className="mt-1 w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-400"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500">
              Time Zone / Region
            </label>
            <input
              type="text"
              disabled
              value="Asia/Kuala_Lumpur (UTC+08:00)"
              className="mt-1 w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-400"
            />
          </div>
        </div>
      </div>

      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900">
            How do you want to use ProofPay?
          </h2>
          <p className="text-xs text-slate-600">
            Select whether you are signing up as a Customer (Client) or a Seller
            (Freelancer).
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => handleSelectRole("client")}
            className={`rounded-xl border p-4 text-left transition ${
              selectedRole === "client"
                ? "border-blue-600 bg-blue-50/40 ring-1 ring-blue-600"
                : "border-slate-200 bg-white hover:bg-slate-50"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-slate-900">
                Customer (Client)
              </span>
              {selectedRole === "client" && (
                <span className="rounded-md bg-blue-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                  Selected
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Create specs, fund escrow contracts with Pollar, approve work, or
              raise disputes.
            </p>
          </button>

          <button
            type="button"
            onClick={() => handleSelectRole("seller")}
            className={`rounded-xl border p-4 text-left transition ${
              selectedRole === "seller"
                ? "border-blue-600 bg-blue-50/40 ring-1 ring-blue-600"
                : "border-slate-200 bg-white hover:bg-slate-50"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-slate-900">
                Seller (Freelancer)
              </span>
              {selectedRole === "seller" && (
                <span className="rounded-md bg-blue-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                  Selected
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Review AI rate benchmarks, submit deliverables, trigger AI
              evaluation, and receive payouts.
            </p>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={handleCancel}
            className="text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            ← Back (Cancel Login)
          </button>

        </div>
      </div>
    </div>
  );
}