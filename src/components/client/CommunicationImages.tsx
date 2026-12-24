"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { deleteCommunicationImageAction, uploadCommunicationImageAction } from "@/app/actions";
import {
  EMAIL_IMAGE_MAX_SIDE,
  EMAIL_IMAGE_TARGET_BYTES,
  EMAIL_IMAGE_UPLOAD_MAX_BYTES,
  cleanImageAlt,
  communicationImageMarkdown,
  scaledImageSize,
} from "@/lib/communication-images";

export type ComposerImage = {
  id: string;
  fileId: string;
  url: string;
  alt: string;
  name: string;
  width: number;
  height: number;
  sizeBytes: number;
  orphan: boolean;
};

function formatBytes(bytes: number): string {
  const value = Number(bytes || 0);
  if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  if (value >= 1024) return `${Math.round(value / 1024)} kB`;
  return `${value} B`;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  const image = new Image();
  return new Promise<HTMLImageElement>((resolve, reject) => {
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Immagine non leggibile dal browser."));
    };
    image.src = url;
  });
}

function jpegName(name: string): string {
  const base = String(name || "immagine").replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "-").slice(0, 80) || "immagine";
  return `${base}.jpg`;
}

function toJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality));
}

/**
 * Ridimensiona e comprime l'immagine prima del caricamento: lato massimo 1200 px
 * e peso intorno ai 300 kB, così l'email resta leggera e sotto la dimensione massima.
 */
async function prepareImage(file: File): Promise<{ blob: Blob; name: string; width: number; height: number }> {
  if (!file.type.startsWith("image/")) throw new Error("Il file scelto non è un'immagine.");
  if (file.size > EMAIL_IMAGE_UPLOAD_MAX_BYTES) throw new Error("Immagine troppo grande: scegline una sotto gli 8 MB.");
  const img = await loadImage(file);
  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;
  if (!naturalWidth || !naturalHeight) throw new Error("Immagine senza dimensioni valide.");
  const size = scaledImageSize(naturalWidth, naturalHeight, EMAIL_IMAGE_MAX_SIDE);
  const extension = (file.name.split(".").pop() || "").toLowerCase();
  const keepOriginal =
    ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type) &&
    ["jpg", "jpeg", "png", "webp", "gif"].includes(extension) &&
    size.width === naturalWidth &&
    size.height === naturalHeight &&
    file.size <= EMAIL_IMAGE_TARGET_BYTES;
  if (keepOriginal) return { blob: file, name: file.name, width: naturalWidth, height: naturalHeight };
  let width = size.width;
  let height = size.height;
  let last: { blob: Blob; width: number; height: number } | null = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Ridimensionamento non disponibile in questo browser.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    let quality = 0.85;
    for (let step = 0; step < 5; step++) {
      const blob = await toJpegBlob(canvas, quality);
      if (blob) {
        last = { blob, width: canvas.width, height: canvas.height };
        if (blob.size <= EMAIL_IMAGE_TARGET_BYTES) {
          return { blob, name: jpegName(file.name), width: canvas.width, height: canvas.height };
        }
      }
      quality = Math.max(0.4, quality - 0.12);
    }
    width = Math.max(1, Math.round(canvas.width * 0.75));
    height = Math.max(1, Math.round(canvas.height * 0.75));
  }
  if (!last) throw new Error("Impossibile preparare l'immagine.");
  return { blob: last.blob, name: jpegName(file.name), width: last.width, height: last.height };
}

/**
 * Immagini delle comunicazioni nel composer: caricamento con ridimensionamento nel
 * browser, inserimento del Markdown nel testo e cancellazione di quelle orfane.
 */
export function CommunicationImages({ images, baseUrl }: { images: ComposerImage[]; baseUrl: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function onUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fileInput = form.elements.namedItem("image") as HTMLInputElement | null;
    const altInput = form.elements.namedItem("alt") as HTMLInputElement | null;
    const file = fileInput?.files?.[0];
    const altRaw = String(altInput?.value || "").trim();
    setError("");
    setMessage("");
    if (!file) {
      setError("Scegli un'immagine da caricare.");
      return;
    }
    if (!altRaw) {
      setError("Scrivi un testo alternativo per l'immagine.");
      return;
    }
    setBusy(true);
    try {
      const prepared = await prepareImage(file);
      const fd = new FormData();
      fd.set("image", prepared.blob, prepared.name);
      fd.set("alt", cleanImageAlt(altRaw));
      fd.set("width", String(prepared.width));
      fd.set("height", String(prepared.height));
      const result = await uploadCommunicationImageAction(fd);
      if (!result?.ok) throw new Error(result?.error || "Caricamento non riuscito.");
      form.reset();
      setMessage("Immagine caricata e ottimizzata: ora inseriscila nel testo con «Inserisci nel testo».");
      router.refresh();
    } catch (e: any) {
      setError(e?.message || "Caricamento non riuscito.");
    } finally {
      setBusy(false);
    }
  }

  function insert(markdown: string) {
    const textarea = document.getElementById("msg-body") as HTMLTextAreaElement | null;
    setError("");
    if (!textarea) {
      setError("Apri il composer per inserire l'immagine nel testo.");
      return;
    }
    const start = typeof textarea.selectionStart === "number" ? textarea.selectionStart : textarea.value.length;
    const end = typeof textarea.selectionEnd === "number" ? textarea.selectionEnd : textarea.value.length;
    const before = textarea.value.slice(0, start);
    const after = textarea.value.slice(end);
    const prefix = before && !before.endsWith("\n") ? "\n\n" : "";
    const suffix = after && !after.startsWith("\n") ? "\n\n" : "";
    textarea.value = `${before}${prefix}${markdown}${suffix}${after}`;
    const cursor = (before + prefix + markdown).length;
    textarea.focus();
    textarea.setSelectionRange(cursor, cursor);
    setMessage("Immagine inserita nel testo: controlla l'anteprima dell'email.");
  }

  return (
    <div className="space-y-5">
      <div>
        <div className="eyebrow mb-1">Immagini</div>
        <h2 className="panel-title">Immagini della comunicazione</h2>
        <p className="mt-2 text-sm leading-relaxed text-nero/65">
          Carica una o più immagini (PNG, JPEG, WebP, GIF) con un testo alternativo: vengono ridimensionate nel browser
          (lato massimo {EMAIL_IMAGE_MAX_SIDE} px, circa {Math.round(EMAIL_IMAGE_TARGET_BYTES / 1024)} kB) e salvate
          nell&apos;archivio media con gli stessi controlli dei contenuti del sito. Poi inseriscile nel testo con{" "}
          <code>![testo](url)</code>.
        </p>
      </div>

      <form onSubmit={onUpload} className="grid gap-3 rounded-xl border border-nero/10 bg-paper/60 p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div>
          <label htmlFor="img-file" className="label">Immagine</label>
          <input id="img-file" name="image" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/heic,image/heif" required className="input py-2" />
        </div>
        <div>
          <label htmlFor="img-alt" className="label">Testo alternativo *</label>
          <input id="img-alt" name="alt" required className="input" placeholder="Es. Maglia del club in salita" />
        </div>
        <button type="submit" disabled={busy} className="btn-primary btn-sm">{busy ? "Carico…" : "Carica immagine"}</button>
      </form>
      {error ? <p className="form-error">{error}</p> : null}
      {message ? <p className="text-sm font-semibold text-cyano-dark">{message}</p> : null}

      {images.length ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {images.map((img) => {
            const markdown = communicationImageMarkdown(img.alt, baseUrl, img.fileId);
            return (
              <article key={img.id} className="rounded-xl border border-nero/10 bg-paper/60 p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.url} alt={img.alt} className="h-28 w-full rounded-lg object-cover" loading="lazy" />
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{img.alt}</span>
                  <span className={`badge ${img.orphan ? "tone-warn" : "tone-ok"}`}>{img.orphan ? "Orfana" : "In uso"}</span>
                </div>
                <div className="mt-1 text-[11px] text-nero/65">
                  {img.width && img.height ? `${img.width}×${img.height} px · ` : ""}
                  {formatBytes(img.sizeBytes)}
                </div>
                <code className="mt-2 block break-all rounded-lg bg-bianco/80 px-2 py-1.5 text-[11px] text-nero/75">{markdown}</code>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => insert(markdown)} className="btn-dark btn-sm">Inserisci nel testo</button>
                  {img.orphan ? (
                    <form
                      action={deleteCommunicationImageAction}
                      onSubmit={(e) => {
                        if (!window.confirm("Eliminare questa immagine orfana?")) e.preventDefault();
                      }}
                    >
                      <input type="hidden" name="image_id" value={img.id} />
                      <button type="submit" className="btn-ghost btn-sm text-cyano-dark">Elimina orfana</button>
                    </form>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <p className="text-sm text-nero/65">Nessuna immagine caricata per le comunicazioni.</p>
      )}
    </div>
  );
}
