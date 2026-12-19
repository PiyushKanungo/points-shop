import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson } from "@/lib/api";
import { assertHuman } from "@/lib/bot-check";
import { getBackend } from "@/lib/backend";
import { peekChatAllowance, spendChatQuestion } from "@/lib/chat-allowance";
import { clearChat, getChat, GUEST, setChat } from "@/lib/chat-cookie";
import { sendEmail } from "@/lib/email/send";
import { orderConfirmedEmail, ownerOrderAlert } from "@/lib/email/templates";
import { getEnv } from "@/lib/env";
import { errorResponse, ShopError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { getSession } from "@/lib/session";

export const maxDuration = 60;

const bodySchema = z.object({
  message: z.string().trim().min(1, "Type a message.").max(500, "Keep it to 500 characters."),
  /** True for the first message after the panel opens with no history: starts a fresh chat. */
  fresh: z.boolean().optional(),
});

/** The visitor's question allowance, for the chat panel to show before they ask anything. */
export async function GET(request: Request) {
  try {
    return NextResponse.json({ allowance: await peekChatAllowance(request, await getSession()) });
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * One chat turn, which uses one question of the visitor's daily allowance (see chat-allowance.ts). The agent sees the visitor's text plus a server-held chat key; nothing else identifies the wallet.
 * Visitors who aren't signed in chat as guests: no key, so the agent can talk about the shop but not any wallet.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await assertHuman(request, undefined, false);
    const { message, fresh } = await readJson(request, bodySchema);
    const backend = getBackend();
    const session = await getSession();
    const allowance = await spendChatQuestion(request, session);

    if (!session) {
      const previous = fresh ? null : await getChat(GUEST);
      const result = await backend.sendGuestChat(message, previous?.sessionId);
      await setChat({ walletId: GUEST, chatKey: GUEST, sessionId: result.sessionId });
      return NextResponse.json({ reply: result.reply, orderPlaced: false, allowance });
    }

    let chat = fresh ? null : await getChat(session.walletId);
    chat ??= { walletId: session.walletId, chatKey: await backend.startChat(session.walletId) };

    let result;
    try {
      result = await backend.sendChat(session.walletId, chat.chatKey, message, chat.sessionId);
    } catch (error) {
      if (error instanceof ShopError && error.code === "INVALID_STATE") await clearChat();
      throw error;
    }
    await setChat({ ...chat, sessionId: result.sessionId });

    const placed = await emailNewOrders(session.walletId, session.email, result.reply);
    return NextResponse.json({ reply: result.reply, orderPlaced: placed, allowance });
  } catch (error) {
    return errorResponse(error);
  }
}

/** When the reply names an order placed in the last two minutes, sends the same emails as checkout. */
async function emailNewOrders(walletId: string, email: string, reply: string): Promise<boolean> {
  if (!/PS-\d+/.test(reply)) return false;
  try {
    const backend = getBackend();
    const orders = (await backend.listOrders(walletId)).filter(
      (o) =>
        reply.includes(o.orderNumber) &&
        o.status === "Awaiting Details" &&
        Date.now() - new Date(o.createdAt).getTime() < 2 * 60_000,
    );
    if (orders.length === 0) return false;
    const { balance } = await backend.getWallet(walletId);
    const env = getEnv();
    await Promise.all([
      sendEmail({ kind: "order-confirmed", to: email, ...orderConfirmedEmail(env.siteUrl, orders, balance) }),
      sendEmail({ kind: "owner-alert", to: env.OWNER_EMAIL, ...ownerOrderAlert(env.siteUrl, email, orders) }),
    ]);
    return true;
  } catch (error) {
    console.error("[concierge] order emails failed", error);
    return false;
  }
}
