"use client";

import React, { useEffect, useState } from "react";
import { Job, Verdict } from "../types";
import {
  DisputeNote,
  fetchDisputeNotes,
  fetchJobReport,
  isMockPda,
} from "../lib/api";

interface AdminDisputeViewProps {
  jobPda: string;
  job: Job;
  title?: string;
  description?: string;
  disputeReason?: string;
  fallbackVerdict?: Verdict | null;
  onRelease: () => Promise<string | undefined> | void;
  onRefund: () => Promise<string | undefined> | void;
}

function explorerTxUrl(sig: string): string {
  return `https://explorer.solana.com/tx/${encodeURIComponent(sig)}?cluster=devnet`;
}

export default function AdminDisputeView({
  jobPda,
  job,
  title,
  description,
  disputeReason,
  fallbackVerdict = null,
  onRelease,
  onRefund,
}: AdminDisputeViewProps) {
  const [verdict, setVerdict] = useState<Verdict | null>(fallbackVerdict);
  const [isTimeout, setIsTimeout] = useState<boolean>(
    !fallbackVerdict && job.verdict === 0
  );
  const [notes, setNotes] = useState<DisputeNote[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [busyAction, setBusyAction] = useState<"release" | "refund" | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [resolvedTx, setResolvedTx] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setActionError(null);
    setResolvedTx(null);

    async function loadDetails() {
      if (isMockPda(jobPda)) {
        setVerdict(fallbackVerdict);
        setIsTimeout(!fallbackVerdict && job.verdict === 0);
        setNotes([]);
        return;
      }

      setLoading(true);
      try {
        const [reportRes, fetchedNotes] = await Promise.all([
          fetchJobReport(jobPda).catch(() => null),
          fetchDisputeNotes(jobPda).catch(() => []),
        ]);
        if (!active) return;

        setNotes(fetchedNotes);
        if (reportRes?.isTimeout) {
          setIsTimeout(true);
          setVerdict(null);
        } else if (reportRes?.data) {
          setIsTimeout(false);
          setVerdict(reportRes.data);
        } else {
          setVerdict(fallbackVerdict);
          setIsTimeout(!fallbackVerdict && job.verdict === 0);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadDetails();
    return () => {
      active = false;
    };
  }, [jobPda, job.verdict, fallbackVerdict]);

  const isSettled = ["Released", "Refunded", "Resolved", "Cancelled"].includes(
    job.status
  );
  const canResolve = job.status === "Disputed" && !busyAction;

  const handleAction = async (kind: "release" | "refund") => {
    setActionError(null);
    setBusyAction(kind);
    try {
      const sig =
        kind === "release" ? await onRelease() : await onRefund();
      if (typeof sig === "string" && sig) {
        setResolvedTx(sig);
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : `Failed to ${kind} disputed escrow.`
      );
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-semibold text-purple-800">
              Admin Arbitration
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                job.status === "Disputed"
                  ? "bg-amber-100 text-amber-800"
                  : job.status === "Released" || job.status === "Resolved"
                  ? "bg-emerald-100 text-emerald-800"
                  : job.status === "Refunded"
                  ? "bg-red-100 text-red-800"
                  : "bg-slate-100 text-slate-700"
              }`}
            >
              {job.status}
            </span>
            {isMockPda(jobPda) && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                Demo Mock
              </span>
            )}
          </div>
          <h3 className="text-lg font-bold text-slate-900">
            {title ? `${title} ` : ""}
            <span className="font-mono text-sm font-normal text-slate-400">
              #{job.jobId}
            </span>
          </h3>
          {description && (
            <p className="text-sm text-slate-600">{description}</p>
          )}
        </div>

        <div className="text-right text-xs text-slate-500">
          <div className="text-base font-bold text-slate-900 tabular-nums">
            {(job.amount / 1_000_000_000).toFixed(4)} SOL
          </div>
          {job.disputedBy &&
            job.disputedBy !== "11111111111111111111111111111111" && (
              <div className="mt-0.5 font-mono text-[11px]">
                Disputed by: {job.disputedBy.slice(0, 6)}...
                {job.disputedBy.slice(-4)}
              </div>
            )}
        </div>
      </div>

      {/* Deliverable & Dispute Notes */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
          <div className="font-semibold uppercase tracking-wide text-slate-500">
            Submitted Deliverable
          </div>
          {job.deliverableUri ? (
            <a
              href={job.deliverableUri}
              target="_blank"
              rel="noreferrer"
              className="mt-1.5 block break-all font-mono text-indigo-600 hover:underline"
            >
              {job.deliverableUri}
            </a>
          ) : (
            <p className="mt-1.5 text-slate-500">No deliverable URL submitted.</p>
          )}
        </div>

        <div className="rounded-lg border border-amber-200/80 bg-amber-50/60 p-3.5 text-xs">
          <div className="font-semibold uppercase tracking-wide text-amber-900">
            Dispute Notes
          </div>
          {notes.length > 0 ? (
            <ul className="mt-1.5 space-y-1.5 text-amber-950">
              {notes.map((n, i) => (
                <li key={i}>
                  <span className="font-mono text-[11px] text-amber-700">
                    {n.wallet.slice(0, 6)}...{n.wallet.slice(-4)}:
                  </span>{" "}
                  “{n.reason}”
                </li>
              ))}
            </ul>
          ) : disputeReason ? (
            <p className="mt-1.5 text-amber-950">“{disputeReason}”</p>
          ) : (
            <p className="mt-1.5 text-amber-800/80">
              No written dispute note attached.
            </p>
          )}
        </div>
      </div>

      {/* AI Arbitration Evidence */}
      {loading ? (
        <div className="py-6 text-center text-sm text-slate-500">
          Fetching AI arbitration report...
        </div>
      ) : isTimeout || !verdict ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-slate-800">
          <p className="text-sm font-semibold text-slate-900">
            No AI verdict report available
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Review timed out or escalated before an AI report was posted. Inspect
            the deliverable link above manually before releasing or refunding.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                AI Arbiter Recommendation
              </div>
              <p className="mt-1 text-sm text-slate-800">{verdict.summary}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold uppercase ${
                  verdict.verdict === "pass"
                    ? "bg-emerald-100 text-emerald-800"
                    : verdict.verdict === "fail"
                    ? "bg-red-100 text-red-800"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {verdict.verdict}
              </span>
              <span className="rounded-lg bg-slate-900 px-3 py-1 text-sm font-bold text-white tabular-nums">
                {verdict.score}/100
              </span>
            </div>
          </div>

          {verdict.risks && verdict.risks.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-600">
                Flags:
              </span>
              {verdict.risks.map((risk, i) => (
                <span
                  key={i}
                  className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs text-amber-900"
                >
                  {risk}
                </span>
              ))}
            </div>
          )}

          {verdict.criteria && verdict.criteria.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Acceptance Criteria Breakdown
              </h4>
              {verdict.criteria.map((c, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-slate-200 bg-white p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <span
                        className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          c.met === true
                            ? "bg-emerald-100 text-emerald-700"
                            : c.met === false
                            ? "bg-red-100 text-red-700"
                            : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {c.met === true ? "✓" : c.met === false ? "✗" : "?"}
                      </span>
                      <span className="text-sm font-medium text-slate-900">
                        {c.criterion}
                      </span>
                    </div>
                    <span className="shrink-0 text-xs font-medium text-slate-500 tabular-nums">
                      {Math.round(c.confidence * 100)}% conf
                    </span>
                  </div>
                  {c.evidence && (
                    <p className="mt-1.5 pl-7 text-xs text-slate-600">
                      “{c.evidence}”
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {actionError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
          {actionError}
        </div>
      )}

      {resolvedTx && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
          On-chain resolution confirmed:{" "}
          <a
            href={explorerTxUrl(resolvedTx)}
            target="_blank"
            rel="noreferrer"
            className="font-mono font-semibold underline"
          >
            {resolvedTx}
          </a>
        </div>
      )}

      {/* Resolution Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <p className="text-xs text-slate-500">
          {isSettled
            ? `Escrow already settled (${job.status}).`
            : job.status === "Disputed"
            ? "Final on-chain decision transfers locked escrow SOL immediately."
            : `Admin resolution unlocks only when status is Disputed (current: ${job.status}).`}
        </p>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!canResolve}
            onClick={() => handleAction("refund")}
            className="rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {busyAction === "refund" ? "Refunding..." : "Refund Client"}
          </button>
          <button
            type="button"
            disabled={!canResolve}
            onClick={() => handleAction("release")}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {busyAction === "release"
              ? "Releasing..."
              : "Release to Freelancer"}
          </button>
        </div>
      </div>
    </div>
  );
}
