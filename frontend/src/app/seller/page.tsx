"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { usePollar } from "@pollar/react";
import { useJobs } from "../../context/JobContext";
import { DEMO_WALLETS, useSession } from "../../context/SessionContext";
import { evaluateSellerRate, SellerRateAssessment } from "../../lib/api";

const FALLBACK_SOL_USD = 150;

export default function SellerPortalPage() {
  const router = useRouter();
  const { records, isLoaded } = useJobs();
  const {
    role,
    walletAddress,
    pollarAddress,
    phantomAddress,
    isPollarConnected,
    isPhantomConnected,
    isReady,
    loginAsDemo,
    switchRole,
  } = useSession();
  const { openReceiveModal, openSendModal } = usePollar();

  const [solUsdRate, setSolUsdRate] = useState<number>(FALLBACK_SOL_USD);
  const [isLiveRate, setIsLiveRate] = useState<boolean>(false);
  const [rateMap, setRateMap] = useState<Record<string, SellerRateAssessment>>(
    {}
  );

  useEffect(() => {
    let active = true;
    fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd"
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const price = data?.solana?.usd;
        if (active && typeof price === "number" && price > 0) {
          setSolUsdRate(price);
          setIsLiveRate(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const activeSellerWallet =
    role === "seller" && walletAddress ? walletAddress : DEMO_WALLETS.seller;

  const sellerJobs = records.filter(
    (r) =>
      r.job.freelancer === activeSellerWallet ||
      r.job.freelancer === DEMO_WALLETS.seller ||
      (pollarAddress && r.job.freelancer === pollarAddress) ||
      (phantomAddress && r.job.freelancer === phantomAddress)
  );

  // Evaluate each job's payout against the AI fair-price benchmark
  useEffect(() => {
    if (!isReady || !isLoaded || role === "client" || sellerJobs.length === 0)
      return;
    let active = true;

    Promise.all(
      sellerJobs.map(async (rec) => {
        const offeredSol = rec.job.amount / 1_000_000_000;
        const assessment = await evaluateSellerRate({
          title: rec.title,
          description: rec.description,
          offeredSol,
        });
        return [rec.pda, assessment] as const;
      })
    ).then((entries) => {
      if (!active) return;
      const nextMap: Record<string, SellerRateAssessment> = {};
      for (const [pda, assessment] of entries) {
        nextMap[pda] = assessment;
      }
      setRateMap(nextMap);
    });

    return () => {
      active = false;
    };
  }, [isReady, isLoaded, role, records, activeSellerWallet]);

  if (!isReady || !isLoaded) {
    return (
      <div className="text-sm text-slate-500">Loading Seller Portal...</div>
    );
  }

  if (role === "client") {
    return (
      <div className="mx-auto max-w-xl space-y-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-6 shadow-xs">
        <div className="space-y-1">
          <span className="inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
            Customer Session Active
          </span>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Seller Portal Not Available for Customers
          </h1>
          <p className="text-sm text-slate-600">
            You are signed in as a <strong>Customer</strong> and cannot view the
            Seller Portal. Switch users to sign in or select a Seller account.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => {
              switchRole();
              router.push("/login");
            }}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700"
          >
            Switch Users →
          </button>

          <Link
            href="/client"
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50"
          >
            Back to Client Portal
          </Link>
        </div>
      </div>
    );
  }

  const pendingLamports = sellerJobs
    .filter(
      (r) => !["Released", "Refunded", "Cancelled"].includes(r.job.status)
    )
    .reduce((sum, r) => sum + r.job.amount, 0);

  const earnedLamports = sellerJobs
    .filter((r) => r.job.status === "Released")
    .reduce((sum, r) => sum + r.job.amount, 0);

  return (
    <div className="space-y-6">
      {/* Top Header + Right-Aligned Wallet Actions */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Seller Portal (Freelancer)
          </h1>
          <p className="text-sm text-slate-600">
            Inspect AI payout ratings, submit deliverables, and track
            non-custodial escrow releases.
          </p>
          <p className="text-xs text-slate-500">
            1 SOL ≈ ${solUsdRate.toFixed(2)} USD
            {isLiveRate ? "" : " (est.)"}
            {isPhantomConnected && phantomAddress
              ? ` · Phantom: ${phantomAddress.slice(0, 6)}...${phantomAddress.slice(-4)}`
              : ""}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isPollarConnected ? (
            <>
              <button
                type="button"
                onClick={() => openReceiveModal()}
                className="inline-flex h-9 items-center rounded-lg border border-blue-200 bg-white px-3.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-50"
              >
                Receive
              </button>
              <button
                type="button"
                onClick={() =>
                  typeof openSendModal === "function"
                    ? openSendModal()
                    : openReceiveModal()
                }
                className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50"
              >
                Send / Withdraw
              </button>
            </>
          ) : !isPhantomConnected ? (
            <Link
              href="/login"
              className="inline-flex h-9 items-center rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white transition hover:bg-blue-700"
            >
              Connect Wallet
            </Link>
          ) : null}
        </div>
      </div>

      {/* Equal-Height 2-Column KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <div className="text-xs font-medium text-slate-500">
              In-Progress Escrow
            </div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-indigo-600">
              {(pendingLamports / 1_000_000_000).toFixed(2)} SOL
            </div>
            <div className="mt-0.5 text-xs tabular-nums text-slate-500">
              ≈ ${((pendingLamports / 1_000_000_000) * solUsdRate).toFixed(2)}{" "}
              USD
            </div>
          </div>
          <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
            Active
          </span>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/60 p-5 shadow-xs">
          <div>
            <div className="text-xs font-medium text-emerald-900">
              Released Earnings
            </div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-700">
              {(earnedLamports / 1_000_000_000).toFixed(2)} SOL
            </div>
            <div className="mt-0.5 text-xs tabular-nums text-emerald-800/80">
              ≈ ${((earnedLamports / 1_000_000_000) * solUsdRate).toFixed(2)}{" "}
              USD
            </div>
          </div>
          <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">
            Paid Out
          </span>
        </div>
      </div>

      {/* Seller's Assigned Contracts */}
      <div className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          Assigned Contracts ({sellerJobs.length})
        </h2>

        {sellerJobs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            No escrow contracts assigned to this wallet yet.
          </div>
        ) : (
          sellerJobs.map((rec) => {
            const jobSol = rec.job.amount / 1_000_000_000;
            const rate = rateMap[rec.pda];

            const badgeStyles =
              rate?.tier === "very_good"
                ? "bg-indigo-600 text-white border-indigo-600"
                : rate?.tier === "good"
                ? "bg-sky-100 text-sky-900 border-sky-300"
                : "bg-blue-50 text-blue-700 border-blue-200";

            return (
              <div
                key={rec.pda}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="max-w-2xl space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-slate-400">
                      #{rec.job.jobId}
                    </span>
                    <h3 className="text-base font-semibold text-slate-900">
                      {rec.title}
                    </h3>
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                      {rec.job.status}
                    </span>

                    {rate && (
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badgeStyles}`}
                      >
                        ✨ AI Rate: {rate.label} (
                        {rate.deltaPercent >= 0
                          ? `+${rate.deltaPercent}%`
                          : `${rate.deltaPercent}%`}{" "}
                        vs est.)
                      </span>
                    )}
                  </div>

                  <p className="text-sm text-slate-600">{rec.description}</p>

                  {rate && (
                    <p className="text-xs text-slate-500">
                      AI Fair Benchmark:{" "}
                      <strong className="tabular-nums text-slate-700">
                        {rate.estimate.recommendedSol.toFixed(2)} SOL
                      </strong>{" "}
                      (≈ $
                      {(rate.estimate.recommendedSol * solUsdRate).toFixed(2)})
                      · Fair range{" "}
                      <span className="tabular-nums">
                        {rate.estimate.minSol.toFixed(2)}–
                        {rate.estimate.maxSol.toFixed(2)} SOL
                      </span>
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <div className="text-sm font-bold tabular-nums text-slate-900">
                      {jobSol.toFixed(2)} SOL{" "}
                      <span className="text-xs font-normal text-slate-500">
                        (≈ ${(jobSol * solUsdRate).toFixed(2)})
                      </span>
                    </div>
                    <div className="font-mono text-xs text-slate-400">
                      {rec.pda.slice(0, 6)}...{rec.pda.slice(-4)}
                    </div>
                  </div>

                  <Link
                    href={`/jobs/${rec.pda}`}
                    onClick={() => {
                      if (role !== "seller") loginAsDemo("seller");
                    }}
                    className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    {rec.job.status === "Funded"
                      ? "Submit Work →"
                      : "Open Contract →"}
                  </Link>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}