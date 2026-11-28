"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { useJobs } from "../../../context/JobContext";
import { useSession } from "../../../context/SessionContext";
import { fetchJobReport } from "../../../lib/api";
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
    getJobByPda,
    refreshJobOnChain,
    submitWork,
    recordVerdict,
    disputeJob,
    finalizeJob,
    lastTxSignature,
  } = useJobs();
  const { role, pollarAddress, walletAddress } = useSession();

  const record = getJobByPda(pda);
  const job = record?.job;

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
  }, [pda, refreshJobOnChain, recordVerdict]);

  useEffect(() => {
    loadReportAndChain();
  }, [loadReportAndChain]);

  useEffect(() => {
    if (record?.txSignature) {
      setTxLink(record.txSignature);
    }
  }, [record?.txSignature]);

  if (!record || !job) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <p className="text-sm text-slate-600">Job not found for PDA: {pda}</p>
        <Link
          href="/"
          className="mt-4 inline-block text-sm font-medium text-indigo-600 hover:underline"
        >
          ← Back to jobs
        </Link>
      </div>
    );
  }

  const amountSol = (job.amount / LAMPORTS_PER_SOL).toFixed(4);
  const disputeWindowSecs = job.disputeWindowSecs > 0 ? job.disputeWindowSecs : 300;
  const windowClosesAt =
    job.verdictProposedAt > 0 ? job.verdictProposedAt + disputeWindowSecs : 0;
  const isWindowElapsed = windowClosesAt > 0 && nowSecs >= windowClosesAt;
  const secsRemaining =
    windowClosesAt > 0 ? Math.max(0, windowClosesAt - nowSecs) : 0;

  const canSubmit = job.status === "Funded" || job.status === "Accepted";
  const canDispute =
    job.status === "Submitted" || job.status === "VerdictProposed";
  const canFinalize =
    job.status === "VerdictProposed" && isWindowElapsed;

  const handleSubmitWork = async (e: React.FormEvent) => {
    e.preventDefault();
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
      setErrorMsg(err instanceof Error ? err.message : "Failed to submit work.");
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
      setErrorMsg(err instanceof Error ? err.message : "Failed to finalize job.");
    } finally {
      setBusyAction(null);
    }
  };

  const activeWallet = pollarAddress || walletAddress || "Not connected";

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <div className="flex items-center justify-between">
        <Link
          href="/"
          className="text-sm font-medium text-indigo-600 hover:underline"
        >
          ← Back to Jobs
        </Link>
        <button
          type="button"
          onClick={() => loadReportAndChain()}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Refresh On-Chain State
        </button>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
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
            <p className="text-xl font-bold text-slate-900">{amountSol} SOL</p>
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
                className="hover:underline"
              >
                {pda}
              </a>
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Active Pollar Wallet ({role})</dt>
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

      {/* Seller Deliverable Submission (Relayed via submit-for) */}
      {canSubmit && (
        <form
          onSubmit={handleSubmitWork}
          className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <h2 className="text-base font-semibold text-slate-900">
            Submit Deliverable (Relayed On-Chain)
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Backend relayer signs <code>submit_work_for</code> for your Pollar
            wallet and triggers AI evaluation.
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

      {/* AI Verdict Report */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">AI Verdict</h2>
        {verdictReport ? (
          <div className="mt-3 space-y-2 text-sm text-slate-700">
            <p>
              Verdict:{" "}
              <span className="font-semibold uppercase">
                {verdictReport.verdict}
              </span>{" "}
              (Score: {verdictReport.score})
            </p>
            {verdictReport.summary && <p>{verdictReport.summary}</p>}
          </div>
        ) : (
          <p className="mt-2 text-xs text-slate-500">
            {reportNotice ||
              "No AI verdict posted yet. Submit work and refresh to check status."}
          </p>
        )}
      </div>

      {/* Finalize After Dispute Window & Dispute Controls */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">
            Finalize & Release Funds
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Available once the dispute window closes after a proposed verdict.
            Sends payout directly to the seller&apos;s Pollar wallet.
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
          className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <h2 className="text-base font-semibold text-slate-900">
            Raise Dispute
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Escalates the job to Admin resolution via backend relayer{" "}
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
    </div>
  );
}