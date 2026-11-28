import { Verdict } from "../types";

const BACKEND_URL =
  process.env.NEXT_PUBLIC_BACKEND_URL || "https://proofpay-backend-iujd.onrender.com";

export function isMockPda(pda: string): boolean {
  return !pda || pda.startsWith("JobPda") || pda.includes("Mock");
}

export interface JobReportResult {
  success: boolean;
  isTimeout: boolean;
  message?: string;
  data: Verdict | null;
}

export interface HealthResponse {
  status: string;
  arbiterBalanceSol?: number;
}

export interface SpecResponse {
  specId?: string;
  specHash: number[] | string;
}

export interface LinkSpecResponse {
  verified: boolean;
}

export interface CreateJobForPayload {
  client: string;
  freelancer: string;
  amountLamports: number;
  specId?: string;
  deadline: number;
  disputeWindowSecs: number;
}

export interface CreateJobForResponse {
  jobPda: string;
  jobId?: number;
  txSignature?: string;
}

export interface ConfirmFundingResponse {
  status?: string;
  txSignature?: string;
  confirmed?: boolean;
  code?: string;
  error?: string;
}

export interface RelayerActionResult {
  ok?: boolean;
  txSignature?: string;
  signature?: string;
  job?: Record<string, unknown>;
  error?: string;
  message?: string;
  code?: string;
}

function extractTxSignature(
  payload: RelayerActionResult | null | undefined
): string | null {
  if (!payload) return null;
  return payload.txSignature ?? payload.signature ?? null;
}

function extractErrorMessage(
  data: RelayerActionResult,
  fallback: string
): string {
  return data.error || data.message || data.code || fallback;
}

export function buildCriteriaArray(rawInput: string, fallbackTitle?: string): string[] {
  const splitItems = rawInput
    .split(/[\r\n,;•]+/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

  const defaults = [
    fallbackTitle
      ? `Completes scope for "${fallbackTitle.trim()}"`
      : "Completes all agreed job deliverables",
    "Passes functional verification and quality checks",
    "Submitted cleanly for escrow review",
  ];

  const merged = [...splitItems];
  for (const fallbackItem of defaults) {
    if (merged.length >= 3) break;
    if (!merged.includes(fallbackItem)) {
      merged.push(fallbackItem);
    }
  }

  return merged;
}

export interface BackendJobSummary {
  pda: string;
  title: string;
  description: string;
  criteria?: string[];
  job: Record<string, unknown>;
  verdict?: Verdict | null;
  txSignature?: string | null;
  disputeReason?: string | null;
  disputeNotes?: Array<{ wallet: string; reason: string; createdAt: string }>;
}

export interface DisputeNote {
  wallet: string;
  reason: string;
  createdAt: string;
}

/**
 * Lists all known jobs owned by the backend's configured PROGRAM_ID.
 */
export async function fetchAllJobs(): Promise<BackendJobSummary[]> {
  try {
    const res = await fetch(`${BACKEND_URL}/api/jobs`, { cache: "no-store" });
    if (!res.ok) return [];
    const data = (await res.json()) as { jobs?: BackendJobSummary[] };
    return Array.isArray(data.jobs) ? data.jobs : [];
  } catch {
    return [];
  }
}

/**
 * Fetches the written spec linked to an on-chain job PDA.
 */
export async function fetchJobSpec(
  jobPda: string
): Promise<{ title: string; description: string; criteria: string[]; specHash: string } | null> {
  if (isMockPda(jobPda)) return null;
  try {
    const res = await fetch(
      `${BACKEND_URL}/api/jobs/${encodeURIComponent(jobPda)}/spec`,
      { cache: "no-store" }
    );
    if (!res.ok) return null;
    return (await res.json()) as {
      title: string;
      description: string;
      criteria: string[];
      specHash: string;
    };
  } catch {
    return null;
  }
}

/**
 * Fetches all dispute notes recorded for a job PDA.
 */
export async function fetchDisputeNotes(jobPda: string): Promise<DisputeNote[]> {
  if (isMockPda(jobPda)) return [];
  try {
    const res = await fetch(
      `${BACKEND_URL}/api/jobs/${encodeURIComponent(jobPda)}/dispute-notes`,
      { cache: "no-store" }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { notes?: DisputeNote[] };
    return Array.isArray(data.notes) ? data.notes : [];
  } catch {
    return [];
  }
}

/**
 * Fetches the decoded on-chain job state and optional txSignature from the backend.
 */
export async function fetchJobOnChain(jobPda: string): Promise<{
  job?: Record<string, unknown>;
  txSignature?: string | null;
} | null> {
  if (isMockPda(jobPda)) return null;
  const res = await fetch(
    `${BACKEND_URL}/api/jobs/${encodeURIComponent(jobPda)}`,
    {
      cache: "no-store",
    }
  );
  if (!res.ok) return null;
  const data = (await res.json()) as Record<string, unknown>;
  return {
    job: (data.job && typeof data.job === "object"
      ? data.job
      : data) as Record<string, unknown>,
    txSignature:
      typeof data.txSignature === "string"
        ? data.txSignature
        : typeof data.signature === "string"
        ? data.signature
        : null,
  };
}

/**
 * Relays work submission on-chain via arbiter key for a Pollar seller.
 */
export async function submitWorkFor(
  jobPda: string,
  url: string,
  wallet: string
): Promise<{ txSignature: string | null; job?: Record<string, unknown> }> {
  const res = await fetch(
    `${BACKEND_URL}/api/jobs/${encodeURIComponent(jobPda)}/submit-for`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, wallet }),
    }
  );
  const data = (await res.json().catch(() => ({}))) as RelayerActionResult;
  if (!res.ok) {
    throw new Error(extractErrorMessage(data, `submit-for failed (${res.status})`));
  }
  return {
    txSignature: extractTxSignature(data),
    job: data.job,
  };
}

/**
 * Relays a dispute on-chain via arbiter key for the client or freelancer.
 */
export async function disputeFor(
  jobPda: string,
  by: string,
  reason?: string
): Promise<{ txSignature: string | null; job?: Record<string, unknown> }> {
  const res = await fetch(
    `${BACKEND_URL}/api/jobs/${encodeURIComponent(jobPda)}/dispute-for`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        by,
        ...(reason ? { reason } : {}),
      }),
    }
  );
  const data = (await res.json().catch(() => ({}))) as RelayerActionResult;
  if (!res.ok) {
    throw new Error(extractErrorMessage(data, `dispute-for failed (${res.status})`));
  }
  return {
    txSignature: extractTxSignature(data),
    job: data.job,
  };
}

/**
 * Finalizes a job on-chain after the dispute window closes.
 */
export async function finalizeJobApi(
  jobPda: string
): Promise<{ txSignature: string | null; job?: Record<string, unknown> }> {
  const res = await fetch(
    `${BACKEND_URL}/api/jobs/${encodeURIComponent(jobPda)}/finalize`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    }
  );
  const data = (await res.json().catch(() => ({}))) as RelayerActionResult;
  if (!res.ok) {
    throw new Error(extractErrorMessage(data, `finalize failed (${res.status})`));
  }
  return {
    txSignature: extractTxSignature(data),
    job: data.job,
  };
}

/**
 * Resolves a disputed job via backend admin keypair after verifying admin password.
 */
export async function adminResolve(
  jobPda: string,
  release: boolean,
  password: string
): Promise<{ txSignature: string | null; job?: Record<string, unknown> }> {
  const res = await fetch(
    `${BACKEND_URL}/api/admin/jobs/${encodeURIComponent(jobPda)}/resolve`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ release, password }),
    }
  );
  const data = (await res.json().catch(() => ({}))) as RelayerActionResult;
  if (!res.ok) {
    throw new Error(
      extractErrorMessage(data, `admin resolve failed (${res.status})`)
    );
  }
  return {
    txSignature: extractTxSignature(data),
    job: data.job,
  };
}

/**
 * Y22: Fetches the AI verdict report for a job PDA.
 * Gracefully handles 404 REPORT_NOT_FOUND when a job was disputed after review timeout.
 */
export async function fetchJobReport(jobPda: string): Promise<JobReportResult> {
  if (isMockPda(jobPda)) {
    return {
      success: false,
      isTimeout: false,
      data: null,
    };
  }
  const res = await fetch(`${BACKEND_URL}/api/reports/${encodeURIComponent(jobPda)}`, {
    cache: "no-store",
  });

  if (res.status === 404) {
    const errorData = await res.json().catch(() => ({}));
    if (errorData.code === "REPORT_NOT_FOUND") {
      return {
        success: false,
        isTimeout: true,
        message: "No AI verdict was posted (review timed out).",
        data: null,
      };
    }
  }

  if (!res.ok) {
    throw new Error(`Failed to fetch job report (${res.status})`);
  }

  const data = (await res.json()) as Verdict;
  return {
    success: true,
    isTimeout: false,
    data,
  };
}

/**
 * B18: Checks backend health and arbiter relayer SOL balance.
 */
export async function fetchBackendHealth(): Promise<HealthResponse | null> {
  try {
    const res = await fetch(`${BACKEND_URL}/api/health`, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as HealthResponse;
  } catch {
    return null;
  }
}

/**
 * Step 1 of Create Job: Upload written spec to backend and receive canonical specId + specHash.
 */
export async function postJobSpec(payload: {
  title: string;
  description: string;
  criteria?: string[];
}): Promise<SpecResponse> {
  const normalizedCriteria =
    payload.criteria && payload.criteria.length >= 3
      ? payload.criteria
      : buildCriteriaArray(
          payload.criteria?.join(", ") || payload.description,
          payload.title
        );

  const res = await fetch(`${BACKEND_URL}/api/specs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...payload,
      criteria: normalizedCriteria,
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      err.error || err.message || `Failed to upload spec (${res.status})`
    );
  }

  return (await res.json()) as SpecResponse;
}

/**
 * Pollar Flow Step 2: Ask backend relayer to initialize the job PDA via create_job_for.
 */
export async function createJobFor(
  payload: CreateJobForPayload
): Promise<CreateJobForResponse> {
  const res = await fetch(`${BACKEND_URL}/api/jobs/create-for`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.jobPda) {
    throw new Error(
      data.error ||
        data.message ||
        `Failed to create job via relayer (${res.status})`
    );
  }

  return data as CreateJobForResponse;
}

/**
 * Pollar Flow Step 4: Confirm funding on-chain; retries ~5 times (2s apart) when NOT_FUNDED (409).
 */
export async function confirmJobFunding(
  jobPda: string,
  maxAttempts = 5,
  delayMs = 2000
): Promise<ConfirmFundingResponse> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const res = await fetch(
      `${BACKEND_URL}/api/jobs/${encodeURIComponent(jobPda)}/confirm-funding`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      }
    );

    const data = (await res.json().catch(() => ({}))) as ConfirmFundingResponse;

    if (res.ok) {
      return { ...data, confirmed: true };
    }

    const isNotFunded =
      res.status === 409 ||
      data.code === "NOT_FUNDED" ||
      String(data.error ?? "").toUpperCase().includes("NOT_FUNDED");

    if (isNotFunded && attempt < maxAttempts) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      continue;
    }

    throw new Error(
      data.error || `Funding confirmation failed (${res.status})`
    );
  }

  throw new Error("Funding not yet confirmed after retries (NOT_FUNDED).");
}

/**
 * Step 3 of Create Job: Link uploaded spec to the confirmed on-chain jobPda.
 * Expects { verified: true }; surfaces 404 (job not found) or 409 (specHash mismatch).
 */
export async function linkJobSpec(
  jobPda: string,
  specPayload: { specId?: string; specHash: number[] | string }
): Promise<LinkSpecResponse> {
  const res = await fetch(
    `${BACKEND_URL}/api/jobs/${encodeURIComponent(jobPda)}/link-spec`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(specPayload),
    }
  );

  const data = await res.json().catch(() => ({}));

  if (res.status === 404) {
    throw new Error(
      "Job PDA not found on-chain yet (404). Wait a moment and retry."
    );
  }
  if (res.status === 409) {
    throw new Error(
      "Spec hash mismatch (409): spec does not match on-chain job.specHash."
    );
  }
  if (!res.ok || !data.verified) {
    throw new Error(data.error || "Spec verification failed.");
  }

  return { verified: true };
}

/**
 * Triggers or retries AI evaluation for a Submitted job (B14 / B15).
 */
export async function triggerJobEvaluation(jobPda: string): Promise<void> {
  if (isMockPda(jobPda)) return;
  const res = await fetch(
    `${BACKEND_URL}/api/jobs/${encodeURIComponent(jobPda)}/evaluate`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
    }
  );

  if (res.status === 409) {
    const err = await res.json().catch(() => ({}));
    if (err.code === "EVALUATION_IN_PROGRESS") {
      throw new Error("AI evaluation is already running for this job.");
    }
    throw new Error(err.error || "Job is no longer in Submitted status.");
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Evaluation request failed (${res.status})`);
  }
}

export interface PriceEstimateResponse {
  recommendedSol: number;
  minSol: number;
  maxSol: number;
  rationale: string;
}

export async function estimateJobPrice(payload: {
  title: string;
  description: string;
}): Promise<PriceEstimateResponse> {
  try {
    const res = await fetch(`${BACKEND_URL}/api/specs/estimate-price`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      return (await res.json()) as PriceEstimateResponse;
    }
  } catch {
    // Fallback to local scope heuristic when backend route is unavailable
  }

  const text = `${payload.title} ${payload.description}`.toLowerCase();
  let baseSol = 1.0;

  if (/(audit|security|smart contract|anchor|token-2022|zk|rust)/.test(text)) {
    baseSol += 1.5;
  }
  if (/(indexer|backend|api|database|postgres|webhook|pipeline)/.test(text)) {
    baseSol += 0.8;
  }
  if (/(frontend|ui|dashboard|next\.js|react|wallet)/.test(text)) {
    baseSol += 0.6;
  }
  if (/(test|unit test|integration|ci|deploy)/.test(text)) {
    baseSol += 0.4;
  }

  const wordBonus = Math.min(
    1.0,
    Math.floor(text.split(/\s+/).length / 25) * 0.25
  );
  const recommendedSol = Number((baseSol + wordBonus).toFixed(2));
  const minSol = Number(Math.max(0.2, recommendedSol * 0.7).toFixed(2));
  const maxSol = Number((recommendedSol * 1.4).toFixed(2));

  return {
    recommendedSol,
    minSol,
    maxSol,
    rationale: "Estimated from technical scope, stack complexity, and deliverables.",
  };
}

export type SellerRateTier = "too_low" | "good" | "very_good";

export interface SellerRateAssessment {
  tier: SellerRateTier;
  label: "Too Low" | "Good" | "Very Good";
  estimate: PriceEstimateResponse;
  deltaPercent: number;
}

export async function evaluateSellerRate(payload: {
  title: string;
  description: string;
  offeredSol: number;
}): Promise<SellerRateAssessment> {
  const estimate = await estimateJobPrice({
    title: payload.title,
    description: payload.description,
  });

  const deltaPercent =
    estimate.recommendedSol > 0
      ? Math.round(
          ((payload.offeredSol - estimate.recommendedSol) /
            estimate.recommendedSol) *
            100
        )
      : 0;

  if (payload.offeredSol < estimate.minSol) {
    return {
      tier: "too_low",
      label: "Too Low",
      estimate,
      deltaPercent,
    };
  }

  if (payload.offeredSol >= estimate.recommendedSol * 1.15) {
    return {
      tier: "very_good",
      label: "Very Good",
      estimate,
      deltaPercent,
    };
  }

  return {
    tier: "good",
    label: "Good",
    estimate,
    deltaPercent,
  };
}