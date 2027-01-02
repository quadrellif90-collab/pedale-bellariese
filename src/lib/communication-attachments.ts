/**
 * Allegati PDF delle comunicazioni: limiti, validazione, riferimenti salvati
 * sulla comunicazione, link di download da /api/media e blocco HTML/testo per
 * l'email. Funzioni pure senza accesso a database né allo storage.
 */

import { isStoredDocumentKey, isStoredMediaKey, mediaUrlForKey } from "./storage-keys";

/** Numero massimo di documenti PDF allegabili a una comunicazione. */
export const COMMUNICATION_ATTACHMENT_MAX_COUNT = 3;
/** Dimensione massima (byte) di ciascun documento PDF. */
export const COMMUNICATION_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const COMMUNICATION_ATTACHMENT_MIME = "application/pdf";
export const COMMUNICATION_ATTACHMENT_ACCEPT = ".pdf,application/pdf";

export type CommunicationAttachmentRef = {
  fileId: string;
  name: string;
  sizeBytes: number;
};

export type CommunicationAttachmentFileInput = {
  name?: any;
  type?: any;
  size?: any;
};

export type CommunicationAttachmentValidation = {
  ok: boolean;
  error: string;
  mime: string;
  name: string;
  sizeBytes: number;
};

function extensionOf(name: any): string {
  const raw = String(name ?? "").trim().toLowerCase();
  const match = raw.match(/\.([a-z0-9]+)$/);
  return match ? match[1] : "";
}

/** Nome leggibile del documento: senza cartelle, caratteri di controllo né virgolette. */
export function cleanAttachmentName(value: any): string {
  const base = String(value ?? "").split(/[\\/]/).pop() || "";
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f"]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "documento.pdf";
  if (cleaned.length <= 140) return cleaned;
  const stem = cleaned.replace(/\.pdf$/i, "");
  return `${stem.slice(0, 136).trim()}.pdf`;
}

/** Valida estensione, tipo MIME e dimensione (10 MB) di un allegato PDF. */
export function validateCommunicationAttachmentFile(input: CommunicationAttachmentFileInput = {}): CommunicationAttachmentValidation {
  const rawName = String(input?.name ?? "").trim();
  const extension = extensionOf(rawName);
  if (extension !== "pdf") {
    return { ok: false, error: "Formato non supportato: carica un documento PDF.", mime: "", name: "", sizeBytes: 0 };
  }
  const providedMime = String(input?.type ?? "").split(";")[0].trim().toLowerCase();
  if (providedMime && providedMime !== "application/octet-stream" && providedMime !== COMMUNICATION_ATTACHMENT_MIME) {
    return { ok: false, error: "Formato non supportato: carica un documento PDF.", mime: "", name: "", sizeBytes: 0 };
  }
  const size = Number(input?.size);
  if (!Number.isFinite(size) || size <= 0) {
    return { ok: false, error: "Il file è vuoto.", mime: "", name: "", sizeBytes: 0 };
  }
  if (size > COMMUNICATION_ATTACHMENT_MAX_BYTES) {
    return { ok: false, error: "Il documento supera il limite di 10 MB.", mime: "", name: "", sizeBytes: 0 };
  }
  return {
    ok: true,
    error: "",
    mime: COMMUNICATION_ATTACHMENT_MIME,
    name: cleanAttachmentName(rawName),
    sizeBytes: Math.floor(size),
  };
}

/** URL assoluto (con baseUrl) o relativo del documento da /api/media. */
export function communicationAttachmentUrl(baseUrl: any, fileId: any): string {
  const id = String(fileId ?? "").trim();
  if (!isStoredMediaKey(id)) return "";
  const path = mediaUrlForKey(id);
  const base = String(baseUrl ?? "").trim().replace(/\/+$/, "");
  return base ? `${base}${path}` : path;
}

/** Etichetta leggibile della dimensione del documento. */
export function communicationAttachmentSizeLabel(bytes: any): string {
  const value = Math.max(0, Math.floor(Number(bytes) || 0));
  if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  if (value >= 1024) return `${Math.round(value / 1024)} kB`;
  return value > 0 ? `${value} B` : "";
}

/** Normalizza i riferimenti da salvare sulla comunicazione (massimo 3, solo media/). */
export function normalizeCommunicationAttachmentRefs(value: any): CommunicationAttachmentRef[] {
  const list = Array.isArray(value) ? value : [];
  const out: CommunicationAttachmentRef[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const fileId = String(item?.fileId ?? "").trim();
    if (!fileId || seen.has(fileId) || (!isStoredMediaKey(fileId) && !isStoredDocumentKey(fileId))) continue;
    seen.add(fileId);
    const fallbackName = fileId.split("/").pop() || "documento.pdf";
    out.push({
      fileId,
      name: cleanAttachmentName(item?.name || fallbackName),
      sizeBytes: Math.max(0, Math.floor(Number(item?.sizeBytes) || 0)),
    });
    if (out.length >= COMMUNICATION_ATTACHMENT_MAX_COUNT) break;
  }
  return out;
}

/** Elenco di id allegato senza vuoti né duplicati, nell'ordine di arrivo. */
export function normalizeCommunicationAttachmentIds(value: any): string[] {
  const list = Array.isArray(value) ? value : value == null ? [] : [value];
  const out: string[] = [];
  for (const raw of list) {
    const id = String(raw ?? "").trim();
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

function attachmentFileIdsFromMessages(messages: any[]): Set<string> {
  const used = new Set<string>();
  for (const message of messages || []) {
    const raw = message?.attachments;
    let list: any[] = [];
    if (Array.isArray(raw)) list = raw;
    else if (typeof raw === "string") {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) list = parsed;
      } catch {
        list = [];
      }
    }
    for (const ref of list) {
      const fileId = String(ref?.fileId ?? "").trim();
      if (fileId) used.add(fileId);
    }
  }
  return used;
}

/** Allegati orfani: non referenziati da nessuna comunicazione in `messages`. */
export function orphanCommunicationAttachments<T>(attachments: T[], messages: any[]): T[] {
  const used = attachmentFileIdsFromMessages(messages);
  return (attachments || []).filter((attachment: any) => {
    const fileId = String(attachment?.fileId ?? "").trim();
    return Boolean(fileId) && !used.has(fileId);
  });
}

function escapeAttachmentHtml(value: any): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Blocco HTML degli allegati per l'email (vuoto se non ci sono allegati). */
export function emailAttachmentsHtml(attachments: any, baseUrl: any = ""): string {
  const refs = normalizeCommunicationAttachmentRefs(attachments);
  if (!refs.length) return "";
  const items = refs
    .map((ref) => {
      const url = communicationAttachmentUrl(baseUrl, ref.fileId);
      if (!url) return `<li style="margin:0 0 6px">${escapeAttachmentHtml(ref.name)} <span style="color:#4c5a61;font-size:12px">(allegato a questa email)</span></li>`;
      const size = communicationAttachmentSizeLabel(ref.sizeBytes);
      return `<li style="margin:0 0 6px"><a href="${escapeAttachmentHtml(url)}" style="color:#0a7a88;font-weight:bold" target="_blank" rel="noopener noreferrer">${escapeAttachmentHtml(ref.name)}</a>${
        size ? ` <span style="color:#4c5a61;font-size:12px">(${escapeAttachmentHtml(size)})</span>` : ""
      }</li>`;
    })
    .join("");
  return `<div style="margin:24px 0 0;padding:14px 16px;border:1px solid #d9dee0;background:#f7fafb;border-radius:8px"><div style="font-family:Impact,'Arial Narrow',sans-serif;font-size:15px;letter-spacing:.5px;text-transform:uppercase;color:#001319;margin-bottom:8px">Documenti allegati</div><ul style="margin:0;padding-left:18px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#26323c">${items}</ul></div>`;
}

/** Blocco testo semplice degli allegati per l'email (vuoto se non ci sono allegati). */
export function emailAttachmentsText(attachments: any, baseUrl: any = ""): string {
  const refs = normalizeCommunicationAttachmentRefs(attachments);
  if (!refs.length) return "";
  const lines = refs.map((ref) => { const url=communicationAttachmentUrl(baseUrl, ref.fileId); return url ? `- ${ref.name}: ${url}` : `- ${ref.name}: allegato a questa email`; });
  return `Documenti allegati:\n${lines.join("\n")}`;
}
