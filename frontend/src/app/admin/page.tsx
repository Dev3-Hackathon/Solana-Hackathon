"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useJobs } from "../../context/JobContext";
import { useSession } from "../../context/SessionContext";
import AdminDisputeView from "../../components/AdminDisputeView";
import { isMockPda } from "../../lib/api";

const ADMIN_PASSCODE = process.env.NEXT_PUBLIC_ADMIN_PASSWORD || "admin";
const ADMIN_ALLOWLIST_WALLET = process.env.NEXT_PUBLIC_ADMIN_WALLET || "";
const ADMIN_AUTH_STORAGE_KEY = "proofpay_admin_unlocked";
const ADMIN_PASSCODE_STORAGE_KEY = "proofpay_admin_passcode";
const FALLBACK_SOL_USD = 150;

function explorerAddressUrl(addr: string): string {
  return `https://explorer.solana.com/address/${encodeURIComponent(addr)}?cluster=devnet`;
}

export default function AdminConsolePage() {
  const {
    records,
    isLoaded,
    syncJobsFromBackend,
    refreshJobOnChain,
    resolveDispute,
    resetDemoData,
  } = useJobs();
  const { role, walletAddress, isWalletConnected, loginAsDemo, setRole } =
    useSession();

  const [isUnlocked, setIsUnlocked] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);

  const [filter, setFilter] = useState<"attention" | "all" | "resolved">(
    "attention"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [hideMockJobs, setHideMockJobs] = useState(false);
  const [selectedPda, setSelectedPda] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  const [solUsdRate, setSolUsdRate] = useState<number>(FALLBACK_SOL_USD);
  const [isLiveRate, setIsLiveRate] = useState<boolean>(false);

  useEffect(() => {
    if (
      isWalletConnected &&
      ADMIN_ALLOWLIST_WALLET &&
      walletAddress === ADMIN_ALLOWLIST_WALLET
    ) {
      setIsUnlocked(true);
      if (role !== "admin") setRole("admin");
      return;
    }

    const savedUnlock = window.sessionStorage.getItem(ADMIN_AUTH_STORAGE_KEY);
    if (savedUnlock === "true") {
      setIsUnlocked(true);
      if (role !== "admin") setRole("admin");
    }
  }, [isWalletConnected, walletAddress, role, setRole]);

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

  const handleSync = async () => {
    setIsSyncing(true);
    try {
      await syncJobsFromBackend();
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    if (!isUnlocked) return;
    handleSync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isUnlocked]);

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    const entered = passcodeInput.trim();
    if (entered === ADMIN_PASSCODE.trim()) {
      setAuthError(null);
      setIsUnlocked(true);
      window.sessionStorage.setItem(ADMIN_AUTH_STORAGE_KEY, "true");
      window.sessionStorage.setItem(ADMIN_PASSCODE_STORAGE_KEY, entered);
      if (isWalletConnected) {
        setRole("admin");
      } else {
        loginAsDemo("admin");
      }
    } else {
      setAuthError("Invalid admin passcode.");
    }
  };

  const handleLockAdmin = () => {
    setIsUnlocked(false);
    setPasscodeInput("");
    window.sessionStorage.removeItem(ADMIN_AUTH_STORAGE_KEY);
    window.sessionStorage.removeItem(ADMIN_PASSCODE_STORAGE_KEY);
  };

  const nowSecs = Math.floor(Date.now() / 1000);

  const isOverdueJob = (
    status: string,
    submittedAt: number,
    disputeWindowSecs: number
  ) =>
    status === "Submitted" &&
    submittedAt > 0 &&
    nowSecs >= submittedAt + (Number(disputeWindowSecs) || 300);

  const visibleRecords = useMemo(() => {
    return hideMockJobs ? records.filter((r) => !isMockPda(r.pda)) : records;
  }, [records, hideMockJobs]);

  const disputedJobs = useMemo(
    () => visibleRecords.filter((r) => r.job.status === "Disputed"),
    [visibleRecords]
  );

  const overdueJobs = useMemo(
    () =>
      visibleRecords.filter((r) =>
        isOverdueJob(r.job.status, r.job.submittedAt, r.job.disputeWindowSecs)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visibleRecords]
  );

  const resolvedJobs = useMemo(
    () =>
      visibleRecords.filter((r) =>
        ["Released", "Refunded", "Resolved", "Cancelled"].includes(r.job.status)
      ),
    [visibleRecords]
  );

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleRecords.filter((r) => {
      const matchesTab =
        filter === "attention"
          ? r.job.status === "Disputed" ||
            isOverdueJob(
              r.job.status,
              r.job.submittedAt,
              r.job.disputeWindowSecs
            )
          : filter === "resolved"
          ? ["Released", "Refunded", "Resolved", "Cancelled"].includes(
              r.job.status
            )
          : true;

      if (!matchesTab) return false;
      if (!q) return true;

      return (
        r.title.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.pda.toLowerCase().includes(q) ||
        String(r.job.jobId).includes(q)
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleRecords, filter, searchQuery]);

  // Keep a valid selected job highlighted
  const activeRecord = useMemo(() => {
    if (selectedPda) {
      const match = filteredRecords.find((r) => r.pda === selectedPda);
      if (match) return match;
      const fallbackAny = visibleRecords.find((r) => r.pda === selectedPda);
      if (fallbackAny) return fallbackAny;
    }
    return filteredRecords[0] ?? null;
  }, [selectedPda, filteredRecords, visibleRecords]);

  useEffect(() => {
    if (activeRecord && activeRecord.pda !== selectedPda) {
      setSelectedPda(activeRecord.pda);
    }
  }, [activeRecord, selectedPda]);

  if (!isLoaded) {
    return (
      <div className="text-sm text-slate-500">Loading Admin Console...</div>
    );
  }

  // Passcode Gate View
  if (!isUnlocked) {
    return (
      <div className="mx-auto max-w-md space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="space-y-1">
          <span className="inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
            Restricted Access
          </span>
          <h1 className="text-xl font-bold text-slate-900">
            Admin &amp; Arbitration Console
          </h1>
          <p className="text-xs text-slate-600">
            Enter the operator passcode to inspect disputed escrows, review AI
            verdict evidence, and execute on-chain resolutions.
          </p>
        </div>

        <form onSubmit={handleUnlock} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Admin Passcode
            </label>
            <input
              type="password"
              required
              placeholder="Enter operator passcode"
              value={passcodeInput}
              onChange={(e) => setPasscodeInput(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {authError && (
            <p className="text-xs font-medium text-red-600">{authError}</p>
          )}

          <button
            type="submit"
            className="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Unlock Admin Console
          </button>
        </form>

        <p className="text-[11px] text-slate-400">
          Demo passcode:{" "}
          <code className="font-mono text-slate-600">{ADMIN_PASSCODE}</code> ·
          On-chain settlements are signed by the protocol Admin keypair.
        </p>
      </div>
    );
  }

  const disputedLamports = disputedJobs.reduce(
    (sum, r) => sum + r.job.amount,
    0
  );

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Admin Arbitration Workbench
            </h1>
            <button
              type="button"
              onClick={handleLockAdmin}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Lock
            </button>
          </div>
          <p className="text-sm text-slate-600">
            Select any contract on the left to inspect deliverables, AI
            criteria evidence, and settle disputes on Solana Devnet.
          </p>
          <p className="text-xs text-slate-500">
            1 SOL ≈ ${solUsdRate.toFixed(2)} USD
            {isLiveRate ? "" : " (est.)"} · Showing {visibleRecords.length}{" "}
            contracts
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isSyncing}
            onClick={handleSync}
            className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
          >
            {isSyncing ? "Syncing Devnet..." : "Sync On-Chain Jobs"}
          </button>
          <button
            type="button"
            onClick={() => setHideMockJobs((v) => !v)}
            className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
              hideMockJobs
                ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {hideMockJobs ? "On-Chain Only" : "Showing Demo + Live"}
          </button>
          <button
            type="button"
            onClick={resetDemoData}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            Reset Demo
          </button>
        </div>
      </div>

      {/* Compact KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 shadow-xs">
          <div className="text-xs font-medium text-amber-900">
            Disputed Escrow
          </div>
          <div className="mt-1 text-xl font-bold text-amber-900 tabular-nums">
            {(disputedLamports / 1_000_000_000).toFixed(4)} SOL
          </div>
          <div className="text-xs text-amber-800/80 tabular-nums">
            ≈ ${((disputedLamports / 1_000_000_000) * solUsdRate).toFixed(2)}{" "}
            USD
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">
            Needs Arbitration
          </div>
          <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
            {disputedJobs.length + overdueJobs.length}
          </div>
          <div className="text-xs text-slate-500">
            {disputedJobs.length} disputed · {overdueJobs.length} overdue
          </div>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-xs">
          <div className="text-xs font-medium text-emerald-900">Settled</div>
          <div className="mt-1 text-xl font-bold text-emerald-800 tabular-nums">
            {resolvedJobs.length}
          </div>
          <div className="text-xs text-emerald-800/80">
            Released, refunded, or cancelled
          </div>
        </div>
      </div>

      {/* Filter Tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            {
              id: "attention" as const,
              label: `Needs Arbitration (${
                disputedJobs.length + overdueJobs.length
              })`,
            },
            {
              id: "all" as const,
              label: `All Contracts (${visibleRecords.length})`,
            },
            {
              id: "resolved" as const,
              label: `Settled (${resolvedJobs.length})`,
            },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                filter === tab.id
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by title, Job #, or PDA..."
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none sm:w-64"
        />
      </div>

      {/* Master-Detail Workbench */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Queue Column */}
        <div className="space-y-2.5 lg:col-span-5">
          {filteredRecords.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              No escrow contracts match this filter.
            </div>
          ) : (
            filteredRecords.map((rec) => {
              const overdue = isOverdueJob(
                rec.job.status,
                rec.job.submittedAt,
                rec.job.disputeWindowSecs
              );
              const jobSol = rec.job.amount / 1_000_000_000;
              const isSelected = activeRecord?.pda === rec.pda;
              const isMock = isMockPda(rec.pda);

              return (
                <button
                  key={rec.pda}
                  type="button"
                  onClick={() => setSelectedPda(rec.pda)}
                  className={`w-full rounded-xl border p-4 text-left transition ${
                    isSelected
                      ? "border-indigo-500 bg-indigo-50/40 ring-1 ring-indigo-500"
                      : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            rec.job.status === "Disputed"
                              ? "bg-amber-100 text-amber-800"
                              : rec.job.status === "Released" ||
                                rec.job.status === "Resolved"
                              ? "bg-emerald-100 text-emerald-800"
                              : rec.job.status === "Refunded"
                              ? "bg-red-100 text-red-800"
                              : "bg-indigo-50 text-indigo-700"
                          }`}
                        >
                          {rec.job.status}
                        </span>
                        {overdue && (
                          <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                            Overdue
                          </span>
                        )}
                        {rec.verdict && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium uppercase text-slate-700">
                            AI: {rec.verdict.verdict}
                          </span>
                        )}
                        {isMock && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                            Demo
                          </span>
                        )}
                      </div>
                      <h3 className="truncate text-sm font-semibold text-slate-900">
                        {rec.title}
                      </h3>
                      <p className="truncate font-mono text-[11px] text-slate-400">
                        #{rec.job.jobId} · {rec.pda.slice(0, 6)}...
                        {rec.pda.slice(-4)}
                      </p>
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="text-sm font-bold text-slate-900 tabular-nums">
                        {jobSol.toFixed(3)} SOL
                      </div>
                      <div className="text-[11px] text-slate-400 tabular-nums">
                        ≈ ${(jobSol * solUsdRate).toFixed(2)}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Right Live Inspector & Arbitration Panel */}
        <div className="lg:col-span-7">
          {!activeRecord ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              Select a contract from the queue to inspect AI evidence and
              execute arbitration decisions.
            </div>
          ) : (
            <div className="space-y-4">
              {/* Compact On-Chain Parties Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-slate-600">
                  <span>
                    <strong className="font-sans text-slate-500">PDA:</strong>{" "}
                    {isMockPda(activeRecord.pda) ? (
                      activeRecord.pda
                    ) : (
                      <a
                        href={explorerAddressUrl(activeRecord.pda)}
                        target="_blank"
                        rel="noreferrer"
                        className="text-indigo-600 hover:underline"
                      >
                        {activeRecord.pda.slice(0, 8)}...
                        {activeRecord.pda.slice(-6)} ↗
                      </a>
                    )}
                  </span>
                  <span>
                    <strong className="font-sans text-slate-500">
                      Client:
                    </strong>{" "}
                    {activeRecord.job.client.slice(0, 6)}...
                    {activeRecord.job.client.slice(-4)}
                  </span>
                  <span>
                    <strong className="font-sans text-slate-500">
                      Seller:
                    </strong>{" "}
                    {activeRecord.job.freelancer.slice(0, 6)}...
                    {activeRecord.job.freelancer.slice(-4)}
                  </span>
                </div>

                <Link
                  href={`/jobs/${activeRecord.pda}`}
                  onClick={() => {
                    if (role !== "admin") setRole("admin");
                  }}
                  className="shrink-0 font-semibold text-indigo-600 hover:underline"
                >
                  Open Full Page ↗
                </Link>
              </div>

              {/* Embedded Live Arbitration Controls */}
              <AdminDisputeView
                jobPda={activeRecord.pda}
                job={activeRecord.job}
                title={activeRecord.title}
                description={activeRecord.description}
                disputeReason={activeRecord.disputeReason}
                fallbackVerdict={activeRecord.verdict ?? null}
                onRelease={async () => {
                  const sig = await resolveDispute(activeRecord.pda, 0);
                  await refreshJobOnChain(activeRecord.pda).catch(() => {});
                  return sig;
                }}
                onRefund={async () => {
                  const sig = await resolveDispute(activeRecord.pda, 10000);
                  await refreshJobOnChain(activeRecord.pda).catch(() => {});
                  return sig;
                }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
