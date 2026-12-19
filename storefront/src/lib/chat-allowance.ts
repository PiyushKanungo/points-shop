import "server-only";
import { getBackend, type RateLimitResult } from "./backend";
import { rateLimitKey } from "./bot-check";
import { ShopError } from "./errors";
import type { Session } from "./session";
import { clientIp } from "./turnstile";

/**
 * How many concierge questions people can ask. Every question is an Agentforce request, and this
 * is a free personal project, so each visitor gets a daily allowance and the shop as a whole has
 * a daily cap that keeps one person from using up the concierge for everyone else.
 */
export const CHAT_LIMITS = {
  /** Visitors who aren't signed in, counted per network address. */
  guest: 5,
  /** Signed-in visitors, counted per wallet. */
  signedIn: 20,
  /** Everyone together. */
  shop: 200,
  windowMinutes: 24 * 60,
} as const;

/** What the chat panel shows: questions left for this visitor and when the allowance renews. */
export interface ChatAllowance {
  limit: number;
  remaining: number;
  /** ISO time the visitor's allowance renews; null before their first question. */
  resetsAt: string | null;
}

function visitorKey(request: Request, session: Session | null): { key: string; limit: number } {
  if (session) return { key: rateLimitKey("chat-wallet", session.walletId), limit: CHAT_LIMITS.signedIn };
  // Without an address (local development) every guest shares one allowance.
  return { key: rateLimitKey("chat-guest", clientIp(request) ?? "unknown"), limit: CHAT_LIMITS.guest };
}

function toAllowance(limit: number, result: RateLimitResult): ChatAllowance {
  return { limit, remaining: result.remaining, resetsAt: result.resetsAt };
}

/** The visitor's allowance, without using any of it. */
export async function peekChatAllowance(request: Request, session: Session | null): Promise<ChatAllowance> {
  const { key, limit } = visitorKey(request, session);
  return toAllowance(limit, await getBackend().rateLimit(key, limit, CHAT_LIMITS.windowMinutes, true));
}

/**
 * Uses one question of the visitor's allowance and of the shop's daily cap. Throws RATE_LIMITED
 * when either is used up; a visitor who is out of questions doesn't count against the shop.
 */
export async function spendChatQuestion(request: Request, session: Session | null): Promise<ChatAllowance> {
  const backend = getBackend();
  const { key, limit } = visitorKey(request, session);
  const before = await backend.rateLimit(key, limit, CHAT_LIMITS.windowMinutes, true);
  if (!before.allowed) {
    throw new ShopError(
      "RATE_LIMITED",
      "You've used today's questions. The concierge will have more for you tomorrow.",
    );
  }
  const shop = await backend.rateLimit(rateLimitKey("chat-shop", "all"), CHAT_LIMITS.shop, CHAT_LIMITS.windowMinutes);
  if (!shop.allowed) {
    throw new ShopError(
      "RATE_LIMITED",
      "The concierge has answered all it can for today. It's a free personal project, so please come back tomorrow.",
    );
  }
  return toAllowance(limit, await backend.rateLimit(key, limit, CHAT_LIMITS.windowMinutes));
}
