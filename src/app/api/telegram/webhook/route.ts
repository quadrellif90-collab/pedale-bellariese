import { NextRequest, NextResponse } from "next/server";
import { getDoc, listAllDocs, updateDoc, where, COLLECTIONS } from "@/lib/firebase/firestore";
import { getSystemConfig, sendTelegramMessage } from "@/lib/notifications";
import { getErrorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const system = await getSystemConfig();
    const expected = system?.telegram_webhook_secret;
    const received = req.headers.get("x-telegram-bot-api-secret-token") || "";
    if (!expected || received !== expected) {
      return NextResponse.json({ ok: false }, { status: 401 });
    }
    const update = await req.json().catch(() => ({}));
    const message = update?.message;
    const chatId = message?.chat?.id ? String(message.chat.id) : "";
    const text = String(message?.text || "").trim();
    if (!chatId) return NextResponse.json({ ok: true });
    const username = message?.from?.username || message?.from?.first_name || "";

    const match = text.match(/^\/start(?:@\w+)?\s+([A-Za-z0-9_-]+)/);
    if (match) {
      const code = match[1].toUpperCase();
      const rows = await listAllDocs(COLLECTIONS.telegramLinks, [], null, 500).catch(() => []);
      const candidate = rows.find((r) => String(r.link_code || "").toUpperCase() === code && r.link_code);
      if (candidate) {
        const expires = candidate.code_expires_at ? new Date(candidate.code_expires_at).getTime() : 0;
        if (expires && expires > Date.now()) {
          const existing = await getDoc(COLLECTIONS.telegramLinks, candidate.user_id);
          await updateDoc(COLLECTIONS.telegramLinks, candidate.user_id, {
            user_id: candidate.user_id,
            chat_id: chatId,
            telegram_username: username,
            active: true,
            link_code: "",
            code_expires_at: null,
            created_at: existing?.created_at || new Date().toISOString(),
          });
          await sendTelegramMessage(chatId, "Fatto! Il tuo account è collegato al Pedale Bellariese. Da ora riceverai qui gli avvisi del club.").catch(() => undefined);
          return NextResponse.json({ ok: true });
        }
        await sendTelegramMessage(chatId, "Il codice è scaduto. Generane uno nuovo dalla tua area soci, sezione Preferenze.").catch(() => undefined);
        return NextResponse.json({ ok: true });
      }
      await sendTelegramMessage(chatId, "Codice non valido. Genera un nuovo collegamento dalla tua area soci, sezione Preferenze.").catch(() => undefined);
      return NextResponse.json({ ok: true });
    }

    await sendTelegramMessage(
      chatId,
      "Ciao! Sono il bot del Pedale Bellariese. Per collegare il tuo account, apri Area soci → Preferenze sul sito e invia qui il codice che trovi nella sezione Telegram.",
    ).catch(() => undefined);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[telegram webhook]", getErrorMessage(error));
    return NextResponse.json({ ok: true });
  }
}