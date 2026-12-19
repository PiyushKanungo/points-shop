"use client";

import Link from "next/link";
import { useSession } from "./Header";

/** Sign in for visitors; for a signed-in visitor, their balance and a way to spend it. */
export function HomeAction({ startPoints, centered = false }: { startPoints: number; centered?: boolean }) {
  const info = useSession();

  if (info?.signedIn) {
    return (
      <div className={`flex flex-col gap-2 ${centered ? "items-center" : "items-start"}`}>
        <a href="#buy" className="btn-primary min-h-12 px-6 text-base">
          Spend your points
        </a>
        <p className="text-sm text-muted">
          You have <span className="num font-medium text-trail">{info.balance ?? "–"}</span> points.
        </p>
      </div>
    );
  }

  return (
    <div className={`flex flex-col gap-2 ${centered ? "items-center" : "items-start"}`}>
      <Link href="/signin" className="btn-primary min-h-12 px-6 text-base">
        Sign in with email
      </Link>
      <p className="text-sm text-muted">
        You start with {startPoints} points. No money, just points.
      </p>
    </div>
  );
}
