import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (jar.has(n) ? { name: n, value: jar.get(n)! } : undefined),
    set: (n: string, v: string) => void jar.set(n, v),
    delete: (n: string) => void jar.delete(n),
  }),
}));

import { getBackend } from "@/lib/backend";
import { getChat } from "@/lib/chat-cookie";
import { setSession } from "@/lib/session";
import { GET as allowance, POST as chat } from "./concierge/route";
import { CHAT_LIMITS } from "@/lib/chat-allowance";
import { POST as signout } from "./auth/signout/route";

process.env.LOCAL_EMAIL_DIR = ".local-email/concierge-test";
const ORIGIN = "http://localhost:3100";
const fromVisitor = (ip: string, body?: unknown) =>
  new Request(`${ORIGIN}/api/concierge`, {
    method: body === undefined ? "GET" : "POST",
    headers: { origin: ORIGIN, "content-type": "application/json", "x-forwarded-for": ip },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const req = (body: unknown) =>
  new Request(`${ORIGIN}/api/concierge`, {
    method: "POST",
    headers: { origin: ORIGIN, "content-type": "application/json" },
    body: JSON.stringify(body),
  });

async function signIn(email: string) {
  const { wallet } = await getBackend().verifySignIn(email, Date.now());
  await setSession({ walletId: wallet.id, email });
  return wallet.id;
}

describe("concierge", () => {
  beforeEach(() => jar.clear());

  it("answers guests without touching a wallet, and needs a message", async () => {
    const res = await chat(req({ message: "who is Piyush?", fresh: true }));
    expect(res.status).toBe(200);
    expect((await res.json()).orderPlaced).toBe(false);
    expect((await getChat("guest"))?.sessionId).toBe("stub-guest");
    expect((await chat(req({ message: " " }))).status).toBe(400);
    const wallet = await signIn("chat1@example.com");
    expect(await getChat(wallet)).toBeNull();
    expect((await chat(req({ message: " " }))).status).toBe(400);
  });

  it("answers, and ignores another wallet's chat cookie", async () => {
    const first = await signIn("chat2@example.com");
    const res = await chat(req({ message: "balance?", fresh: true }));
    expect((await res.json()).reply).toBe("You have 50 points.");
    expect((await getChat(first))?.sessionId).toBe("stub-session");
    const second = await signIn("chat3@example.com");
    expect(await getChat(second)).toBeNull();
  });

  it("gives each guest a daily allowance, and a peek spends nothing", async () => {
    const ip = "203.0.113.7";
    expect((await (await allowance(fromVisitor(ip))).json()).allowance).toMatchObject({
      limit: CHAT_LIMITS.guest,
      remaining: CHAT_LIMITS.guest,
      resetsAt: null,
    });
    for (let i = CHAT_LIMITS.guest - 1; i >= 0; i--) {
      const res = await chat(fromVisitor(ip, { message: "hi" }));
      expect((await res.json()).allowance.remaining).toBe(i);
    }
    const refused = await chat(fromVisitor(ip, { message: "hi" }));
    expect(refused.status).toBe(429);
    expect((await (await allowance(fromVisitor(ip))).json()).allowance.remaining).toBe(0);
    expect((await chat(fromVisitor("203.0.113.8", { message: "hi" }))).status).toBe(200);
  });

  it("gives a signed-in visitor their own, larger allowance", async () => {
    await signIn("chat6@example.com");
    const res = await allowance(fromVisitor("203.0.113.7"));
    expect((await res.json()).allowance).toMatchObject({
      limit: CHAT_LIMITS.signedIn,
      remaining: CHAT_LIMITS.signedIn,
    });
  });

  it("is cleared on sign out", async () => {
    await signIn("chat4@example.com");
    await chat(req({ message: "hi", fresh: true }));
    expect(jar.has("ps_chat")).toBe(true);
    await signout(new Request(`${ORIGIN}/api/auth/signout`, { method: "POST", headers: { origin: ORIGIN } }));
    expect(jar.has("ps_chat")).toBe(false);
  });

  it("reports an order placed in chat", async () => {
    const id = await signIn("chat5@example.com");
    await getBackend().completeTask(id, "feedback");
    const res = await chat(req({ message: "order ask-sfcc-question", fresh: true }));
    expect((await res.json()).orderPlaced).toBe(true);
  });
});
