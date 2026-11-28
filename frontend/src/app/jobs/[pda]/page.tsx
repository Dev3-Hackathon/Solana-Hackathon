"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { useJobs } from "../../../context/JobContext";
import { useSession } from "../../../context/SessionContext";
import AdminDisputeView from "../../../components/AdminDisputeView";
import {
  fetchJobReport,
  isMockPda,
  triggerJobEvaluation,
} from "../../../lib/api";
import { Verdict } from "../../../types";

function explorerTxUrl(sig: string): string {
  return `https://explorer.solana.com/tx/${encodeURIComponent(sig)}?cluster=devnet`;
}

function explorerAddressUrl(addr: string): string {
  return `https://explorer.solana.com/address/${encodeURIComponent(addr)}?cluster=devnet`;
}

export default function JobDetailPage() {
  const params = useParams<{ pda: string }>();
  const pda = decodeURIComponent(params?.pda ?? "");

  const {
    isLoaded,
    getJobByPda,
    loadJobByPda,
    refreshJobOnChain,
    submitWork,
    recordVerdict,
    disputeJob,
    finalizeJob,
    resolveDispute,
    lastTxSignature,
  } = useJobs();
  const { role, pollarAddress, phantomAddress, walletAddress } = useSession();

  const record = getJobByPda(pda);
  const job = record?.job;

  const [isLoadingJob, setIsLoadingJob] = useState(false);
  const [deliverableUri, setDeliverableUri] = useState("");
  const [disputeReason, setDisputeReason] = useState("");
  const [verdictReport, setVerdictReport] = useState<Verdict | null>(
    record?.verdict ?? null
  );
  const [reportNotice, setReportNotice] = useState<string | null>(null);
  const [txLink, setTxLink] = useState<string | null>(
    record?.txSignature ?? lastTxSignature ?? null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [nowSecs, setNowSecs] = useState<number>(() =>
    Math.floor(Date.now() / 1000)
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowSecs(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const loadReportAndChain = useCallback(async () => {
    if (!pda) return;
    if (!isMockPda(pda)) {
      await refreshJobOnChain(pda).catch(() => {});
      const rep = await fetchJobReport(pda).catch(() => null);
      if (rep) {
        if (rep.data) {
          setVerdictReport(rep.data);
          setReportNotice(null);
          recordVerdict(pda, rep.data);
        } else if (rep.message) {
          setReportNotice(rep.message);
        }
      }
    }
  }, [pda, refreshJobOnChain, recordVerdict]);

  // Auto-load on-chain job directly from backend if not in localStorage yet
  useEffect(() => {
    if (!isLoaded || !pda || record || isMockPda(pda)) return;
    let active = true;
    setIsLoadingJob(true);
    loadJobByPda(pda)
      .catch(() => null)
      .finally(() => {
        if (active) setIsLoadingJob(false);
      });
    return () => {
      active = false;
    };
  }, [isLoaded, pda, record, loadJobByPda]);

  useEffect(() => {
    loadReportAndChain();
  }, [loadReportAndChain]);

  useEffect(() => {
    if (record?.txSignature) {
      setTxLink(record.txSignature);
    }
  }, [record?.txSignature]);

  useEffect(() => {
    if (record?.verdict && !verdictReport) {
      setVerdictReport(record.verdict);
    }
  }, [record?.verdict, verdictReport]);

  const backHref =
    role === "admin" ? "/admin" : role === "seller" ? "/seller" : "/client";
  const backLabel =
    role === "admin"
      ? "← Back to Admin Console"
      : role === "seller"
      ? "← Back to Seller Portal"
      : "← Back to Client Portal";

  if (!isLoaded || isLoadingJob) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 text-sm text-slate-500">
        Loading contract {pda ? `${pda.slice(0, 8)}...` : ""}
      </div>
    );
  }

  if (!record || !job) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 space-y-3">
        <p className="text-sm text-slate-600">
          Job not found for PDA: <span className="font-mono">{pda}</span>
        </p>
        <Link
          href={backHref}
          className="inline-block text-sm font-medium text-indigo-600 hover:underline"
        >
          {backLabel}
        </Link>
      </div>
    );
  }

  const amountSol = (job.amount / LAMPORTS_PER_SOL).toFixed(4);
  const disputeWindowSecs =
    job.disputeWindowSecs > 0 ? job.disputeWindowSecs : 300;
  const windowClosesAt =
    job.verdictProposedAt > 0 ? job.verdictProposedAt + disputeWindowSecs : 0;
  const isWindowElapsed = windowClosesAt > 0 && nowSecs >= windowClosesAt;
  const secsRemaining =
    windowClosesAt > 0 ? Math.max(0, windowClosesAt - nowSecs) : 0;

  const isSeller = role === "seller";
  const isClient = role === "client";
  const isAdmin = role === "admin";

  // Strictly restrict deliverable submission to Sellers only
  const canSubmit =
    isSeller && (job.status === "Funded" || job.status === "Accepted");
  const isWaitingForSellerWork =
    !isSeller && (job.status === "Funded" || job.status === "Accepted");
  const canDispute =
    !isAdmin &&
    (job.status === "Submitted" || job.status === "VerdictProposed");
  const canFinalize = job.status === "VerdictProposed" && isWindowElapsed;
  const canTriggerAi =
    !isMockPda(pda) && job.status === "Submitted" && !verdictReport;

  const handleSubmitWork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSeller) {
      setErrorMsg("Only the Seller (Freelancer) can submit deliverables.");
      return;
    }
    setErrorMsg(null);
    const trimmedUri = deliverableUri.trim();
    if (!trimmedUri) {
      setErrorMsg("Please enter a deliverable URL or URI.");
      return;
    }

    setBusyAction("submit");
    try {
      const sig = await submitWork(pda, trimmedUri);
      if (sig) setTxLink(sig);
      setDeliverableUri("");
      await loadReportAndChain();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to submit work."
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleTriggerAi = async () => {
    setErrorMsg(null);
    setBusyAction("evaluate");
    try {
      await triggerJobEvaluation(pda);
      await loadReportAndChain();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to run AI evaluation."
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusyAction("dispute");
    try {
      const sig = await disputeJob(
        pda,
        disputeReason.trim() || "Disputed via ProofPay"
      );
      if (sig) setTxLink(sig);
      setDisputeReason("");
      await loadReportAndChain();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to submit dispute."
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleFinalize = async () => {
    setErrorMsg(null);
    setBusyAction("finalize");
    try {
      const sig = await finalizeJob(pda);
      if (sig) setTxLink(sig);
      await loadReportAndChain();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to finalize job."
      );
    } finally {
      setBusyAction(null);
    }
  };

  const activeWallet =
    (isSeller ? phantomAddress || pollarAddress : pollarAddress || phantomAddress) ||
    walletAddress ||
    "Not connected";

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <div className="flex items-center justify-between">
        <Link
          href={backHref}
          className="text-sm font-medium text-indigo-600 hover:underline"
        >
          {backLabel}
        </Link>
        <button
          type="button"
          onClick={() => loadReportAndChain()}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Refresh On-Chain State
        </button>
      </div>

      {/* Contract Overview Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
              Job #{job.jobId} · {job.status}
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">
              {record.title}
            </h1>
            <p className="mt-2 text-sm text-slate-600">{record.description}</p>
          </div>
          <div className="text-right">
            <p className="text-xs text-slate-500">Escrow Amount</p>
            <p className="text-xl font-bold text-slate-900 tabular-nums">
              {amountSol} SOL
            </p>
          </div>
        </div>

        <dl className="mt-6 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 text-xs sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">Job PDA</dt>
            <dd className="mt-0.5 truncate font-mono text-slate-800">
              <a
                href={explorerAddressUrl(pda)}
                target="_blank"
                rel="noreferrer"
                className="text-indigo-600 hover:underline"
              >
                {pda}
              </a>
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">
              Active Session ({role ?? "guest"})
            </dt>
            <dd className="mt-0.5 truncate font-mono text-slate-800">
              {activeWallet}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Client</dt>
            <dd className="mt-0.5 truncate font-mono text-slate-800">
              {job.client}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Freelancer (Payout Target)</dt>
            <dd className="mt-0.5 truncate font-mono text-slate-800">
              {job.freelancer}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Dispute Window</dt>
            <dd className="mt-0.5 text-slate-800">
              {disputeWindowSecs}s{" "}
              {windowClosesAt > 0 &&
                (isWindowElapsed
                  ? "(Elapsed — ready to finalize)"
                  : `(${secsRemaining}s remaining)`)}
            </dd>
          </div>
          {job.deliverableUri && (
            <div>
              <dt className="text-slate-500">Submitted Deliverable</dt>
              <dd className="mt-0.5 truncate text-indigo-600">
                <a
                  href={job.deliverableUri}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:underline"
                >
                  {job.deliverableUri}
                </a>
              </dd>
            </div>
          )}
        </dl>

        {txLink && (
          <div className="mt-4 rounded-lg bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
            Latest On-Chain Tx:{" "}
            <a
              href={explorerTxUrl(txLink)}
              target="_blank"
              rel="noreferrer"
              className="font-mono font-semibold underline"
            >
              {txLink}
            </a>
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
            {errorMsg}
          </div>
        )}
      </div>

      {/* Admin Arbitration View (when signed in as Admin) */}
      {isAdmin && (
        <AdminDisputeView
          jobPda={pda}
          job={job}
          title={record.title}
          description={record.description}
          disputeReason={record.disputeReason}
          fallbackVerdict={verdictReport}
          onRelease={async () => {
            const sig = await resolveDispute(pda, 0);
            if (sig) setTxLink(sig);
            await loadReportAndChain();
            return sig;
          }}
          onRefund={async () => {
            const sig = await resolveDispute(pda, 10000);
            if (sig) setTxLink(sig);
            await loadReportAndChain();
            return sig;
          }}
        />
      )}

      {/* Seller Deliverable Submission (Seller-only!) */}
      {canSubmit && (
        <form
          onSubmit={handleSubmitWork}
          className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
        >
          <h2 className="text-base font-semibold text-slate-900">
            Submit Deliverable (Seller Action)
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Backend relayer snapshots your GitHub repo or URL, signs{" "}
            <code>submit_work_for</code> on Devnet, and triggers AI evaluation.
          </p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <input
              type="url"
              required
              placeholder="https://github.com/org/repo or deployed demo URL"
              value={deliverableUri}
              onChange={(e) => setDeliverableUri(e.target.value)}
              disabled={busyAction !== null}
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busyAction !== null}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {busyAction === "submit" ? "Submitting..." : "Submit Work"}
            </button>
          </div>
        </form>
      )}

      {/* Client Read-Only Notice while Funded/Accepted */}
      {isWaitingForSellerWork && isClient && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-5 text-sm text-blue-950">
          <div className="font-semibold">Waiting for Freelancer Deliverable</div>
          <p className="mt-1 text-xs text-blue-800">
            Escrow is locked on-chain. Only the assigned Seller can submit a
            deliverable link for AI evaluation.
          </p>
        </div>
      )}

      {/* AI Verdict Report (non-admin view; admin already sees it inside AdminDisputeView) */}
      {!isAdmin && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              AI Verdict
            </h2>
            {canTriggerAi && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleTriggerAi}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {busyAction === "evaluate"
                  ? "Evaluating..."
                  : "Run AI Evaluation"}
              </button>
            )}
          </div>

          {verdictReport ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
                <p className="text-sm text-slate-700 flex-1">
                  {verdictReport.summary}
                </p>
                <div className="flex shrink-0 items-center gap-2">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold uppercase ${
                      verdictReport.verdict === "pass"
                        ? "bg-emerald-100 text-emerald-800"
                        : verdictReport.verdict === "fail"
                        ? "bg-red-100 text-red-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {verdictReport.verdict}
                  </span>
                  <span className="rounded-lg bg-slate-900 px-3 py-1 text-sm font-bold text-white tabular-nums">
                    {verdictReport.score}/100
                  </span>
                </div>
              </div>

              {verdictReport.criteria && verdictReport.criteria.length > 0 && (
                <div className="space-y-2">
                  {verdictReport.criteria.map((c, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-bold ${
                              c.met === true
                                ? "bg-emerald-100 text-emerald-700"
                                : c.met === false
                                ? "bg-red-100 text-red-700"
                                : "bg-slate-200 text-slate-700"
                            }`}
                          >
                            {c.met === true ? "✓" : c.met === false ? "✗" : "?"}
                          </span>
                          <span className="font-semibold text-slate-900">
                            {c.criterion}
                          </span>
                        </div>
                        <span className="text-slate-500 tabular-nums">
                          {Math.round(c.confidence * 100)}% conf
                        </span>
                      </div>
                      {c.evidence && (
                        <p className="mt-1 pl-7 text-slate-600">
                          “{c.evidence}”
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              {reportNotice ||
                "No AI verdict posted yet. Once the seller submits work, AI evaluation will appear here."}
            </p>
          )}
        </div>
      )}

      {/* Finalize & Dispute Controls (Client & Seller only) */}
      {!isAdmin && (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="text-base font-semibold text-slate-900">
              Finalize &amp; Release Funds
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Available once the dispute window closes after a proposed verdict.
              Settles escrow automatically according to the verdict.
            </p>
            <button
              type="button"
              disabled={!canFinalize || busyAction !== null}
              onClick={handleFinalize}
              className="mt-4 w-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busyAction === "finalize"
                ? "Finalizing..."
                : canFinalize
                ? "Finalize Job"
                : windowClosesAt > 0
                ? `Finalize in ${secsRemaining}s`
                : "Waiting for Verdict Window"}
            </button>
          </div>

          <form
            onSubmit={handleDispute}
            className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
          >
            <h2 className="text-base font-semibold text-slate-900">
              Raise Dispute
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Escalates the job to Admin arbitration via backend relayer{" "}
              <code>dispute_for</code>.
            </p>
            <input
              type="text"
              placeholder="Reason for dispute (optional)"
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              disabled={!canDispute || busyAction !== null}
              className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-50"
            />
            <button
              type="submit"
              disabled={!canDispute || busyAction !== null}
              className="mt-3 w-full rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busyAction === "dispute" ? "Disputing..." : "Dispute Job"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
