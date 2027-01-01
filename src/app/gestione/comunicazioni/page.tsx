import Link from "next/link";
import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/firebase";
import { audienceLabel, isEmailConfigured, isTelegramConfigured, getTelegramConfig } from "@/lib/notifications";
import { approvePublishNoticeAction, deleteCommunicationTemplateAction, saveCommunicationTemplateAction, sendCampaignAction } from "@/app/actions";
import { formatDateTime, getBaseUrl, getErrorMessage, euro, parseJson, renderMarkdown, truncate } from "@/lib/utils";
import { describeCronSchedule, getCronSchedule } from "@/lib/deploy-config";
import { orphanCommunicationImages } from "@/lib/communication-images";
import { orphanCommunicationAttachments } from "@/lib/communication-attachments";
import { engagementPercent } from "@/lib/communication-metrics";
import { segmentToAudience } from "@/lib/audience-segments";
import { exportUrl } from "@/lib/exports";
import { mediaUrl } from "@/lib/storage";
import { CommunicationImages, type ComposerImage } from "@/components/client/CommunicationImages";
import { CommunicationAttachments, type ComposerAttachment } from "@/components/client/CommunicationAttachments";
import { CommunicationPreview } from "@/components/client/CommunicationPreview";
import { AudienceSegments, type AudienceSegmentItem } from "@/components/client/AudienceSegments";
import { CancelScheduledMessageButton } from "@/components/client/CancelScheduledMessageButton";
import { canCancelScheduledMessage } from "@/lib/campaign-status";
import {
  CAMPAIGN_STATUSES,
  filterCampaigns,
  hasCampaignFilters,
  normalizeCampaignFilters,
} from "@/lib/campaign-filters";
import { loadStaffDigestPreview } from "@/lib/staff-digest-server";
import { loadExpenseDigestPreview } from "@/lib/expense-digest-server";
import {
  STAFF_DIGEST_SECTION_KEYS,
  STAFF_DIGEST_SECTION_LABELS,
  STAFF_DIGEST_WEEKDAYS,
} from "@/lib/staff-digest";

export const dynamic = "force-dynamic";

export const metadata = { title: "Comunicazioni" };

export default async function AdminCommunicationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await requireStaffPage("communications.send");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const filters = normalizeCampaignFilters({
    testo: typeof sp.testo === "string" ? sp.testo : "",
    stato: typeof sp.stato === "string" ? sp.stato : "",
    dal: typeof sp.dal === "string" ? sp.dal : "",
    al: typeof sp.al === "string" ? sp.al : "",
  });
  let messages: any[] = [], failed: any[] = [], templates: any[] = [], events: any[] = [], images: any[] = [], attachments: any[] = [], segments: any[] = [];
  let loadError = "";
  try {
    [messages, failed, templates, events, images, attachments, segments] = await Promise.all([
      listAllDocs(COLLECTIONS.messages, [], null, 1000),
      listAllDocs(COLLECTIONS.messageDeliveries, [], null, 5000).then((rows) => rows.filter((r) => r.status === "fallita" || (r.status === "in_coda" && Number(r.attempts || 0) > 0)).slice(0, 40)),
      listAllDocs(COLLECTIONS.communicationTemplates, [], null, 100),
      listAllDocs(COLLECTIONS.events, [], null, 500).catch(() => []),
      listAllDocs(COLLECTIONS.communicationImages, [], null, 500).catch(() => []),
      listAllDocs(COLLECTIONS.communicationAttachments, [], null, 500).catch(() => []),
      listAllDocs(COLLECTIONS.audienceSegments, [], null, 200).catch(() => []),
    ]);
  } catch (error) {
    loadError = error instanceof Error ? error.message : "Errore nel caricamento";
  }
  messages.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  const filteredMessages = filterCampaigns(messages, filters);
  const hasFilters = hasCampaignFilters(filters);
  const printParams = new URLSearchParams();
  if (filters.status) printParams.set("stato", filters.status);
  if (filters.q) printParams.set("testo", filters.q);
  if (filters.from) printParams.set("dal", filters.from);
  if (filters.to) printParams.set("al", filters.to);
  const printHref = `/gestione/comunicazioni/stampa${printParams.toString() ? `?${printParams.toString()}` : ""}`;
  events.sort((a, b) => String(b.startAt || b.createdAt || "").localeCompare(String(a.startAt || a.createdAt || "")));
  templates.sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "it"));
  images.sort((a, b) => String(b.uploadedAt || "").localeCompare(String(a.uploadedAt || "")));
  attachments.sort((a, b) => String(b.uploadedAt || "").localeCompare(String(a.uploadedAt || "")));
  segments.sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "it"));
  const segmentItems: AudienceSegmentItem[] = segments
    .map((s) => ({
      id: String(s.id || ""),
      name: String(s.name || ""),
      summary: audienceLabel(segmentToAudience(s)),
      audienceKind: String(s.audienceKind || "members"),
      audienceStatus: String(s.audienceStatus || "attivo"),
      audienceFilter: String(s.audienceFilter || "all"),
      audienceTag: String(s.audienceTag || ""),
      audienceEvent: String(s.audienceEvent || ""),
      audienceEventTitle: String(s.audienceEventTitle || ""),
      includeSubscribers: Boolean(s.includeSubscribers),
    }))
    .filter((s) => s.id && s.name);
  const sharedContents = [...messages.map((m) => String(m.bodyMd || "")), ...templates.map((t) => String(t.bodyMd || ""))];
  const orphanIds = new Set(orphanCommunicationImages(images, sharedContents).map((img) => img.id));
  const composerImages: ComposerImage[] = images
    .map((img) => ({
      id: String(img.id || ""),
      fileId: String(img.fileId || ""),
      url: mediaUrl(String(img.fileId || "")),
      alt: String(img.alt || "Immagine"),
      name: String(img.name || ""),
      width: Number(img.width || 0),
      height: Number(img.height || 0),
      sizeBytes: Number(img.sizeBytes || 0),
      orphan: orphanIds.has(img.id),
    }))
    .filter((img) => img.id && img.url);
  const orphanAttachmentIds = new Set(orphanCommunicationAttachments(attachments, messages).map((item) => item.id));
  const composerAttachments: ComposerAttachment[] = attachments
    .map((item) => ({
      id: String(item.id || ""),
      fileId: String(item.fileId || ""),
      url: mediaUrl(String(item.fileId || "")),
      name: String(item.name || "Documento"),
      sizeBytes: Number(item.sizeBytes || 0),
      orphan: orphanAttachmentIds.has(item.id),
    }))
    .filter((item) => item.id && item.url);
  const baseUrl = await getBaseUrl();
  const templateId = typeof sp.template === "string" ? sp.template : "";
  const selectedTemplate = templates.find((t) => t.id === templateId) || null;
  const messagesById: Record<string, any> = {};
  for (const m of messages) messagesById[m.id] = m;
  const telegram = await getTelegramConfig().catch(() => ({ channel_id: "", channel_name: "" }));
  const emailReady = isEmailConfigured();
  const tgReady = isTelegramConfigured();
  let digestPreview: Awaited<ReturnType<typeof loadStaffDigestPreview>> | null = null;
  let digestError = "";
  try {
    digestPreview = await loadStaffDigestPreview();
  } catch (error) {
    digestError = getErrorMessage(error);
  }
  let expenseDigestPreview: Awaited<ReturnType<typeof loadExpenseDigestPreview>> | null = null;
  let expenseDigestError = "";
  try {
    expenseDigestPreview = await loadExpenseDigestPreview();
  } catch (error) {
    expenseDigestError = getErrorMessage(error);
  }
  const digestCounts = digestPreview?.data.counts || null;
  const digestRecipients =
    digestPreview && digestCounts
      ? digestPreview.recipients
          .map((recipient) => ({
            ...recipient,
            sections: recipient.sections.filter((section) => digestCounts[section] > 0),
          }))
          .filter((recipient) => recipient.sections.length > 0)
      : [];
  const digestDayLabel = digestPreview
    ? STAFF_DIGEST_WEEKDAYS.find((weekday) => weekday.value === digestPreview.settings.day)?.label || ""
    : "";
  const digest = digestPreview;
  const expenseDigest = expenseDigestPreview;

  return (
    <div>
      <PageHeader
        kicker="Comunicazioni"
        title="Scrivi al club."
        intro="Email, notifiche interne, Telegram e push web da un unico compositore. Scegli il pubblico, invia un test e controlla le consegne."
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {ok === "test-inviato" ? <Notice tone="ok" className="mb-6">Email di prova inviata al tuo indirizzo.</Notice> : null}
      {ok === "inviata" ? <Notice tone="ok" className="mb-6">Comunicazione messa in coda e inviata ai destinatari selezionati. Controlla il riepilogo qui sotto.</Notice> : null}
      {ok === "programmata" ? <Notice tone="ok" className="mb-6">Comunicazione programmata: verrà inviata alla data indicata dal cron del club.</Notice> : null}
      {ok === "annullata" ? <Notice tone="ok" className="mb-6">Comunicazione annullata: non verrà inviata.</Notice> : null}
      {ok === "template" ? <Notice tone="ok" className="mb-6">Template salvato.</Notice> : null}
      {ok === "template-eliminato" ? <Notice tone="ok" className="mb-6">Template eliminato.</Notice> : null}
      {ok === "immagine-eliminata" ? <Notice tone="ok" className="mb-6">Immagine orfana eliminata.</Notice> : null}
      {selectedTemplate ? <Notice tone="info" className="mb-6">Composer precompilato dal template «{selectedTemplate.name}». Puoi modificarlo prima di inviare.</Notice> : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card-flat flex items-center justify-between gap-3">
          <div><div className="eyebrow">Email (SendGrid/Brevo)</div><div className="mt-1 font-semibold">{emailReady ? "API key presente" : "Non configurato"}</div></div>
          <Badge tone={emailReady ? "ok" : "warn"}>{emailReady ? "Pronto" : "Manca chiave"}</Badge>
        </div>
        <div className="card-flat flex items-center justify-between gap-3">
          <div><div className="eyebrow">Bot Telegram</div><div className="mt-1 font-semibold">{tgReady ? "Token presente" : "Non configurato"}</div></div>
          <Badge tone={tgReady ? "ok" : "warn"}>{tgReady ? "Pronto" : "Manca token"}</Badge>
        </div>
        <div className="card-flat flex items-center justify-between gap-3">
          <div><div className="eyebrow">Canale Telegram</div><div className="mt-1 font-semibold">{telegram.channel_id ? telegram.channel_name || telegram.channel_id : "Non impostato"}</div></div>
          <Badge tone={telegram.channel_id ? "ok" : "neutral"}>{telegram.channel_id ? "Configurato" : "Opzionale"}</Badge>
        </div>
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <div className="space-y-6">
        <form id="composer" action={sendCampaignAction} className="card space-y-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="panel-title">Nuova comunicazione</h2>
            <Icon name="send" className="text-cyano-dark" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="msg-title">Titolo *</label>
              <input id="msg-title" name="title" required defaultValue={selectedTemplate?.name || ""} className="input" placeholder="Es. Certificati: scadenze di primavera" />
              <p className="hint">Visibile nel centro notifiche e come titolo delle notifiche push.</p>
            </div>
            <div>
              <label className="label" htmlFor="msg-subject">Oggetto email</label>
              <input id="msg-subject" name="subject" defaultValue={selectedTemplate?.subject || ""} className="input" placeholder="Se vuoto usa il titolo" />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="msg-body">Testo (Markdown semplice) *</label>
            <textarea id="msg-body" name="body_md" required rows={9} defaultValue={selectedTemplate?.bodyMd || ""} className="textarea" placeholder={"Ciao a tutti,\n\nsabato prossimo **si pedala insieme**...\n\n- Ritrovo ore 8:00\n- [Link utile](https://...)"} />
            <p className="hint">Supporta paragrafi, **grassetto**, elenchi con - , link [testo](url) e immagini ![testo alternativo](url). Niente HTML.</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="msg-category">Tipo di comunicazione</label>
              <select id="msg-category" name="category" className="select" defaultValue={selectedTemplate?.category || "informativa"}>
                <option value="informativa">Informativa (newsletter interna / aggiornamenti)</option>
                <option value="servizio">Di servizio (scadenze, conferme)</option>
                <option value="marketing">Marketing (solo email, consenso marketing)</option>
              </select>
              <p className="hint">Il marketing parte solo verso chi ha dato consenso e solo via email.</p>
            </div>
            <div>
              <label className="label" htmlFor="msg-kind">Destinatari</label>
              <select id="msg-kind" name="audience_kind" className="select" defaultValue="members">
                <option value="members">Soci</option>
                <option value="members_mailing">Soci + mailing list (per il marketing)</option>
                <option value="mailing">Solo mailing list (marketing)</option>
                <option value="staff">Solo staff (email)</option>
              </select>
            </div>
          </div>

          <details id="audience-filters" className="rounded-xl border border-nero/10 bg-paper/60 p-4">
            <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.1em] text-nero/60">Filtri per i soci (solo se destinatari = Soci)</summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="aud-status">Stato soci</label>
                <select id="aud-status" name="audience_status" className="select">
                  <option value="attivo">Solo soci attivi</option>
                  <option value="tutti">Tutti i soci non cessati</option>
                </select>
              </div>
              <div>
                <label className="label" htmlFor="aud-filter">Filtro</label>
                <select id="aud-filter" name="audience_filter" className="select">
                  <option value="all">Nessun filtro</option>
                  <option value="cert_expiring">Certificato in scadenza o scaduto</option>
                  <option value="cert_missing">Senza certificato valido</option>
                  <option value="membership_unpaid">Quota non pagata (anno corrente)</option>
                  <option value="tag">Soci con un tag</option>
                  <option value="event">Iscritti a un evento (non annullati)</option>
                </select>
              </div>
              <div>
                <label className="label" htmlFor="aud-tag">Tag (se filtro = Tag)</label>
                <input id="aud-tag" name="audience_tag" className="input" placeholder="Es. under23, agonista" />
              </div>
              <div>
                <label className="label" htmlFor="aud-event">Evento (se filtro = Iscritti a un evento)</label>
                <select id="aud-event" name="audience_event" className="select">
                  <option value="">—</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>{ev.title} ({ev.status || "draft"})</option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-2">
                <input id="aud-include-subscribers" type="checkbox" name="include_subscribers" className="checkbox" /> Includi anche gli iscritti alla mailing list confermati
              </label>
            </div>
          </details>

          <AudienceSegments segments={segmentItems} />

          <div>
            <div className="label">Canali</div>
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                ["email", "Email"],
                ["inapp", "Centro notifiche interno"],
                ["telegram", "Telegram personale (soci collegati)"],
                ["push", "Push web (dispositivi attivi)"],
                ["telegram_channel", "Canale Telegram del club"],
              ].map(([value, label]) => (
                <label key={value} className="flex items-center gap-2.5 rounded-xl border border-nero/10 bg-paper/60 px-3.5 py-2.5 text-sm font-semibold">
                  <input type="checkbox" name="channels" value={value} defaultChecked={selectedTemplate ? selectedTemplate.channel === value : value === "inapp" || value === "email"} className="checkbox" /> {label}
                </label>
              ))}
            </div>
          </div>

          <div className="border-t border-nero/10 pt-4">
            <CommunicationAttachments attachments={composerAttachments} />
          </div>

          <div className="grid gap-4 border-t border-nero/10 pt-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="msg-schedule">Programma invio (opzionale)</label>
              <input id="msg-schedule" name="scheduled_at" type="datetime-local" className="input" />
              <p className="hint">Usa il pulsante «Programma» per inviare alla data indicata.</p>
            </div>
            <div>
              <label className="label" htmlFor="msg-test">Email per il test (opzionale)</label>
              <input id="msg-test" name="test_email" type="email" className="input" placeholder="Default: la tua email" />
            </div>
          </div>

          <div className="flex flex-wrap gap-2 border-t border-nero/10 pt-4">
            <button type="submit" name="mode" value="send" className="btn-primary"><Icon name="send" /> Invia ora</button>
            <button type="submit" name="mode" value="schedule" className="btn-dark"><Icon name="clock" /> Programma</button>
            <button type="submit" name="mode" value="test" className="btn-outline"><Icon name="mail" /> Invia test a me</button>
          </div>

          <CommunicationPreview />
        </form>

        <section className="card" id="immagini">
          <CommunicationImages images={composerImages} baseUrl={baseUrl} />
        </section>
        </div>

        <div className="space-y-6">
          <section className="card">
            <h2 className="panel-title mb-3">Come funziona</h2>
            <ul className="space-y-2.5 text-sm leading-relaxed text-nero/65">
              <li className="flex gap-2.5"><Icon name="check" className="mt-0.5 text-cyano-dark" /> <span>Ogni invio crea una consegna per destinatario e canale, con stato e ultimo errore visibili.</span></li>
              <li className="flex gap-2.5"><Icon name="clock" className="mt-0.5 text-cyano-dark" /> <span>Il cron del club gira {describeCronSchedule(getCronSchedule())} (Cloud Scheduler): elabora code, promemoria e campagne programmate.</span></li>
              <li className="flex gap-2.5"><Icon name="shield" className="mt-0.5 text-cyano-dark" /> <span>Le email di servizio rispettano le preferenze; il marketing richiede consenso e include il link di disiscrizione.</span></li>
              <li className="flex gap-2.5"><Icon name="send" className="mt-0.5 text-nero" /> <span>Telegram e push richiedono che il socio abbia collegato il canale o attivato le notifiche sul dispositivo.</span></li>
            </ul>
          </section>
          {telegram.channel_id && !tgReady ? <Notice tone="warn">Canale Telegram impostato ma token del bot mancante in Integrazioni.</Notice> : null}
        </div>
      </div>

      <section className="card mt-8" id="digest-staff">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="kicker mb-1">Digest settimanale staff</div>
            <h2 className="panel-title">Anteprima del riepilogo settimanale</h2>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-nero/65">
              Certificati e tesseramenti in scadenza nei prossimi 30 giorni, quote in scadenza, iscrizioni eventi e ordini vestiario da gestire.
              Ogni destinatario riceve solo le sezioni consentite dai propri permessi; l&apos;invio viene registrato nel registro attività.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={digest?.settings.frequency === "weekly" ? "ok" : "neutral"}>
              {digest?.settings.frequency === "weekly" ? `Attivo · ${digestDayLabel}` : "Spento"}
            </Badge>
            <a href="/gestione/impostazioni#promemoria" className="btn-outline btn-sm">Impostazioni promemoria</a>
          </div>
        </div>
        {digestError ? <Notice tone="error" className="mb-4">{digestError}</Notice> : null}
        {digest ? (
          digest.data.total === 0 ? (
            <Notice tone="info">
              Nessuna voce da segnalare in questo momento: il digest viene inviato solo quando c&apos;è almeno una scadenza o un&apos;attività da gestire.
            </Notice>
          ) : (
            <div className="grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
              <div>
                <div className="mb-2 text-xs font-bold uppercase tracking-[0.1em] text-nero/60">Anteprima completa del messaggio</div>
                <div className="overflow-hidden rounded-2xl border border-nero/10 bg-[#f7f7f7] p-2 sm:p-4">
                  <div
                    className="mx-auto max-w-[620px] overflow-hidden rounded-xl bg-white p-5 text-sm [&_a]:font-semibold [&_a]:text-cyano-dark [&_a]:underline [&_h2]:mb-2 [&_h2]:mt-5 [&_h2]:font-display [&_h2]:text-xl [&_h2]:uppercase [&_h2]:tracking-tight [&_li]:ml-4 [&_li]:list-disc [&_p]:my-2"
                    dangerouslySetInnerHTML={{ __html: renderMarkdown(digest.bodyMd) }}
                  />
                </div>
                <p className="mt-2 text-xs leading-relaxed text-nero/60">Oggetto email: <strong>{digest.subject}</strong></p>
              </div>
              <div className="space-y-4">
                <div>
                  <div className="mb-2 text-xs font-bold uppercase tracking-[0.1em] text-nero/60">Voci rilevate</div>
                  <div className="flex flex-wrap gap-2">
                    {STAFF_DIGEST_SECTION_KEYS.map((section) => (
                      <Badge key={section} tone={digest.data.counts[section] > 0 ? "warn" : "neutral"}>
                        {STAFF_DIGEST_SECTION_LABELS[section]}: {digest.data.counts[section]}
                      </Badge>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-2 text-xs font-bold uppercase tracking-[0.1em] text-nero/60">Destinatari del prossimo invio ({digestRecipients.length})</div>
                  {digestRecipients.length ? (
                    <ul className="space-y-2 text-sm">
                      {digestRecipients.map((recipient) => (
                        <li key={`${recipient.userId}-${recipient.email}`} className="rounded-xl border border-nero/10 bg-paper/60 px-3 py-2">
                          <div className="font-semibold">{recipient.name}</div>
                          <div className="text-xs text-nero/65">
                            {recipient.sections.map((section) => STAFF_DIGEST_SECTION_LABELS[section]).join(", ")}
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <Notice tone="warn">Nessun utente con i permessi pertinenti alle voci presenti.</Notice>
                  )}
                </div>
              </div>
            </div>
          )
        ) : null}
      </section>

      <section className="card mt-8" id="riepilogo-spese">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="kicker mb-1">Riepilogo mensile spese</div>
            <h2 className="panel-title">Anteprima del riepilogo mensile</h2>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-nero/65">
              Il primo giorno del mese invia agli utenti con permesso impostazioni una email con totale spese, numero
              movimenti, totali per categoria, stato dei budget mensili e fornitori principali del mese precedente.
              L&apos;anteprima non invia nulla.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={expenseDigest?.settings.enabled ? "ok" : "neutral"}>
              {expenseDigest?.settings.enabled ? "Attivo" : "Spento"}
            </Badge>
            <a href="/gestione/impostazioni#promemoria" className="btn-outline btn-sm">Impostazioni promemoria</a>
          </div>
        </div>
        {expenseDigestError ? <Notice tone="error" className="mb-4">{expenseDigestError}</Notice> : null}
        {expenseDigest ? (
          <div className="grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
            <div>
              <div className="mb-2 text-xs font-bold uppercase tracking-[0.1em] text-nero/60">
                Anteprima completa del messaggio · {expenseDigest.data.monthLabel}
              </div>
              <div className="overflow-hidden rounded-2xl border border-nero/10 bg-[#f7f7f7] p-2 sm:p-4">
                <div
                  className="mx-auto max-w-[620px] overflow-hidden rounded-xl bg-white p-5 text-sm [&_a]:font-semibold [&_a]:text-cyano-dark [&_a]:underline [&_h2]:mb-2 [&_h2]:mt-5 [&_h2]:font-display [&_h2]:text-xl [&_h2]:uppercase [&_h2]:tracking-tight [&_li]:ml-4 [&_li]:list-disc [&_p]:my-2"
                  dangerouslySetInnerHTML={{ __html: renderMarkdown(expenseDigest.bodyMd) }}
                />
              </div>
              <p className="mt-2 text-xs leading-relaxed text-nero/60">Oggetto email: <strong>{expenseDigest.subject}</strong></p>
            </div>
            <div className="space-y-4">
              <div>
                <div className="mb-2 text-xs font-bold uppercase tracking-[0.1em] text-nero/60">Mese riepilogato</div>
                <div className="flex flex-wrap gap-2">
                  <Badge tone="neutral">Mese: {expenseDigest.data.monthLabel}</Badge>
                  <Badge tone="neutral">Totale: {euro(expenseDigest.data.totalCents)}</Badge>
                  <Badge tone="neutral">Movimenti: {expenseDigest.data.count}</Badge>
                </div>
              </div>
              <div>
                <div className="mb-2 text-xs font-bold uppercase tracking-[0.1em] text-nero/60">Totali per categoria</div>
                {expenseDigest.data.byCategory.length ? (
                  <ul className="space-y-2 text-sm">
                    {expenseDigest.data.byCategory.map((row) => (
                      <li key={row.category} className="flex items-center justify-between gap-3 rounded-xl border border-nero/10 bg-paper/60 px-3 py-2">
                        <span className="font-semibold">{row.label}</span>
                        <span className="text-right text-xs">
                          <span className="block font-semibold text-nero">{euro(row.totalCents)}</span>
                          <span className="text-nero/65">{row.count} mov.</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-nero/65">Nessuna spesa registrata nel mese.</p>
                )}
              </div>
              {expenseDigest.data.budgets.length ? (
                <div>
                  <div className="mb-2 text-xs font-bold uppercase tracking-[0.1em] text-nero/60">Budget mensile</div>
                  <ul className="space-y-2 text-sm">
                    {expenseDigest.data.budgets.map((row) => (
                      <li
                        key={row.category}
                        className={`rounded-xl border px-3 py-2 ${
                          row.overBudget ? "border-danger/40 bg-danger/5" : "border-nero/10 bg-paper/60"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold">{row.label}</span>
                          <Badge tone={row.overBudget ? "danger" : "ok"}>
                            {row.overBudget ? "Superato" : "Nel budget"}
                          </Badge>
                        </div>
                        <div className="mt-1 text-xs text-nero/70">
                          Budget <strong>{euro(row.budgetCents)}</strong> · Speso <strong>{euro(row.spentCents)}</strong>{" "}
                          · Residuo{" "}
                          <strong className={row.overBudget ? "text-danger" : "text-nero"}>
                            {euro(row.remainingCents ?? 0)}
                          </strong>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <div>
                <div className="mb-2 text-xs font-bold uppercase tracking-[0.1em] text-nero/60">Fornitori principali</div>
                {expenseDigest.data.suppliers.length ? (
                  <div className="space-y-2">
                    <ul className="space-y-2 text-sm">
                      {expenseDigest.data.suppliers.map((row) => (
                        <li key={row.supplier} className="flex items-center justify-between gap-3 rounded-xl border border-nero/10 bg-paper/60 px-3 py-2">
                          <span className="font-semibold">{row.supplier}</span>
                          <span className="text-right text-xs">
                            <span className="block font-semibold text-nero">{euro(row.totalCents)}</span>
                            <span className="text-nero/65">{row.count} mov.</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                    {expenseDigest.data.supplierCount > expenseDigest.data.suppliers.length ? (
                      <p className="text-xs text-nero/60">
                        …e altri {expenseDigest.data.supplierCount - expenseDigest.data.suppliers.length} fornitori
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <p className="text-sm text-nero/65">Nessun fornitore indicato nel mese.</p>
                )}
              </div>
              <div>
                <div className="mb-2 text-xs font-bold uppercase tracking-[0.1em] text-nero/60">
                  Destinatari del prossimo invio ({expenseDigest.recipients.length})
                </div>
                {expenseDigest.recipients.length ? (
                  <ul className="space-y-2 text-sm">
                    {expenseDigest.recipients.map((recipient) => (
                      <li key={`${recipient.userId}-${recipient.email}`} className="rounded-xl border border-nero/10 bg-paper/60 px-3 py-2">
                        <div className="font-semibold">{recipient.name}</div>
                        <div className="text-xs text-nero/65">{recipient.email}</div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Notice tone="warn">Nessun utente con permesso impostazioni.</Notice>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </section>

      <section className="card mt-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="kicker mb-1">Template riutilizzabili</div>
            <h2 className="panel-title">Template comunicazioni</h2>
          </div>
          <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/60">{templates.length} template</span>
        </div>
        {templates.length ? (
          <div className="space-y-3">
            {templates.map((t) => (
              <article key={t.id} className="rounded-xl border border-nero/10 bg-paper/60 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold">{t.name}</div>
                    <div className="text-xs text-nero/65">{t.channel} · {t.category}{t.subject ? ` · oggetto: ${t.subject}` : ""}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={t.active !== false ? "ok" : "neutral"}>{t.active !== false ? "Attivo" : "Disattivo"}</Badge>
                    <a href={`/gestione/comunicazioni?template=${encodeURIComponent(t.id)}#composer`} className="btn-outline btn-sm">Usa nel composer</a>
                  </div>
                </div>
                <details className="mt-3">
                  <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.08em] text-nero">Modifica template</summary>
                  <form action={saveCommunicationTemplateAction} className="mt-3 grid gap-3 sm:grid-cols-2">
                    <input type="hidden" name="template_id" value={t.id} />
                    <div>
                      <label htmlFor="f-name" className="label">Nome *</label>
                      <input id="f-name" name="name" defaultValue={t.name || ""} required className="input" />
                    </div>
                    <div>
                      <label htmlFor="f-channel" className="label">Canale</label>
                      <select id="f-channel" name="channel" defaultValue={t.channel || "email"} className="select">
                        {[["email", "Email"], ["inapp", "Centro notifiche"], ["telegram", "Telegram personale"], ["push", "Push web"], ["telegram_channel", "Canale Telegram"]].map(([value, label]) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="f-category" className="label">Categoria</label>
                      <select id="f-category" name="category" defaultValue={t.category || "informativa"} className="select">
                        <option value="informativa">Informativa</option>
                        <option value="servizio">Di servizio</option>
                        <option value="marketing">Marketing</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="f-subject" className="label">Oggetto email</label>
                      <input id="f-subject" name="subject" defaultValue={t.subject || ""} className="input" />
                    </div>
                    <div className="sm:col-span-2">
                      <label htmlFor="f-body-md" className="label">Testo (Markdown semplice) *</label>
                      <textarea id="f-body-md" name="body_md" defaultValue={t.bodyMd || ""} required rows={5} className="textarea" />
                    </div>
                    <div className="flex items-end">
                      <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="active" defaultChecked={t.active !== false} className="checkbox" /> Attivo</label>
                    </div>
                    <div className="flex flex-wrap items-end justify-end gap-2">
                      <SubmitButton variant="primary" className="btn-sm">Salva template</SubmitButton>
                    </div>
                  </form>
                  <form action={deleteCommunicationTemplateAction} className="mt-2">
                    <input type="hidden" name="template_id" value={t.id} />
                    <SubmitButton variant="ghost" className="btn-sm text-cyano-dark"><Icon name="trash" /> Elimina template</SubmitButton>
                  </form>
                </details>
              </article>
            ))}
          </div>
        ) : (
          <p className="text-sm text-nero/65">Nessun template salvato. Creane uno qui sotto per riusare testi ricorrenti.</p>
        )}
        <details className="mt-5 border-t border-nero/10 pt-4">
          <summary className="cursor-pointer text-sm font-bold uppercase tracking-[0.08em] text-nero">Nuovo template</summary>
          <form action={saveCommunicationTemplateAction} className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="f-name-2" className="label">Nome *</label>
              <input id="f-name-2" name="name" required className="input" placeholder="Es. Promemoria certificati" />
            </div>
            <div>
              <label htmlFor="f-channel-2" className="label">Canale</label>
              <select id="f-channel-2" name="channel" defaultValue="email" className="select">
                <option value="email">Email</option>
                <option value="inapp">Centro notifiche</option>
                <option value="telegram">Telegram personale</option>
                <option value="push">Push web</option>
                <option value="telegram_channel">Canale Telegram</option>
              </select>
            </div>
            <div>
              <label htmlFor="f-category-2" className="label">Categoria</label>
              <select id="f-category-2" name="category" defaultValue="informativa" className="select">
                <option value="informativa">Informativa</option>
                <option value="servizio">Di servizio</option>
                <option value="marketing">Marketing</option>
              </select>
            </div>
            <div>
              <label htmlFor="f-subject-2" className="label">Oggetto email</label>
              <input id="f-subject-2" name="subject" className="input" placeholder="Se vuoto usa il nome" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="f-body-md-2" className="label">Testo (Markdown semplice) *</label>
              <textarea id="f-body-md-2" name="body_md" required rows={5} className="textarea" placeholder={"Ciao a tutti,\n\n..."} />
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="active" defaultChecked className="checkbox" /> Attivo</label>
            </div>
            <div className="flex items-end justify-end">
              <SubmitButton variant="primary" className="btn-sm"><Icon name="plus" /> Crea template</SubmitButton>
            </div>
          </form>
        </details>
      </section>

      {failed.length ? (
        <section className="card mt-8">
          <h2 className="panel-title mb-4">Consegne da controllare</h2>
          <div className="space-y-2">
            {failed.slice(0, 12).map((d) => (
              <div key={d.id} className="rounded-xl border border-nero/10 bg-paper/60 px-4 py-2.5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{d.recipientName || d.address || d.recipientId} <span className="font-normal text-nero/65">· {d.channel}</span></span>
                  <Badge tone={d.status === "fallita" ? "danger" : "warn"}>{d.status === "fallita" ? "Fallita" : `Tentativi ${d.attempts || 0}`}</Badge>
                </div>
                <div className="mt-1 text-xs text-nero/65">{messagesById[d.messageId]?.title || "Comunicazione"} — {truncate(d.lastError || "in attesa di invio", 180)}</div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <form method="get" className="card-flat mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_170px_150px_150px_auto]">
        <div>
          <label className="label" htmlFor="comm-q">Cerca</label>
          <input
            id="comm-q"
            name="testo"
            defaultValue={filters.q}
            className="input"
            placeholder="Titolo o oggetto"
          />
        </div>
        <div>
          <label className="label" htmlFor="comm-status">Stato</label>
          <select id="comm-status" name="stato" defaultValue={filters.status} className="select">
            <option value="">Tutti</option>
            {CAMPAIGN_STATUSES.map((status) => (
              <option key={status.value} value={status.value}>{status.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="comm-dal">Dal</label>
          <input id="comm-dal" name="dal" type="date" defaultValue={filters.from} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="comm-al">Al</label>
          <input id="comm-al" name="al" type="date" defaultValue={filters.to} className="input" />
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <SubmitButton variant="dark"><Icon name="search" /> Filtra</SubmitButton>
          <a href="/gestione/comunicazioni" className="btn-ghost">Azzera filtri</a>
        </div>
      </form>

      <section className="card mt-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Comunicazioni inviate</h2>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/60">{filteredMessages.length} risultati</span>
            <Link href={printHref} className="btn-outline btn-sm">
              <Icon name="download" /> Stampa distinta
            </Link>
            <a
              href={exportUrl("comunicazioni", "csv", { stato: filters.status, testo: filters.q, dal: filters.from, al: filters.to })}
              className="btn-outline btn-sm"
            >
              <Icon name="download" /> CSV
            </a>
            <a
              href={exportUrl("comunicazioni", "xlsx", { stato: filters.status, testo: filters.q, dal: filters.from, al: filters.to })}
              className="btn-outline btn-sm"
            >
              <Icon name="download" /> XLSX
            </a>
          </div>
        </div>
        {filteredMessages.length ? (
          <div className="table-wrap">
            <table className="table-pb">
              <thead>
                <tr>
                  <th>Titolo</th>
                  <th>Tipo</th>
                  <th>Canali</th>
                  <th>Pubblico</th>
                  <th>Stato</th>
                  <th>Consegne</th>
                  <th>Aperture / click</th>
                  <th>Data</th>
                  <th>Azioni</th>
                </tr>
              </thead>
              <tbody>
                {filteredMessages.slice(0, 100).map((m) => {
                  const stats = parseJson<any>(m.stats, {});
                  const emailSent = Number(stats.emailSent ?? stats.sent ?? 0);
                  const openRate = engagementPercent(Number(stats.opened || 0), emailSent);
                  const clickRate = engagementPercent(Number(stats.clicked || 0), emailSent);
                  return (
                    <tr key={m.id}>
                      <td>
                        <div className="font-semibold">{m.title}</div>
                        <div className="text-xs text-nero/65">{m.subject || ""}</div>
                      </td>
                      <td><Badge tone={m.category === "marketing" ? "info" : m.category === "servizio" ? "neutral" : "ok"}>{m.category || "—"}</Badge></td>
                      <td className="text-xs text-nero/60">{(m.channels || []).join(", ")}</td>
                      <td className="max-w-[220px] text-xs text-nero/60">{audienceLabel(m.audience)}</td>
                      <td><Badge tone={m.status === "inviata" ? "ok" : m.status === "programmata" ? "info" : m.status === "annullata" ? "danger" : "warn"}>{m.status || "—"}</Badge></td>
                      <td className="text-xs">
                        <span className="font-semibold">{stats.sent ?? 0}</span>/{stats.total ?? 0} inviate
                        {stats.failed ? <div className="text-cyano-dark">{stats.failed} fallite</div> : null}
                        {stats.queued ? <div className="text-amber-700">{stats.queued} in coda</div> : null}
                      </td>
                      <td className="text-xs">
                        {emailSent > 0 ? (
                          <>
                            <span className="font-semibold">{openRate}%</span> aperture
                            <div className="text-nero/65">{clickRate}% click</div>
                          </>
                        ) : (
                          <span className="text-nero/60">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap text-xs text-nero/65">{m.scheduledAt && m.status === "programmata" ? `Programmata ${formatDateTime(m.scheduledAt)}` : formatDateTime(m.sentAt || m.createdAt)}</td>
                      <td className="whitespace-nowrap">
                        {m.status === "bozza_da_approvare" ? (
                          <form action={approvePublishNoticeAction}><input type="hidden" name="message_id" value={String(m.id)} /><SubmitButton variant="primary" className="btn-sm">Approva e invia</SubmitButton></form>
                        ) : canCancelScheduledMessage(m) ? (
                          <CancelScheduledMessageButton messageId={String(m.id)} title={String(m.title || "")} />
                        ) : (
                          <span className="text-xs text-nero/35">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-nero/65">
            {hasFilters
              ? "Nessuna comunicazione corrisponde ai filtri."
              : "Nessuna comunicazione inviata finora."}
          </p>
        )}
      </section>
    </div>
  );
}

