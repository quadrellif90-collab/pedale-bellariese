import { NextRequest, NextResponse } from "next/server";
import { getDoc, listAllDocs, listDocs, orderBy, updateDoc, where, COLLECTIONS } from "@/lib/data/db";
import { getSystemConfig, sendTelegramMessage } from "@/lib/notifications";
import { getErrorMessage, safeEqual, todayInRome } from "@/lib/utils";
import {
  formatDeadlines,
  formatOwnOrders,
  formatUpcomingEvents,
  isSlashCommand,
  parseTelegramCommand,
  telegramHelpText,
  type TelegramCommand,
} from "@/lib/telegram-commands";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Socio collegato a questa chat Telegram (solo collegamento attivo). */
async function linkedMember(chatId: string): Promise<any | null> {
  const links = await listDocs(COLLECTIONS.telegramLinks, [where("chatId", "==", chatId)], null, 5).catch(() => []);
  const link = links.find((row: any) => row.active && row.userId);
  if (!link) return null;
  const members = await listDocs(COLLECTIONS.members, [where("userId", "==", link.userId)], null, 1).catch(() => []);
  return members[0] || null;
}

/**
 * Comandi in sola lettura. /uscite usa solo eventi pubblici; /scadenze e
 * /ordini rispondono solo al socio collegato e solo con i suoi dati.
 */
async function answerCommand(command: TelegramCommand, chatId: string): Promise<string> {
  const today = todayInRome();
  if (command === "uscite") {
    const events = await listDocs(
      COLLECTIONS.events,
      [where("status", "==", "published")],
      orderBy("startAt", "asc"),
      50,
    ).catch(() => []);
    return formatUpcomingEvents(events, today);
  }
  const member = await linkedMember(chatId);
  if (command === "aiuto") return telegramHelpText(Boolean(member));
  if (!member) {
    return "Per questo comando serve il collegamento: apri Area soci → Preferenze → Telegram sul sito e invia qui il codice di collegamento.";
  }
  if (command === "scadenze") {
    const [certificates, memberships] = await Promise.all([
      listDocs(COLLECTIONS.medicalCertificates, [where("memberId", "==", member.id)], null, 20).catch(() => []),
      listDocs(COLLECTIONS.memberships, [where("memberId", "==", member.id)], null, 20).catch(() => []),
    ]);
    return formatDeadlines({ certificates, memberships, today });
  }
  const orders = await listDocs(COLLECTIONS.clothingOrders, [where("memberId", "==", member.id)], null, 50).catch(() => []);
  return formatOwnOrders(orders);
}

export async function POST(req: NextRequest) {
  try {
    const system = await getSystemConfig();
    const expected = system?.telegram_webhook_secret;
    const received = req.headers.get("x-telegram-bot-api-secret-token") || "";
    if (!expected || !safeEqual(received, expected)) {
      return NextResponse.json({ ok: false }, { status: 401 });
    }
    const update = await req.json().catch(() => ({}));
    const message = update?.message;
    const chatId = message?.chat?.id ? String(message.chat.id) : "";
    const text = String(message?.text || "").trim();
    if (!chatId || message?.chat?.type !== "private") return NextResponse.json({ ok: true });
    const username = message?.from?.username || message?.from?.first_name || "";

    const match = text.match(/^\/start(?:@\w+)?\s+([A-Za-z0-9_-]+)/);
    if (match) {
      const code = match[1].toUpperCase();
      const rows = await listAllDocs(COLLECTIONS.telegramLinks, [], null, 500).catch(() => []);
      const candidate = rows.find((r) => String(r.linkCode || "").toUpperCase() === code && r.linkCode);
      if (candidate) {
        const expires = candidate.codeExpiresAt ? new Date(candidate.codeExpiresAt).getTime() : 0;
        if (expires && expires > Date.now()) {
          const existing = await getDoc(COLLECTIONS.telegramLinks, candidate.userId);
          await updateDoc(COLLECTIONS.telegramLinks, candidate.userId, {
            userId: candidate.userId,
            chatId,
            telegramUsername: username,
            active: true,
            linkCode: "",
            codeExpiresAt: null,
            createdAt: existing?.createdAt || new Date().toISOString(),
          });
          await sendTelegramMessage(
            chatId,
            "Fatto! Il tuo account è collegato al Pedale Bellariese. Da ora riceverai qui gli avvisi del club.\n\n" +
              telegramHelpText(true),
          ).catch(() => undefined);
          return NextResponse.json({ ok: true });
        }
        await sendTelegramMessage(chatId, "Il codice è scaduto. Generane uno nuovo dalla tua area soci, sezione Preferenze.").catch(() => undefined);
        return NextResponse.json({ ok: true });
      }
      await sendTelegramMessage(chatId, "Codice non valido. Genera un nuovo collegamento dalla tua area soci, sezione Preferenze.").catch(() => undefined);
      return NextResponse.json({ ok: true });
    }

    const command = parseTelegramCommand(text);
    if (command) {
      await sendTelegramMessage(chatId, await answerCommand(command, chatId)).catch(() => undefined);
      return NextResponse.json({ ok: true });
    }
    if (isSlashCommand(text)) {
      await sendTelegramMessage(chatId, `Comando non riconosciuto.\n\n${telegramHelpText(false)}`).catch(() => undefined);
      return NextResponse.json({ ok: true });
    }

    await sendTelegramMessage(
      chatId,
      "Ciao! Sono il bot del Pedale Bellariese. Per collegare il tuo account, apri Area soci → Preferenze sul sito e invia qui il codice che trovi nella sezione Telegram. Oppure scrivi /aiuto per i comandi disponibili.",
    ).catch(() => undefined);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[telegram webhook]", getErrorMessage(error));
    return NextResponse.json({ ok: true });
  }
}
