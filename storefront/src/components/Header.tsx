"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { refreshShop, useShopRefresh } from "./refresh";

export interface SessionInfo {
  signedIn: boolean;
  email?: string;
  balance?: number | null;
  taskCounts?: Record<string, number>;
  cartCount: number;
}

async function fetchSession(): Promise<SessionInfo | null> {
  try {
    const res = await fetch("/api/session", { cache: "no-store" });
    return res.ok ? ((await res.json()) as SessionInfo) : null;
  } catch {
    return null; // Header stays in its loading state; pages show their own errors.
  }
}

export function useSession(): SessionInfo | null {
  const [info, setInfo] = useState<SessionInfo | null>(null);
  const load = useCallback(() => {
    void fetchSession().then((next) => {
      if (next) setInfo(next);
    });
  }, []);
  useEffect(() => {
    fetchSession().then((next) => {
      if (next) setInfo(next);
    });
  }, []);
  useShopRefresh(load);
  return info;
}

export function Header() {
  const info = useSession();
  const router = useRouter();

  async function signOut() {
    await fetch("/api/auth/signout", { method: "POST" });
    refreshShop();
    router.push("/");
    router.refresh();
  }

  const link = "rounded-full px-3 py-2 text-[0.95rem] text-ink/80 transition-colors hover:text-ink";

  return (
    <header>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-4 sm:px-8">
        <Link href="/" rel="home" className="font-display text-lg font-medium tracking-tight">
          Piyush&apos;s Points Shop
        </Link>
        <nav aria-label="Main" className="-mr-3 flex flex-wrap items-center gap-x-1">
          <Link href="/how-its-built" className={link}>
            How it&apos;s built
          </Link>
          {info?.signedIn && (
            <>
              <Link href="/orders" className={link}>
                Orders
              </Link>
              <Link href="/account" className={link}>
                Account
              </Link>
            </>
          )}
          <Link href="/cart" className={link}>
            Cart{info && info.cartCount > 0 ? ` (${info.cartCount})` : ""}
          </Link>
          {info?.signedIn ? (
            <>
              <Link href="/account" className="px-3 py-2 text-[0.95rem]" aria-label="Your points balance">
                <span className="num font-medium text-trail">
                  {typeof info.balance === "number" ? info.balance : "–"}
                </span>{" "}
                points
              </Link>
              <button type="button" onClick={signOut} className={link}>
                Sign out
              </button>
            </>
          ) : (
            info && (
              <Link href="/signin" className="btn-ghost ml-2 min-h-10 px-4 py-2">
                Sign in
              </Link>
            )
          )}
        </nav>
      </div>
    </header>
  );
}
