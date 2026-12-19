import "server-only";

/** Options for the shop's own cookies: server-only, sent on same-site navigation, HTTPS outside dev. */
export function cookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV !== "development",
    sameSite: "lax",
    path: "/",
    maxAge: maxAgeSeconds,
  } as const;
}
