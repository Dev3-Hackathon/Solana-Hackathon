"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { WalletReadyState } from "@solana/wallet-adapter-base";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { PhantomWalletName } from "@solana/wallet-adapter-wallets";
import { useSession } from "../../../context/SessionContext";

function formatDateTimeStamp(date: Date): string {
  return new Intl.DateTimeFormat("en-MY", {
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(date);
}

export default function SellerOnboardingPage() {
  const router = useRouter();
  const {
    phantomAddress,
    pollarAddress,
    isPhantomConnected,
    isPollarConnected,
    setRole,
    completeOnboarding,
  } = useSession();

  const { wallet, wallets, select, connect, disconnect, connecting } = useWallet();
  const { setVisible } = useWalletModal();

  const [phantomError, setPhantomError] = useState<string | null>(null);
  const [pendingConnect, setPendingConnect] = useState(false);
  const [copiedAddress, setCopiedAddress] = useState(false);
  const [walletTimestamp, setWalletTimestamp] = useState<Date | null>(null);

  const phantomWallet = wallets.find((w) => w.adapter.name === PhantomWalletName);
  const isPhantomAvailable =
    phantomWallet?.readyState === WalletReadyState.Installed ||
    phantomWallet?.readyState === WalletReadyState.Loadable;

  useEffect(() => {
    setRole("seller");
  }, [setRole]);

  useEffect(() => {
    if (!isPhantomConnected || !phantomAddress) {
      setWalletTimestamp(null);
      return;
    }
    setWalletTimestamp(new Date());
    setPendingConnect(false);
    setPhantomError(null);
  }, [isPhantomConnected, phantomAddress]);

  useEffect(() => {
    if (!pendingConnect) return;
    if (wallet?.adapter.name !== PhantomWalletName) return;

    let cancelled = false;
    setPendingConnect(false);
    connect().catch((err) => {
      if (cancelled) return;
      setPhantomError(
        err instanceof Error
          ? err.message
          : "Could not connect Phantom wallet. Ensure Phantom is unlocked or use Demo Seller Mode."
      );
    });
    return () => {
      cancelled = true;
    };
  }, [pendingConnect, wallet, connect]);

  const handleConnectPhantom = async () => {
    setPhantomError(null);
    if (!isPhantomAvailable) {
      setPhantomError(
        "Phantom extension not detected — install Phantom, pick another wallet, or continue with Demo Seller Mode below."
      );
      setVisible(true);
      return;
    }

    if (wallet?.adapter.name === PhantomWalletName) {
      try {
        await connect();
      } catch (err) {
        setPhantomError(
          err instanceof Error
            ? err.message
            : "Could not connect Phantom wallet. Ensure Phantom is unlocked."
        );
      }
      return;
    }

    setPendingConnect(true);
    select(PhantomWalletName);
  };

  const handleDisconnectPhantom = async () => {
    setPhantomError(null);
    try {
      await disconnect();
    } catch (err) {
      setPhantomError(
        err instanceof Error ? err.message : "Failed to disconnect Phantom."
      );
    }
  };

  const handleCopyPhantomAddress = async () => {
    if (!phantomAddress) return;
    await navigator.clipboard.writeText(phantomAddress);
    setCopiedAddress(true);
    setTimeout(() => setCopiedAddress(false), 2000);
  };

  const handleEnterSellerPortal = () => {
    if (!isPhantomConnected && !isPollarConnected) {
      setPhantomError(
        "Connect your Phantom wallet first, or use Demo Seller Mode below to continue."
      );
      return;
    }
    completeOnboarding("seller");
    router.replace("/seller");
  };

  const handleContinueDemoSeller = () => {
    setPhantomError(null);
    completeOnboarding("seller");
    router.replace("/seller");
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-1">
          <span className="inline-block rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-semibold text-purple-800">
            Seller Onboarding · Phantom
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Connect Phantom Wallet
          </h1>
          <p className="text-sm text-slate-600">
            Connect your Phantom browser wallet to review deliverables, submit
            work, and receive payouts as a Seller (Freelancer).
          </p>
        </div>

        <Link
          href="/onboarding/client"
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          Client (Pollar) →
        </Link>
      </div>

      <div className="space-y-3 rounded-xl border border-purple-200 bg-purple-50/70 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-slate-900">
                Phantom Solana Wallet
              </span>
              <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[11px] font-semibold text-purple-800">
                Seller Ready
              </span>
            </div>

            {isPhantomConnected && phantomAddress ? (
              <div className="space-y-1">
                <p className="text-xs font-medium text-emerald-700">
                  Connected Address:{" "}
                  <span className="break-all font-mono">
                    {phantomAddress}
                  </span>
                </p>
                {walletTimestamp && (
                  <p className="text-[11px] font-medium tabular-nums text-slate-600">
                    Session timestamp: {formatDateTimeStamp(walletTimestamp)}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-600">
                Connect your Phantom extension to sign transactions and receive
                SOL payouts.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isPhantomConnected ? (
              <>
                <button
                  type="button"
                  disabled={connecting || pendingConnect}
                  onClick={handleConnectPhantom}
                  className="rounded-lg bg-purple-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-purple-700 disabled:opacity-50"
                >
                  {connecting || pendingConnect ? "Connecting Phantom..." : "Connect Phantom"}
                </button>
                <button
                  type="button"
                  onClick={() => setVisible(true)}
                  className="rounded-lg border border-purple-200 bg-white px-3 py-2 text-xs font-semibold text-purple-800 hover:bg-purple-50"
                >
                  All Wallets
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleCopyPhantomAddress}
                  className="rounded-lg border border-purple-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {copiedAddress ? "Copied!" : "Copy Address"}
                </button>
                <button
                  type="button"
                  onClick={handleDisconnectPhantom}
                  className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                >
                  Disconnect
                </button>
              </>
            )}
          </div>
        </div>

        {phantomError && (
          <p className="text-xs font-medium text-red-600">{phantomError}</p>
        )}

        {!isPhantomConnected && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-purple-200/80 pt-3">
            <p className="text-xs text-slate-600">
              {isPollarConnected && pollarAddress
                ? `Pollar wallet detected (${pollarAddress.slice(0, 4)}...${pollarAddress.slice(-4)}). You can continue with it or use Demo Seller Mode.`
                : "No Phantom extension installed? You can still explore the Seller Portal with a demo seller wallet."}
            </p>
            <button
              type="button"
              onClick={handleContinueDemoSeller}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {isPollarConnected ? "Continue with Pollar Wallet" : "Continue with Demo Seller Wallet"}
            </button>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between pt-2">
        <Link
          href="/onboarding"
          className="text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          ← Back to Role Selection
        </Link>

        <button
          type="button"
          onClick={handleEnterSellerPortal}
          className="rounded-lg bg-purple-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-purple-700"
        >
          Continue to Seller Portal →
        </button>
      </div>
    </div>
  );
}