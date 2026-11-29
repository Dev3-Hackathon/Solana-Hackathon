# ProofPay

**AI-arbitrated freelance escrow on Solana, with payments powered by Pollar.**

Clients sign in with Google through Pollar and pay into an on-chain escrow. An AI reviewer checks the freelancer's work against the client's written acceptance criteria and **proposes** a verdict. The Solana program **enforces** a dispute window and releases or refunds the funds. A human admin decides only when someone disputes.

| | |
|---|---|
| **Demo video** | _https://drive.google.com/drive/folders/1oHLf7CLi9uPdMbkE4Lm5oOS6LupTwfDV?usp=sharing_ |
| **Live app** | https://solana-hackathon-puce.vercel.app (Solana devnet; free hosting, so the first load can take up to 60 s) |
| **Program (devnet)** | [`7UDkjnY69veXxyVm8DkSbfKgMz1jd4w7M3geonDAmiZu`](https://explorer.solana.com/address/7UDkjnY69veXxyVm8DkSbfKgMz1jd4w7M3geonDAmiZu?cluster=devnet) |
| **Track** | Pollar: *Best Solana app powered by Pollar* |

---

## The problem

- Freelancers deliver work and then don't get paid.
- Clients pay up front for work that doesn't match the brief.
- Platforms like Upwork and Fiverr take 10–20% in fees, and disputes take days because there's no fast, neutral first review.

## The solution

1. **Escrow on Solana.** The client's SOL is locked in a program-owned account (a PDA). Nobody can take it out except through the program's rules.
2. **AI first-pass review.** The client writes acceptance criteria, whose hash is stored on-chain. When work is submitted, an AI checks each criterion, cites evidence from the deliverable, and returns pass, fail or inconclusive.
3. **Dispute window.** The AI verdict is only a proposal. If nobody disputes within the window, anyone can call `finalize`, which pays the freelancer on a pass or refunds the client on a fail. A dispute sends the job to a human admin.

> **Key principle: the AI never controls the money.** The AI's key can only propose a verdict and relay status changes. It has no instruction that moves funds.

---

## User flow

### Client
1. **Signs in with Google through Pollar**, which gives them an embedded Solana wallet with no browser extension and no seed phrase.
2. **Creates a job:** title and acceptance criteria. A **price guardrail** suggests a fair range and blocks lowball offers.
3. **Clicks "Pay escrow with Pollar".** Behind the scenes:
   - the spec is hashed and stored (`POST /api/specs`)
   - the backend creates the job on-chain for the client (`create_job_for`)
   - **Pollar `sendPayment` sends the SOL straight to the job's escrow address**
   - the backend checks the balance on-chain (`confirm_funding`), and the job becomes **Funded**

### Freelancer
1. Opens the funded job and submits a **public GitHub repo** or document URL.
2. The backend saves a snapshot of the deliverable, hashes it (**SHA-256**), and records the URI and hash on-chain (`submit_work_for`).
3. The AI reviews that exact snapshot against each criterion. The verdict, with per-criterion evidence and confidence, is posted on-chain (`propose_verdict`), and the **dispute window** starts.

### Settlement
- **No dispute:** after the window, anyone calls `finalize`, which pays the freelancer (pass) or refunds the client (fail).
- **Dispute:** either party can dispute inside the window (`dispute_for`). An **inconclusive** verdict goes straight to dispute.
- **Admin:** reviews the deliverable, the dispute notes and the full AI report, then releases or refunds with `resolve_dispute`, signed by a separate admin key.
- **No verdict at all** (e.g. the AI service is down): after the window, either party can escalate to the admin, so funds can't get stuck.

---

## How Pollar is integrated

| Pollar feature | Where ProofPay uses it |
|---|---|
| `@pollar/react` `PollarProvider` + **social login** | Client onboarding: Google or email login creates an **embedded Solana wallet** (Pollar Test mode, devnet) |
| `usePollar().sendPayment({ chain: 'SOLANA', destination, amount })` | **Pay escrow with Pollar:** the client pays the job's escrow PDA directly. Our program's `confirm_funding` then checks on-chain that the PDA holds the amount. |
| Pollar wallet UI: balance, **Send / Receive**, test-SOL link | Clients see their balance, top up and move funds inside the app |
| `@pollar/solana-wallet-standard-adapter` | Lets users sign in through Pollar with an existing wallet such as Phantom |

**Why the escrow isn't just a Pollar transfer:** if a payout were a plain wallet-to-wallet payment, the money would never really be locked. So the funds sit in a **program-owned account**, and only the program can release them, after the AI verdict and dispute window, or an admin decision.

**Pollar wallets can't sign custom Solana program calls yet** (only payments and swaps). So for Pollar users, our backend **relays** the status-changing steps (`create_job_for`, `submit_work_for`, `dispute_for`) and pays their fees. The relayer key still **can't move funds**. See *Limits* below.

---

## Try it yourself (devnet)

1. Open https://solana-hackathon-puce.vercel.app. Allow up to 60 s for the free servers to wake up.
2. **Sign Up / Login → Client (Pollar Wallet) → Customer (Client) → Continue with Google.**
3. Fund your new Pollar wallet with devnet SOL: use **Get test SOL** in the Pollar balance window, or https://faucet.solana.com. About 1.2 SOL is enough.
4. **Client Portal:** enter a title, e.g. `Node web service starter`, and criteria, e.g. `Has a Dockerfile, Includes automated tests, Has a README explaining how to run it` → **Check AI Fair Price** → pick an amount in the band → **Pay escrow with Pollar**.
5. In a second browser profile: **Sign Up / Login → Seller → Seller (Freelancer) → Continue with Demo Seller Wallet** → open the job → submit `https://github.com/GoogleCloudPlatform/cloud-run-microservice-template-nodejs` → **Refresh On-Chain State** to see the AI verdict.
6. Wait for the 5-minute dispute window → **Finalize Job** → follow the transaction link to Solana Explorer.

---

## Architecture

```
 Next.js frontend (Vercel) ── Pollar SDK (login, wallet, sendPayment)
        │ HTTPS
        ▼
 Express backend (Render) ── SQLite (specs, snapshots, AI reports, dispute notes)
   │  relayer / arbiter key           │
   ▼                                  ▼
 Anchor program (Solana devnet)   FastAPI AI service (Render) ── Gemini
   escrow PDAs = source of truth
   for money and job status
```

| Part | Tech | Folder | Hosted at |
|---|---|---|---|
| Smart contract | Rust, Anchor 0.32.1 | `programs/escrow`, `tests/` | Solana devnet |
| Backend | Node 22, TypeScript, Express, better-sqlite3, `@coral-xyz/anchor` | `backend/` | https://proofpay-backend-iujd.onrender.com |
| AI service | Python, FastAPI, Pydantic, Gemini | `ai-service/` | https://proofpay-ai-ji9u.onrender.com |
| Frontend | Next.js, React, TypeScript, Tailwind, Pollar SDK | `frontend/` | https://solana-hackathon-puce.vercel.app |

### Backend API (main routes)
| Route | Purpose |
|---|---|
| `GET /api/health` | status, arbiter balance, AI service reachability |
| `POST /api/specs` | store and hash a job spec |
| `POST /api/jobs/create-for` | relayer creates the job on-chain for a Pollar client |
| `POST /api/jobs/:pda/confirm-funding` | confirm the Pollar payment landed in the escrow PDA |
| `POST /api/jobs/:pda/submit-for` | snapshot + hash the deliverable, `submit_work_for` on-chain |
| `POST /api/jobs/:pda/evaluate` | run the AI review, post `propose_verdict` |
| `POST /api/jobs/:pda/dispute-for` | relay a dispute for the client or freelancer |
| `POST /api/jobs/:pda/finalize` | settle after the window |
| `POST /api/admin/jobs/:pda/resolve` | admin release or refund (password-protected) |
| `GET /api/jobs`, `GET /api/jobs/:pda`, `GET /api/reports/:pda` | read jobs and AI reports |

---

## On-chain program

**Program ID:** `7UDkjnY69veXxyVm8DkSbfKgMz1jd4w7M3geonDAmiZu` (devnet) · **14 instructions**

| Instruction | Who signs | What it does |
|---|---|---|
| `create_job` / `create_job_for` | client / backend relayer | create the job PDA: spec hash, amount, freelancer, deadline, dispute window |
| `fund_job` / `confirm_funding` | client / anyone | lock SOL in the PDA, or confirm a Pollar payment arrived |
| `accept_job`, `submit_work` / `submit_work_for` | freelancer / relayer | record the deliverable URI + SHA-256 hash |
| `propose_verdict` | AI arbiter | store pass, fail or inconclusive, the score and the report URI; start the window |
| `approve` | client | release early |
| `dispute` / `dispute_for` | client or freelancer / relayer | escalate inside the window, or after the no-verdict timeout |
| `finalize` | anyone | after the window: pay the freelancer (pass) or refund the client (fail) |
| `resolve_dispute` | admin | final human decision: release or refund |
| `cancel_job` | client | refund before acceptance, or after a missed deadline |

**Security design**
- Every gated instruction checks its signer against the job (`has_one`), and every instruction checks the job's status first.
- **The arbiter / relayer key can't move funds.** Funds leave the PDA only through `finalize`, `approve`, `resolve_dispute` or `cancel_job`, and always to the job's own client or freelancer address.
- The arbiter and admin addresses are **constants in the program**, so a client can't make themselves arbiter.
- Checked maths, the chain clock for all time checks, size limits on strings, and payouts never touch the account's rent.
- An inconclusive verdict always goes to a human.
- Tests: `anchor test` (30 tests covering the core escrow, timeouts and the Pollar funding path).

---

## AI review

- **Input:** job spec, acceptance criteria, and the deliverable **snapshot**: the exact bytes whose hash is on-chain.
- **Output** (validated with Pydantic): `verdict`, `score` (0–100), and per criterion `met` (true, false or unverifiable), `evidence` and `confidence`, plus a summary and risks.
- **Prompt-injection defence:** the deliverable is wrapped and labelled as **untrusted data**, and the model is told never to follow instructions inside it.
- **Pass rule (enforced in code, not just the prompt):** the on-chain verdict is pass only if the AI says pass, the score is 70 or more, **and every criterion is met**.
- If the model fails or returns invalid output, the result is inconclusive, which means human review.
- Models: Gemini, with fallback models and timeouts.

---

## Run it locally

You need Node 22, Python 3.11+, the Solana CLI, and devnet SOL.

```bash
# 1. AI service (port 8000)
cd ai-service && python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
echo "GEMINI_API_KEY=..." > .env
.venv/bin/uvicorn app.main:app --port 8000

# 2. Backend (port 4000)
cd backend && npm install
cp src/.env.examples .env        # then fill in, see the table below
npm run dev

# 3. Frontend (port 3000)
cd frontend && npm install
# create .env.local, see the table below
npm run dev
```

**Environment variables**

| Service | Variable | Example / notes |
|---|---|---|
| backend | `PROGRAM_ID` | `7UDkjnY69veXxyVm8DkSbfKgMz1jd4w7M3geonDAmiZu` |
| backend | `RPC_URL` | `https://api.devnet.solana.com` |
| backend | `ARBITER_KEYPAIR_PATH` | path to the arbiter keypair JSON (never commit it) |
| backend | `ADMIN_KEYPAIR_PATH`, `ADMIN_PASSWORD` | admin key file + a strong password (never commit them) |
| backend | `AI_SERVICE_URL` | `http://localhost:8000` |
| backend | `BACKEND_PUBLIC_URL` | `http://localhost:4000` |
| backend | `GITHUB_TOKEN` | a fine-grained token with public read-only access (avoids GitHub rate limits) |
| backend | `DATABASE_PATH` | `./data/proofpay.db` |
| ai-service | `GEMINI_API_KEY` | from Google AI Studio |
| frontend | `NEXT_PUBLIC_PROGRAM_ID` | same as `PROGRAM_ID` |
| frontend | `NEXT_PUBLIC_BACKEND_URL` | `http://localhost:4000` |
| frontend | `NEXT_PUBLIC_RPC_URL` | `https://api.devnet.solana.com` |
| frontend | `NEXT_PUBLIC_POLLAR_API_KEY` | Pollar Test-mode public key (`pub_testnet_…`) |
| frontend | `NEXT_PUBLIC_ADMIN_WALLET` | `5Uqhxi1fSVsb1S9wsUogMw4kNNJsy6Qnr28aQ735m2cU` |

Program: `anchor build && anchor test --skip-build`. Health check: `curl http://localhost:4000/api/health` should show `"aiService": "up"`.

---

## Repository layout

```
programs/escrow/    Anchor program (Rust)
tests/              Anchor tests (TypeScript)
target/idl, types/  IDL + TS types (synced to frontend/ and backend/ by scripts/sync-idl.sh)
backend/            Express API, relayer, SQLite
ai-service/         FastAPI + Gemini reviewer
frontend/           Next.js app with Pollar
scripts/            key generation, IDL sync
```

---

## Limits (honest MVP notes) and roadmap

| Limit today | Next step |
|---|---|
| Pollar users rely on our **backend relayer** for submit and dispute. The backend checks the wallet address but doesn't yet verify the request came from that user. | Verify a Pollar session or wallet signature per request; let embedded wallets sign program calls once Pollar supports it |
| The **demo seller** uses a placeholder address (`SeLLer2222…`), not a real wallet, and the dashboards include a few **built-in sample jobs** | Real seller onboarding with a Pollar or Phantom payout wallet; remove the sample data |
| The **price guardrail** is a rule-based estimate | AI-based fair-price estimate trained on past jobs |
| One admin key decides disputes | Multisig or jury of independent reviewers; dispute bonds |
| Escrow is in **SOL** | **USDC** escrow, plus **Pollar ramps** for cashing out to local bank accounts |
| Off-chain data (specs, AI report text) is in **SQLite**, which free hosting resets on restart. **The on-chain verdict and funds are unaffected.** | Postgres or Supabase |
| A disputed job waits for the admin indefinitely | Admin timeout or a fallback rule |
| Tests don't yet cover `submit_work_for` / `dispute_for` | Add relayer tests |
| Devnet only | Security audit, then mainnet |

---

## Team

| Name | Role |
|---|---|
| **Helya** | Solana program (Anchor), deployment, demo |
| **Hamza Memon** | Backend, relayer, program extensions |
| **Thejan** | Frontend, Pollar integration, AI service |
| **Yanfei** | Product and QA |

Built for the **Solana Dev3 hackathon**, 2026.
