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
      actorUserId: input.actorUserId || "",
      actorName: input.actorName || "Sistema",
      action: input.action,
      entityType: input.entityType || "",
      entityId: input.entityId || "",
      summary: (input.summary || "").slice(0, 250),
      metadata: JSON.stringify(input.metadata || {}),
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    console.warn("[audit] impossibile scrivere il registro:", getErrorMessage(error));
  }
}