import { Badge, Icon, Notice, PageHeader } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { listAllRows } from "@/lib/appwrite/server";
import { audienceLabel, isEmailConfigured, isTelegramConfigured, getTelegramConfig } from "@/lib/notifications";
import { sendCampaignAction } from "@/app/actions";
import { formatDateTime, parseJson, truncate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Comunicazioni" };

export default async function AdminCommunicationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await requireStaffPage("communications.send");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  let messages: any[] = [], failed: any[] = [], templates: any[] = [], events: any[] = [];
  let loadError = "";
  try {
    [messages, failed, templates, events] = await Promise.all([
      listAllRows("messages", [], 1000),
      listAllRows("message_deliveries", [], 5000).then((rows) => rows.filter((r) => r.status === "fallita" || (r.status === "in_coda" && Number(r.attempts || 0) > 0)).slice(0, 40)),
      listAllRows("communication_templates", [], 100),
      listAllRows("events", [], 500).catch(() => []),
    ]);
  } catch (error) {
    loadError = error instanceof Error ? error.message : "Errore nel caricamento";
  }
  messages.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
  events.sort((a, b) => String(b.start_at || b.created_at || "").localeCompare(String(a.start_at || a.created_at || "")));
  const messagesById: Record<string, any> = {};
  for (const m of messages) messagesById[m.$id] = m;
  const telegram = await getTelegramConfig().catch(() => ({ channel_id: "", channel_name: "" }));
  const emailReady = isEmailConfigured();
  const tgReady = isTelegramConfigured();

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

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card-flat flex items-center justify-between gap-3">
          <div><div className="eyebrow">Email (Brevo)</div><div className="mt-1 font-semibold">{emailReady ? "API key presente" : "Non configurato"}</div></div>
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
        <form action={sendCampaignAction} className="card space-y-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="panel-title">Nuova comunicazione</h2>
            <Icon name="send" className="text-signal" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="msg-title">Titolo *</label>
              <input id="msg-title" name="title" required className="input" placeholder="Es. Certificati: scadenze di primavera" />
              <p className="hint">Visibile nel centro notifiche e come titolo delle notifiche push.</p>
            </div>
            <div>
              <label className="label" htmlFor="msg-subject">Oggetto email</label>
              <input id="msg-subject" name="subject" className="input" placeholder="Se vuoto usa il titolo" />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="msg-body">Testo (Markdown semplice) *</label>
            <textarea id="msg-body" name="body_md" required rows={9} className="textarea" placeholder={"Ciao a tutti,\n\nsabato prossimo **si pedala insieme**...\n\n- Ritrovo ore 8:00\n- [Link utile](https://...)"} />
            <p className="hint">Supporta paragrafi, **grassetto**, elenchi con - e link [testo](url). Niente HTML.</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="msg-category">Tipo di comunicazione</label>
              <select id="msg-category" name="category" className="select" defaultValue="informativa">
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

          <details className="rounded-xl border border-ink/10 bg-paper/60 p-4">
            <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.1em] text-ink/60">Filtri per i soci (solo se destinatari = Soci)</summary>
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
                    <option key={ev.$id} value={ev.$id}>{ev.title} ({ev.status || "draft"})</option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-2">
                <input type="checkbox" name="include_subscribers" className="checkbox" /> Includi anche gli iscritti alla mailing list confermati
              </label>
            </div>
          </details>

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
                <label key={value} className="flex items-center gap-2.5 rounded-xl border border-ink/10 bg-paper/60 px-3.5 py-2.5 text-sm font-semibold">
                  <input type="checkbox" name="channels" value={value} defaultChecked={value === "inapp" || value === "email"} className="checkbox" /> {label}
                </label>
              ))}
            </div>
          </div>

          <div className="grid gap-4 border-t border-ink/10 pt-4 sm:grid-cols-2">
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

          <div className="flex flex-wrap gap-2 border-t border-ink/10 pt-4">
            <button type="submit" name="mode" value="send" className="btn-primary"><Icon name="send" /> Invia ora</button>
            <button type="submit" name="mode" value="schedule" className="btn-dark"><Icon name="clock" /> Programma</button>
            <button type="submit" name="mode" value="test" className="btn-outline"><Icon name="mail" /> Invia test a me</button>
          </div>
        </form>

        <div className="space-y-6">
          <section className="card">
            <h2 className="panel-title mb-3">Come funziona</h2>
            <ul className="space-y-2.5 text-sm leading-relaxed text-ink/65">
              <li className="flex gap-2.5"><Icon name="check" className="mt-0.5 text-moss" /> <span>Ogni invio crea una consegna per destinatario e canale, con stato e ultimo errore visibili.</span></li>
              <li className="flex gap-2.5"><Icon name="clock" className="mt-0.5 text-signal" /> <span>Il cron del club gira ogni 10 minuti (Function Appwrite): elabora code, promemoria e campagne programmate.</span></li>
              <li className="flex gap-2.5"><Icon name="shield" className="mt-0.5 text-sea" /> <span>Le email di servizio rispettano le preferenze; il marketing richiede consenso e include il link di disiscrizione.</span></li>
              <li className="flex gap-2.5"><Icon name="send" className="mt-0.5 text-navy" /> <span>Telegram e push richiedono che il socio abbia collegato il canale o attivato le notifiche sul dispositivo.</span></li>
            </ul>
          </section>
          {templates.length ? (
            <section className="card">
              <h2 className="panel-title mb-3">Template disponibili</h2>
              <div className="space-y-2">
                {templates.map((t) => (
                  <div key={t.$id} className="rounded-xl border border-ink/10 bg-paper/60 px-4 py-2.5 text-sm">
                    <div className="font-semibold">{t.name}</div>
                    <div className="text-xs text-ink/45">{t.channel} · {t.category}</div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
          {telegram.channel_id && !tgReady ? <Notice tone="warn">Canale Telegram impostato ma token del bot mancante in Integrazioni.</Notice> : null}
        </div>
      </div>

      {failed.length ? (
        <section className="card mt-8">
          <h2 className="panel-title mb-4">Consegne da controllare</h2>
          <div className="space-y-2">
            {failed.slice(0, 12).map((d) => (
              <div key={d.$id} className="rounded-xl border border-ink/10 bg-paper/60 px-4 py-2.5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{d.recipient_name || d.address || d.recipient_id} <span className="font-normal text-ink/45">· {d.channel}</span></span>
                  <Badge tone={d.status === "fallita" ? "danger" : "warn"}>{d.status === "fallita" ? "Fallita" : `Tentativi ${d.attempts || 0}`}</Badge>
                </div>
                <div className="mt-1 text-xs text-ink/50">{messagesById[d.message_id]?.title || "Comunicazione"} — {truncate(d.last_error || "in attesa di invio", 180)}</div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="card mt-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Comunicazioni inviate</h2>
          <span className="text-xs font-bold uppercase tracking-[0.12em] text-ink/40">{messages.length} messaggi</span>
        </div>
        {messages.length ? (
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
                  <th>Data</th>
                </tr>
              </thead>
              <tbody>
                {messages.slice(0, 100).map((m) => {
                  const stats = parseJson<any>(m.stats, {});
                  return (
                    <tr key={m.$id}>
                      <td>
                        <div className="font-semibold">{m.title}</div>
                        <div className="text-xs text-ink/45">{m.subject || ""}</div>
                      </td>
                      <td><Badge tone={m.category === "marketing" ? "info" : m.category === "servizio" ? "neutral" : "ok"}>{m.category || "—"}</Badge></td>
                      <td className="text-xs text-ink/60">{(m.channels || []).join(", ")}</td>
                      <td className="max-w-[220px] text-xs text-ink/60">{audienceLabel(m.audience)}</td>
                      <td><Badge tone={m.status === "inviata" ? "ok" : m.status === "programmata" ? "info" : m.status === "annullata" ? "danger" : "warn"}>{m.status || "—"}</Badge></td>
                      <td className="text-xs">
                        <span className="font-semibold">{stats.sent ?? 0}</span>/{stats.total ?? 0} inviate
                        {stats.failed ? <div className="text-signal">{stats.failed} fallite</div> : null}
                        {stats.queued ? <div className="text-amber-700">{stats.queued} in coda</div> : null}
                      </td>
                      <td className="whitespace-nowrap text-xs text-ink/55">{m.scheduled_at && m.status === "programmata" ? `Programmata ${formatDateTime(m.scheduled_at)}` : formatDateTime(m.sent_at || m.created_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <p className="text-sm text-ink/55">Nessuna comunicazione inviata finora.</p>}
      </section>
    </div>
  );
}
