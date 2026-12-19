import type { CSSProperties } from "react";
import type { Offering } from "@/lib/backend/types";

/** Short names for the route labels; anything new falls back to its full name. */
const SHORT: Record<string, string> = {
  "ask-sfcc-question": "A question answered",
  "resume-review": "Resume review",
  "career-chat": "Career chat",
  "mock-interview": "Mock interview",
};

export const shortName = (o: Offering) => SHORT[o.slug] ?? o.name;

const W = 1200;
const H = 400;
const LEFT = 24;
const RIGHT = 150;
const TOP = 70;
const BOTTOM = 340;

/**
 * The points scale drawn as a climb: distance along the route is points.
 * Each offering sits where its price is, so the gaps between stops are real.
 */
export function PointsRoute({ offerings, startPoints }: { offerings: Offering[]; startPoints: number }) {
  const stops = [...offerings].sort((a, b) => a.pointsPrice - b.pointsPrice);
  const max = Math.max(...stops.map((o) => o.pointsPrice), startPoints, 1);

  const at = (p: number) => {
    const t = p / max;
    const lift = t + 0.05 * Math.sin(t * Math.PI * 3);
    return { x: LEFT + t * (W - LEFT - RIGHT), y: BOTTOM - lift * (BOTTOM - TOP) };
  };

  const samples = Array.from({ length: 81 }, (_, i) => at((i / 80) * max));
  const d = samples.map((s, i) => `${i ? "L" : "M"}${s.x.toFixed(1)} ${s.y.toFixed(1)}`).join(" ");
  const start = at(startPoints);

  return (
    <>
      {/* Wide screens: the drawn route. The list below carries the same facts for everyone else. */}
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden className="hidden h-auto w-full overflow-visible md:block">
        <path
          d={d}
          pathLength={1}
          className="route-line"
          fill="none"
          stroke="var(--ink)"
          strokeWidth={2.5}
          strokeLinecap="round"
        />

        <g className="route-stop" style={{ "--at": 0 } as CSSProperties}>
          <circle cx={start.x} cy={start.y} r={9} fill="var(--trail)" />
          <text x={start.x + 2} y={start.y + 40} fontSize={19} fill="var(--ink)">
            <tspan fontWeight={600} fill="var(--trail)">
              {startPoints}
            </tspan>{" "}
            when you sign in
          </text>
        </g>

        {stops.map((o, i) => {
          const p = at(o.pointsPrice);
          const above = i % 2 === 0;
          return (
            <a
              key={o.slug}
              href={`#offer-${o.slug}`}
              tabIndex={-1}
              className="route-stop"
              style={{ "--at": o.pointsPrice / max } as CSSProperties}
            >
              <circle cx={p.x} cy={p.y} r={8} fill="var(--paper)" stroke="var(--ink)" strokeWidth={2.5} />
              <text x={p.x} y={above ? p.y - 50 : p.y + 42} textAnchor="middle" fontSize={19} fill="var(--ink)">
                {shortName(o)}
              </text>
              <text x={p.x} y={above ? p.y - 24 : p.y + 68} textAnchor="middle" fontSize={19} fill="var(--muted)">
                <tspan fontWeight={600} fill="var(--trail)">
                  {o.pointsPrice}
                </tspan>{" "}
                points
              </text>
            </a>
          );
        })}
      </svg>

      <ol className="space-y-0 md:sr-only">
        <li className="flex items-baseline gap-4 border-l-2 border-ink py-2 pl-5">
          <span className="num w-12 shrink-0 text-xl text-trail">{startPoints}</span>
          <span>when you sign in</span>
        </li>
        {stops.map((o) => (
          <li key={o.slug} className="flex items-baseline gap-4 border-l-2 border-ink py-2 pl-5">
            <span className="num w-12 shrink-0 text-xl text-trail">{o.pointsPrice}</span>
            <a href={`#offer-${o.slug}`} className="underline decoration-line hover:decoration-ink">
              {shortName(o)}
            </a>
          </li>
        ))}
      </ol>
    </>
  );
}
