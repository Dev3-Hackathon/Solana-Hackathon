"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { BN, Idl } from "@coral-xyz/anchor";
import { useWallet } from "@solana/wallet-adapter-react";
import { LAMPORTS_PER_SOL, PublicKey, SystemProgram } from "@solana/web3.js";
import { Job, JobRecord, JobStatus, Verdict } from "../types";
import { SEED_JOBS } from "../lib/mockJobs";
import {
  adminResolve,
  buildCriteriaArray,
  confirmJobFunding,
  createJobFor,
  disputeFor,
  fetchAllJobs,
  fetchJobOnChain,
  fetchJobSpec,
  finalizeJobApi,
  isMockPda,
  linkJobSpec,
  postJobSpec,
  submitWorkFor,
  triggerJobEvaluation,
} from "../lib/api";
import { useProgram } from "../hooks/useProgram";
import { DEMO_WALLETS, useSession } from "./SessionContext";
import escrowIdl from "../idl/escrow.json";

const ESCROW_IDL = escrowIdl as unknown as Idl;

export type PollarSendPaymentFn = (params: {
  chain: "SOLANA";
  destination: string;
  amount: string;
}) => Promise<{ status: string; hash?: string; message?: string; code?: string }>;

interface JobsContextValue {
  records: JobRecord[];
  isLoaded: boolean;
  isLiveChain: boolean;
  lastTxSignature: string | null;
  getJobByPda: (pda: string) => JobRecord | undefined;
  refreshJobOnChain: (pda: string) => Promise<void>;
  syncJobsFromBackend: () => Promise<void>;
  loadJobByPda: (pda: string) => Promise<JobRecord | null>;
  createJob: (
    title: string,
    description: string,
    amountSol: number,
    sellerAddress?: string
  ) => Promise<JobRecord>;
  createJobWithPollar: (
    title: string,
    description: string,
    amountSol: number,
    clientPollarAddress: string,
    sendPayment: PollarSendPaymentFn,
    sellerAddress?: string
  ) => Promise<JobRecord>;
  updateJobPrice: (pda: string, nextAmountSol: number) => void;
  submitWork: (pda: string, deliverableUri: string) => Promise<string | undefined>;
  recordVerdict: (pda: string, verdict: Verdict, nextStatus?: JobStatus) => void;
  approveJob: (pda: string) => void;
  disputeJob: (pda: string, reason?: string) => Promise<string | undefined>;
  finalizeJob: (pda: string) => Promise<string | undefined>;
  resolveDispute: (
    pda: string,
    clientBps: number,
    password?: string
  ) => Promise<string | undefined>;
  resetDemoData: () => void;
}

const JobsContext = createContext<JobsContextValue | undefined>(undefined);

const STORAGE_KEY = "proofpay_jobs_v2";

function toNum(val: unknown, fallback = 0): number {
  if (typeof val === "number") return val;
  if (typeof val === "string" && val.trim() !== "") {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  if (val && typeof (val as { toNumber?: () => number }).toNumber === "function") {
    return (val as { toNumber: () => number }).toNumber();
  }
  return fallback;
}

function parseAnchorStatus(rawStatus: unknown): JobStatus {
  if (typeof rawStatus === "string" && rawStatus.length > 0) {
    return (rawStatus.charAt(0).toUpperCase() + rawStatus.slice(1)) as JobStatus;
  }
  if (rawStatus && typeof rawStatus === "object") {
    const key = Object.keys(rawStatus)[0];
    if (key) {
      return (key.charAt(0).toUpperCase() + key.slice(1)) as JobStatus;
    }
  }
  return "Created";
}

export function normalizeOnChainJob(raw: Record<string, unknown>): Job {
  return {
    jobId: toNum(raw.jobId),
    client: String(raw.client ?? ""),
    freelancer: String(raw.freelancer ?? ""),
    arbiter: String(raw.arbiter ?? ""),
    admin: String(raw.admin ?? ""),
    amount: toNum(raw.amount),
    specHash: Array.isArray(raw.specHash) ? (raw.specHash as number[]) : [],
    deliverableUri: String(raw.deliverableUri ?? ""),
    deliverableHash: Array.isArray(raw.deliverableHash) ? (raw.deliverableHash as number[]) : [],
    status: parseAnchorStatus(raw.status),
    verdict: toNum(raw.verdict),
    verdictScore: toNum(raw.verdictScore),
    verdictUri: String(raw.verdictUri ?? ""),
    verdictProposedAt: toNum(raw.verdictProposedAt),
    disputeWindowSecs: toNum(raw.disputeWindowSecs, 300),
    deadline: toNum(raw.deadline),
    disputedBy: String(raw.disputedBy ?? ""),
    bump: toNum(raw.bump),
    submittedAt: toNum(raw.submittedAt),
  };
}

function to32ByteArray(specHash: number[] | string): number[] {
  if (Array.isArray(specHash)) {
    if (specHash.length !== 32) {
      throw new Error(`Invalid specHash length: expected 32 bytes, got ${specHash.length}`);
    }
    return specHash;
  }
  const cleanHex = specHash.startsWith("0x") ? specHash.slice(2) : specHash;
  const buf = Buffer.from(cleanHex, "hex");
  if (buf.length !== 32) {
    throw new Error(`Invalid hex specHash length: expected 32 bytes, got ${buf.length}`);
  }
  return Array.from(buf);
}

export function JobsProvider({ children }: { children: React.ReactNode }) {
  const { publicKey } = useWallet();
  const { role, walletAddress, phantomAddress, pollarAddress } = useSession();
  const { program, isReady, deriveJobPda, deriveVaultPda } = useProgram(ESCROW_IDL);

  const [records, setRecords] = useState<JobRecord[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [lastTxSignature, setLastTxSignature] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as JobRecord[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setRecords(parsed);
          setIsLoaded(true);
          return;
        }
      }
    } catch {
      // Fallback to seed jobs
    }
    setRecords(SEED_JOBS);
    setIsLoaded(true);
  }, []);

  useEffect(() => {
    if (isLoaded) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    }
  }, [records, isLoaded]);

  const getJobByPda = useCallback(
    (pda: string) => records.find((r) => r.pda === pda),
    [records]
  );

  const syncJobsFromBackend = useCallback(async (): Promise<void> => {
    const remote = await fetchAllJobs();
    if (remote.length === 0) return;

    const normalizedRemote: JobRecord[] = remote.map((item) => ({
      pda: item.pda,
      title: item.title,
      description: item.description,
      job: normalizeOnChainJob(item.job),
      verdict: item.verdict ?? undefined,
      disputeReason: item.disputeReason ?? undefined,
      txSignature: item.txSignature ?? null,
    }));

    setRecords((prev) => {
      const byPda = new Map<string, JobRecord>();
      for (const rec of normalizedRemote) {
        byPda.set(rec.pda, rec);
      }
      for (const local of prev) {
        if (byPda.has(local.pda)) {
          const merged = byPda.get(local.pda)!;
          byPda.set(local.pda, {
            ...merged,
            txSignature: merged.txSignature ?? local.txSignature,
            disputeReason: merged.disputeReason ?? local.disputeReason,
            verdict: merged.verdict ?? local.verdict,
          });
        } else if (isMockPda(local.pda)) {
          byPda.set(local.pda, local);
        } else {
          // Keep locally created real PDAs in case RPC hasn't indexed yet
          byPda.set(local.pda, local);
        }
      }
      return Array.from(byPda.values());
    });
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    syncJobsFromBackend().catch(() => {});
  }, [isLoaded, syncJobsFromBackend]);

  const loadJobByPda = useCallback(async (pda: string): Promise<JobRecord | null> => {
    if (!pda || isMockPda(pda)) return null;
    try {
      const [chainRes, specRes] = await Promise.all([
        fetchJobOnChain(pda),
        fetchJobSpec(pda),
      ]);
      if (!chainRes?.job) return null;

      const normalized = normalizeOnChainJob(chainRes.job);
      const loaded: JobRecord = {
        pda,
        title: specRes?.title || `On-Chain Job #${normalized.jobId}`,
        description: specRes?.description || "Loaded directly from Solana Devnet.",
        job: normalized,
        txSignature: chainRes.txSignature ?? null,
      };

      setRecords((prev) => {
        const exists = prev.some((r) => r.pda === pda);
        if (exists) {
          return prev.map((r) =>
            r.pda === pda
              ? {
                  ...r,
                  title: specRes?.title || r.title,
                  description: specRes?.description || r.description,
                  job: normalized,
                  txSignature: chainRes.txSignature ?? r.txSignature,
                }
              : r
          );
        }
        return [loaded, ...prev];
      });
      return loaded;
    } catch {
      return null;
    }
  }, []);

  const refreshJobOnChain = useCallback(async (pda: string): Promise<void> => {
    if (!pda || isMockPda(pda)) return;
    if (isReady && program) {
      try {
        const jobPubkey = new PublicKey(pda);
        const accountNamespace = program.account as Record<
          string,
          { fetch: (addr: PublicKey) => Promise<Record<string, unknown>> }
        >;
        if (accountNamespace.job) {
          const fetchedRaw = await accountNamespace.job.fetch(jobPubkey).catch(() => null);
          if (fetchedRaw) {
            const normalized = normalizeOnChainJob(fetchedRaw);
            setRecords((prev) =>
              prev.map((r) => (r.pda === pda ? { ...r, job: normalized } : r))
            );
            return;
          }
        }
      } catch {
        // Fall through to backend RPC lookup
      }
    }

    try {
      const backendRes = await fetchJobOnChain(pda);
      if (backendRes?.job) {
        const normalized = normalizeOnChainJob(backendRes.job);
        setRecords((prev) =>
          prev.map((r) =>
            r.pda === pda
              ? {
                  ...r,
                  job: normalized,
                  txSignature: backendRes.txSignature ?? r.txSignature,
                }
              : r
          )
        );
      }
    } catch {
      // Ignore if backend unavailable
    }
  }, [isReady, program]);

  const createJob = async (
    title: string,
    description: string,
    amountSol: number,
    sellerAddress: string = DEMO_WALLETS.seller
  ): Promise<JobRecord> => {
    const nextId =
      records.reduce((max, r) => Math.max(max, Number(r.job.jobId) || 0), 100) + 1;
    const now = Math.floor(Date.now() / 1000);
    const lamports = Math.round(amountSol * LAMPORTS_PER_SOL);

    if (isReady && program && publicKey) {
      const { specId, specHash } = await postJobSpec({
        title,
        description,
        criteria: buildCriteriaArray(description, title),
      });
      const specHashBytes = to32ByteArray(specHash);

      const jobIdBn = new BN(nextId);
      const [jobPda] = deriveJobPda(publicKey, jobIdBn);
      const [vaultPda] = deriveVaultPda(jobPda);
      const freelancerPubkey = new PublicKey(sellerAddress);

      const txSig = await (
        program.methods as Record<
          string,
          (...args: unknown[]) => {
            accounts: (accs: Record<string, PublicKey>) => { rpc: () => Promise<string> };
          }
        >
      )
        .createJob(jobIdBn, new BN(lamports), specHashBytes)
        .accounts({
          client: publicKey,
          freelancer: freelancerPubkey,
          job: jobPda,
          vault: vaultPda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();

      setLastTxSignature(txSig);

      const accountNamespace = program.account as Record<
        string,
        { fetch: (addr: PublicKey) => Promise<Record<string, unknown>> }
      >;
      const fetchedRaw = accountNamespace.job
        ? await accountNamespace.job.fetch(jobPda).catch(() => null)
        : null;

      await linkJobSpec(jobPda.toBase58(), { specId, specHash });

      const normalizedJob: Job = fetchedRaw
        ? normalizeOnChainJob(fetchedRaw)
        : {
            jobId: nextId,
            client: publicKey.toBase58(),
            freelancer: freelancerPubkey.toBase58(),
            arbiter: "ArbIter444444444444444444444444444444444444",
            admin: DEMO_WALLETS.admin,
            amount: lamports,
            specHash: specHashBytes,
            deliverableUri: "",
            deliverableHash: new Array(32).fill(0),
            status: "Funded",
            verdict: 0,
            verdictScore: 0,
            verdictUri: "",
            verdictProposedAt: 0,
            disputeWindowSecs: 300,
            deadline: now + 86400,
            disputedBy: "",
            bump: 255,
            submittedAt: 0,
          };

      const newRecord: JobRecord = {
        pda: jobPda.toBase58(),
        title,
        description,
        job: normalizedJob,
        txSignature: txSig,
      };

      setRecords((prev) => [newRecord, ...prev]);
      return newRecord;
    }

    const pda = `JobPda${nextId}Mock111111111111111111111111111111`;
    const newRecord: JobRecord = {
      pda,
      title,
      description,
      job: {
        jobId: nextId,
        client: publicKey ? publicKey.toBase58() : DEMO_WALLETS.client,
        freelancer: sellerAddress,
        arbiter: "ArbIter444444444444444444444444444444444444",
        admin: DEMO_WALLETS.admin,
        amount: lamports,
        specHash: new Array(32).fill(nextId % 255),
        deliverableUri: "",
        deliverableHash: new Array(32).fill(0),
        status: "Funded",
        verdict: 0,
        verdictScore: 0,
        verdictUri: "",
        verdictProposedAt: 0,
        disputeWindowSecs: 300,
        deadline: now + 86400,
        disputedBy: "",
        bump: 255,
        submittedAt: 0,
      },
    };
    setRecords((prev) => [newRecord, ...prev]);
    return newRecord;
  };

  const createJobWithPollar = async (
    title: string,
    description: string,
    amountSol: number,
    clientPollarAddress: string,
    sendPayment: PollarSendPaymentFn,
    sellerAddress: string = DEMO_WALLETS.seller
  ): Promise<JobRecord> => {
    const amountLamports = Math.round(amountSol * LAMPORTS_PER_SOL);
    const now = Math.floor(Date.now() / 1000);
    const disputeWindowSecs = 300;
    const deadline = now + 86400;

    const { specId, specHash } = await postJobSpec({
      title,
      description,
      criteria: buildCriteriaArray(description, title),
    });
    const specHashBytes = to32ByteArray(specHash);

    const createdFor = await createJobFor({
      client: clientPollarAddress,
      freelancer: sellerAddress,
      amountLamports,
      specId,
      deadline,
      disputeWindowSecs,
    });

    const jobPdaStr = createdFor.jobPda;
    const resolvedJobId =
      typeof createdFor.jobId === "number"
        ? createdFor.jobId
        : records.reduce((max, r) => Math.max(max, Number(r.job.jobId) || 0), 100) + 1;

    const outcome = await sendPayment({
      chain: "SOLANA",
      destination: jobPdaStr,
      amount: String(amountLamports),
    });

    if (outcome.status === "error") {
      throw new Error(outcome.message || outcome.code || "Pollar payment failed.");
    }

    if (outcome.hash) {
      setLastTxSignature(outcome.hash);
    }

    await confirmJobFunding(jobPdaStr, 5, 2000);
    await linkJobSpec(jobPdaStr, { specId, specHash }).catch(() => {});

    const newRecord: JobRecord = {
      pda: jobPdaStr,
      title,
      description,
      txSignature: outcome.hash ?? null,
      job: {
        jobId: resolvedJobId,
        client: clientPollarAddress,
        freelancer: sellerAddress,
        arbiter: "ArbIter444444444444444444444444444444444444",
        admin: DEMO_WALLETS.admin,
        amount: amountLamports,
        specHash: specHashBytes,
        deliverableUri: "",
        deliverableHash: new Array(32).fill(0),
        status: "Funded",
        verdict: 0,
        verdictScore: 0,
        verdictUri: "",
        verdictProposedAt: 0,
        disputeWindowSecs,
        deadline,
        disputedBy: "",
        bump: 255,
        submittedAt: 0,
      },
    };

    setRecords((prev) => [newRecord, ...prev]);
    return newRecord;
  };

  const updateJobPrice = (pda: string, nextAmountSol: number) => {
    if (Number.isNaN(nextAmountSol) || nextAmountSol <= 0) return;
    const nextLamports = Math.round(nextAmountSol * LAMPORTS_PER_SOL);
    setRecords((prev) =>
      prev.map((r) =>
        r.pda === pda
          ? {
              ...r,
              job: {
                ...r.job,
                amount: nextLamports,
              },
            }
          : r
      )
    );
  };

  const submitWork = async (
    pda: string,
    deliverableUri: string
  ): Promise<string | undefined> => {
    if (role !== "seller") {
      throw new Error(
        "Only the Seller (Freelancer) can submit deliverables. Switch to Seller role to submit work."
      );
    }

    const now = Math.floor(Date.now() / 1000);
    const existing = records.find((r) => r.pda === pda);

    if (!isMockPda(pda)) {
      const actingWallet =
        existing?.job.freelancer ||
        phantomAddress ||
        pollarAddress ||
        walletAddress ||
        DEMO_WALLETS.seller;

      const res = await submitWorkFor(pda, deliverableUri, actingWallet);
      const txSig = res.txSignature ?? undefined;
      if (txSig) setLastTxSignature(txSig);

      const normalizedJob = res.job ? normalizeOnChainJob(res.job) : null;
      setRecords((prev) =>
        prev.map((r) =>
          r.pda === pda
            ? {
                ...r,
                txSignature: txSig ?? r.txSignature,
                job: normalizedJob ?? {
                  ...r.job,
                  status: "Submitted",
                  deliverableUri,
                  submittedAt: now,
                },
              }
            : r
        )
      );

      // Only trigger AI evaluation after on-chain Submitted status is confirmed
      triggerJobEvaluation(pda).catch(() => {});
      return txSig;
    }

    setRecords((prev) =>
      prev.map((r) =>
        r.pda === pda
          ? {
              ...r,
              job: {
                ...r.job,
                status: "Submitted",
                deliverableUri,
                submittedAt: now,
              },
            }
          : r
      )
    );
    return undefined;
  };

  const recordVerdict = useCallback(
    (pda: string, verdict: Verdict, nextStatus?: JobStatus) => {
      const now = Math.floor(Date.now() / 1000);
      const verdictCode =
        verdict.verdict === "pass" ? 1 : verdict.verdict === "fail" ? 2 : 3;

      setRecords((prev) =>
        prev.map((r) => {
          if (r.pda !== pda) return r;
          const resolvedStatus: JobStatus =
            nextStatus ??
            (r.job.status === "Released" ||
            r.job.status === "Refunded" ||
            r.job.status === "Resolved" ||
            r.job.status === "Disputed"
              ? r.job.status
              : verdict.verdict === "inconclusive"
              ? "Disputed"
              : "VerdictProposed");
          return {
            ...r,
            verdict,
            job: {
              ...r.job,
              status: resolvedStatus,
              verdict: verdictCode,
              verdictScore: verdict.score,
              verdictProposedAt: r.job.verdictProposedAt || now,
            },
          };
        })
      );
    },
    []
  );

  const approveJob = (pda: string) => {
    setRecords((prev) =>
      prev.map((r) =>
        r.pda === pda ? { ...r, job: { ...r.job, status: "Released" } } : r
      )
    );
  };

  const disputeJob = async (
    pda: string,
    reason?: string
  ): Promise<string | undefined> => {
    const existing = records.find((r) => r.pda === pda);
    const resolvedReason = reason || "Review timed out — escalated to Admin";

    if (!isMockPda(pda)) {
      const actingWallet =
        walletAddress ||
        phantomAddress ||
        pollarAddress ||
        existing?.job.client ||
        DEMO_WALLETS.client;

      const res = await disputeFor(pda, actingWallet, resolvedReason);
      const txSig = res.txSignature ?? undefined;
      if (txSig) setLastTxSignature(txSig);

      const normalizedJob = res.job ? normalizeOnChainJob(res.job) : null;
      setRecords((prev) =>
        prev.map((r) =>
          r.pda === pda
            ? {
                ...r,
                disputeReason: resolvedReason,
                txSignature: txSig ?? r.txSignature,
                job: normalizedJob ?? {
                  ...r.job,
                  status: "Disputed",
                  disputedBy: actingWallet,
                },
              }
            : r
        )
      );
      return txSig;
    }

    setRecords((prev) =>
      prev.map((r) =>
        r.pda === pda
          ? {
              ...r,
              disputeReason: resolvedReason,
              job: {
                ...r.job,
                status: "Disputed",
                disputedBy: r.job.client,
              },
            }
          : r
      )
    );
    return undefined;
  };

  const finalizeJob = async (pda: string): Promise<string | undefined> => {
    if (!isMockPda(pda)) {
      const res = await finalizeJobApi(pda);
      const txSig = res.txSignature ?? undefined;
      if (txSig) setLastTxSignature(txSig);

      const normalizedJob = res.job ? normalizeOnChainJob(res.job) : null;
      setRecords((prev) =>
        prev.map((r) =>
          r.pda === pda
            ? {
                ...r,
                txSignature: txSig ?? r.txSignature,
                job: normalizedJob ?? {
                  ...r.job,
                  status: r.job.verdict === 2 ? "Refunded" : "Released",
                },
              }
            : r
        )
      );
      return txSig;
    }

    setRecords((prev) =>
      prev.map((r) =>
        r.pda === pda ? { ...r, job: { ...r.job, status: "Released" } } : r
      )
    );
    return undefined;
  };

  const resolveDispute = async (
    pda: string,
    clientBps: number,
    password?: string
  ): Promise<string | undefined> => {
    const release = clientBps === 0;
    const nextStatus: JobStatus =
      clientBps === 10000 ? "Refunded" : clientBps === 0 ? "Released" : "Resolved";

    if (!isMockPda(pda)) {
      const resolvedPassword =
        password ||
        (typeof window !== "undefined"
          ? window.sessionStorage.getItem("proofpay_admin_passcode") || undefined
          : undefined) ||
        process.env.NEXT_PUBLIC_ADMIN_PASSWORD ||
        "admin";

      const res = await adminResolve(pda, release, resolvedPassword);
      const txSig = res.txSignature ?? undefined;
      if (txSig) setLastTxSignature(txSig);

      const normalizedJob = res.job ? normalizeOnChainJob(res.job) : null;
      setRecords((prev) =>
        prev.map((r) =>
          r.pda === pda
            ? {
                ...r,
                txSignature: txSig ?? r.txSignature,
                job: normalizedJob ?? { ...r.job, status: nextStatus },
              }
            : r
        )
      );
      return txSig;
    }

    setRecords((prev) =>
      prev.map((r) =>
        r.pda === pda ? { ...r, job: { ...r.job, status: nextStatus } } : r
      )
    );
    return undefined;
  };

  const resetDemoData = () => {
    window.localStorage.removeItem(STORAGE_KEY);
    setRecords(SEED_JOBS);
    syncJobsFromBackend().catch(() => {});
  };

  return (
    <JobsContext.Provider
      value={{
        records,
        isLoaded,
        isLiveChain: isReady,
        lastTxSignature,
        getJobByPda,
        refreshJobOnChain,
        syncJobsFromBackend,
        loadJobByPda,
        createJob,
        createJobWithPollar,
        updateJobPrice,
        submitWork,
        recordVerdict,
        approveJob,
        disputeJob,
        finalizeJob,
        resolveDispute,
        resetDemoData,
      }}
    >
      {children}
    </JobsContext.Provider>
  );
}

export function useJobs() {
  const ctx = useContext(JobsContext);
  if (!ctx) {
    throw new Error("useJobs must be used inside JobsProvider");
  }
  return ctx;
}