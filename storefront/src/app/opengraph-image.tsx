import { ImageResponse } from "next/og";

export const alt = "Piyush's Points Shop: real SFCC help, paid for in points.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#1c1a17";
const PAPER = "#f3efe7";
const TRAIL = "#b23c19";

/** The image shown when a link to the shop is shared: the heading over the points route. */
export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: PAPER,
        color: INK,
        padding: "64px 72px",
      }}
    >
      <div style={{ display: "flex", fontSize: 30 }}>Piyush&apos;s Points Shop</div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", fontSize: 92, fontWeight: 600, lineHeight: 1.02, letterSpacing: -2 }}>
          Real SFCC help,
        </div>
        <div style={{ display: "flex", fontSize: 92, fontWeight: 600, lineHeight: 1.02, letterSpacing: -2 }}>
          paid for in points.
        </div>
      </div>
      <svg width="1056" height="120" viewBox="0 0 1056 120">
        <path d="M0 112 C 220 90, 420 80, 600 60 S 900 10, 1040 8" fill="none" stroke={INK} strokeWidth="4" />
        <circle cx="96" cy="100" r="11" fill={TRAIL} />
        <circle cx="1040" cy="8" r="8" fill={PAPER} stroke={INK} strokeWidth="4" />
      </svg>
    </div>,
    size,
  );
}
