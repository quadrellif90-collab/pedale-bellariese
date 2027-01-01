import "server-only";
import { COLLECTIONS, createDoc, listDocs, where } from "@/lib/firebase/firestore";
import { publishNotice } from "./publish-notify";

/** Crea la bozza di avviso pubblicazione (email+Telegram+inapp) in attesa di
 * approvazione admin in Comunicazioni: nessun invio massa automatico. */
export async function queuePublishNoticeDraft(input: {
  kind: "evento" | "news"; sourceId: string; title: string; body: string; link: string; createdBy: string;
}): Promise<string> {
  const existing = await listDocs(COLLECTIONS.messages,
    [where("sourceId", "==", input.sourceId), where("status", "==", "bozza_da_approvare")], null, 1).catch(() => []);
  if (existing[0]) return existing[0].id;
  const notice = publishNotice(input.kind, input.title, input.body, input.link);
  return createDoc(COLLECTIONS.messages, {
    title: notice.title, subject: notice.title, bodyMd: notice.bodyMd,
    category: notice.category, channels: [...notice.channels],
    audience: JSON.stringify({ kind: "members", status: "attivo", filter: "all" }),
    status: "bozza_da_approvare", scheduledAt: null, createdBy: input.createdBy,
    telegramChannel: notice.telegramChannel, requiresApproval: true,
    sourceKind: input.kind, sourceId: input.sourceId, link: input.link,
    stats: JSON.stringify({}),
  });
}
