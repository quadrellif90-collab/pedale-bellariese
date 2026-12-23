import "server-only";
import { cookies } from "next/headers";
import { COLLECTIONS, createDoc, deleteDoc, listDocs, where } from "@/lib/firebase/firestore";
import {
  deleteStoredFile,
  downloadMedia,
  uploadMedia,
  uploadPrivateDocument,
  verifyStorageBucket,
} from "./object-storage";
import { getStorageConfiguration } from "./storage-config";
import { getBaseUrl, getErrorMessage } from "./utils";

/** Un passo della prova dell'archivio eseguita sul runtime. */
export type StorageTestStep = { id: string; title: string; ok: boolean; detail: string };

export type StorageTestReport = { ok: boolean; steps: StorageTestStep[]; at: string };

/** GIF 1×1 trasparente: basta per verificare il percorso media. */
const TEST_GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
/** PDF minimo: basta per verificare il percorso documenti privati. */
const TEST_PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
  "utf8",
);

/**
 * Prova sul runtime dell'archivio file: upload di un'immagine e di un documento
 * privato di prova, rilettura dal bucket e da `/api/media`, download del
 * documento con la sessione, rifiuto senza sessione (401), voce nel registro
 * attività e pulizia. I dati del club non vengono toccati: i file di prova
 * vengono eliminati alla fine.
 */
export async function runStorageRuntimeTest(input: { memberId?: string; actorUserId?: string } = {}): Promise<StorageTestReport> {
  const steps: StorageTestStep[] = [];
  const add = (id: string, title: string, ok: boolean, detail: string) => {
    steps.push({ id, title, ok, detail });
  };
  const report = (): StorageTestReport => ({ ok: steps.length > 0 && steps.every((step) => step.ok), steps, at: new Date().toISOString() });

  const configuration = getStorageConfiguration();
  if (!configuration.config) {
    add("config", "Configurazione S3", false, `Mancano o non sono valide: ${configuration.missing.join(", ")}.`);
    return report();
  }
  add("config", "Configurazione S3", true, `Bucket ${configuration.config.bucket}.`);

  try {
    await verifyStorageBucket();
    add("head", "Accesso al bucket (HeadBucket)", true, "Credenziali ed endpoint raggiungono il bucket.");
  } catch (error) {
    add("head", "Accesso al bucket (HeadBucket)", false, getErrorMessage(error));
    return report();
  }

  let mediaId = "";
  let documentId = "";
  let rowId = "";
  try {
    /* 1. Immagine di prova: upload, rilettura dal bucket e proxy pubblico. */
    try {
      const uploaded = await uploadMedia(TEST_GIF, "prova-runtime.gif", "image/gif");
      mediaId = uploaded.fileId;
      add("media-upload", "Upload immagine di prova", true, `Chiave ${uploaded.name}.`);
    } catch (error) {
      add("media-upload", "Upload immagine di prova", false, getErrorMessage(error));
    }
    if (mediaId) {
      try {
        const downloaded = await downloadMedia(mediaId);
        const same = Buffer.from(downloaded.buffer).equals(TEST_GIF);
        add(
          "media-download",
          "Download immagine dal bucket",
          same,
          same ? "Byte identici all'originale." : "Il contenuto scaricato è diverso da quello caricato.",
        );
      } catch (error) {
        add("media-download", "Download immagine dal bucket", false, getErrorMessage(error));
      }
      try {
        const base = await getBaseUrl();
        const res = await fetch(`${base}/api/media?fileId=${encodeURIComponent(mediaId)}`, { cache: "no-store" });
        const bytes = Buffer.from(await res.arrayBuffer());
        const same = res.status === 200 && bytes.equals(TEST_GIF);
        add(
          "media-proxy",
          "Proxy pubblico /api/media",
          same,
          same ? "Risponde 200 con l'immagine caricata, senza sessione." : `Risposta ${res.status}, byte ${bytes.length} su ${TEST_GIF.length}.`,
        );
      } catch (error) {
        add("media-proxy", "Proxy pubblico /api/media", false, getErrorMessage(error));
      }
    }

    /* 2. Documento privato: upload, download con sessione, rifiuto, audit. */
    try {
      const uploaded = await uploadPrivateDocument(TEST_PDF, "prova-runtime.pdf", "application/pdf");
      documentId = uploaded.fileId;
      add("document-upload", "Upload documento privato", true, `Chiave ${uploaded.name}.`);
      rowId = await createDoc(COLLECTIONS.memberDocuments, {
        memberId: input.memberId || "",
        docType: "documento",
        title: "Prova runtime archivio",
        fileId: uploaded.fileId,
        fileName: uploaded.name,
        mimeType: "application/pdf",
        expiresOn: "",
        notes: "Documento temporaneo della prova runtime: viene eliminato subito.",
        uploadedBy: input.actorUserId || "prova-runtime",
      });
    } catch (error) {
      add("document-upload", "Upload documento privato", false, getErrorMessage(error));
    }

    if (rowId) {
      const base = await getBaseUrl();
      const url = `${base}/api/documenti?tipo=documento&id=${encodeURIComponent(rowId)}`;
      const jar = (await cookies()).getAll();
      const cookie = jar.map((item) => `${item.name}=${item.value}`).join("; ");
      try {
        const res = await fetch(url, { headers: { cookie }, cache: "no-store" });
        const bytes = Buffer.from(await res.arrayBuffer());
        const same = res.status === 200 && bytes.equals(TEST_PDF);
        add(
          "document-download",
          "Download documento privato (con sessione)",
          same,
          same ? "Risponde 200 con il documento caricato." : `Risposta ${res.status}, byte ${bytes.length} su ${TEST_PDF.length}.`,
        );
      } catch (error) {
        add("document-download", "Download documento privato (con sessione)", false, getErrorMessage(error));
      }
      try {
        const res = await fetch(url, { cache: "no-store" });
        add(
          "document-unauthorized",
          "Download senza sessione rifiutato",
          res.status === 401,
          res.status === 401 ? "Risponde 401 senza cookie di sessione." : `Risposta ${res.status} senza sessione: atteso 401.`,
        );
      } catch (error) {
        add("document-unauthorized", "Download senza sessione rifiutato", false, getErrorMessage(error));
      }
      try {
        const rows = await listDocs(
          COLLECTIONS.auditLog,
          [where("entityId", "==", rowId), where("action", "==", "documento.download")],
          null,
          5,
        );
        add(
          "document-audit",
          "Voce di audit del download",
          rows.length > 0,
          rows.length ? `Trovata nel registro attività (${rows.length}).` : "Nessuna voce documento.download nel registro attività.",
        );
      } catch (error) {
        add("document-audit", "Voce di audit del download", false, getErrorMessage(error));
      }
    }
  } finally {
    if (rowId) await deleteDoc(COLLECTIONS.memberDocuments, rowId).catch(() => undefined);
    if (documentId) await deleteStoredFile(documentId).catch(() => undefined);
    if (mediaId) await deleteStoredFile(mediaId).catch(() => undefined);
  }

  return report();
}
