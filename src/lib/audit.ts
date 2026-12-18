import "server-only";
import { createDoc, COLLECTIONS } from "@/lib/firebase/firestore";
import { getErrorMessage } from "./utils";

export async function logAudit(input: {
  actorUserId?: string;
  actorName?: string;
  action: string;
  entityType?: string;
  entityId?: string;
  summary?: string;
  metadata?: Record<string, any>;
}) {
  try {
    await createDoc(COLLECTIONS.auditLog, {
      actor_user_id: input.actorUserId || "",
      actor_name: input.actorName || "Sistema",
      action: input.action,
      entity_type: input.entityType || "",
      entity_id: input.entityId || "",
      summary: (input.summary || "").slice(0, 250),
      metadata: JSON.stringify(input.metadata || {}),
      created_at: new Date().toISOString(),
    });
  } catch (error) {
    console.warn("[audit] impossibile scrivere il registro:", getErrorMessage(error));
  }
}