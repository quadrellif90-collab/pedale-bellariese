export type SiteSettings = {
  club_name: string;
  city: string;
  tagline: string;
  hero_kicker: string;
  hero_title: string;
  hero_text: string;
  about_short: string;
  email: string;
  phone: string;
  address: string;
  instagram: string;
  facebook: string;
  strava: string;
  youtube: string;
  iban: string;
  iban_holder: string;
  payment_instructions: string;
  membership_note: string;
  weekly_ride: string;
  founded_year: string;
  newsletter_text: string;
  public_balance_enabled: boolean;
  public_balance_note: string;
};

export const DEFAULT_SITE: SiteSettings = {
  club_name: "Pedale Bellariese",
  city: "Bellaria-Igea Marina (RN)",
  tagline: "Ciclismo, strada e comunità sulla riviera.",
  hero_kicker: "ASD Pedale Bellariese · Bellaria-Igea Marina",
  hero_title: "La strada è il nostro metodo.",
  hero_text:
    "Un gruppo, una maglia, chilometri condivisi. Dal lungomare alle salite dell'entroterra pedaliamo insieme, con cura del gruppo e rispetto della strada.",
  about_short:
    "Il Pedale Bellariese è una società ciclistica dilettantistica di Bellaria-Igea Marina. Organizziamo uscite di gruppo, gare e momenti di comunità per soci di ogni età e livello.",
  email: "pedalebellariese@gmail.com",
  phone: "",
  address: "Bellaria-Igea Marina (RN)",
  instagram: "https://www.instagram.com/pedalebellariese/",
  facebook: "https://www.facebook.com/groups/245362227733681",
  strava: "",
  youtube: "",
  iban: "",
  iban_holder: "ASD Pedale Bellariese",
  payment_instructions:
    "Per quote, ordini vestiario e iscrizioni gli amministratori registrano bonifici, contanti e POS. Inserisci nella causale nome, cognome e motivo del pagamento.",
  membership_note: "Quota associativa annuale · certificato medico agonistico valido",
  weekly_ride: "Domenica mattina · ritrovo al lungomare",
  founded_year: "1987",
  newsletter_text: "Una email al mese con uscite, eventi e vita del club. Niente spam.",
  public_balance_enabled: false,
  public_balance_note: "",
};

export type EmailSettings = {
  from_email: string;
  from_name: string;
  reply_to: string;
};

export const DEFAULT_EMAIL: EmailSettings = {
  from_email: "",
  from_name: "Pedale Bellariese",
  reply_to: "",
};

export type TelegramSettings = {
  channel_id: string;
  channel_name: string;
};

export const DEFAULT_TELEGRAM: TelegramSettings = {
  channel_id: "",
  channel_name: "Canale Telegram del club",
};

export type ReminderSettings = {
  certificate_warning_days: number;
  cert_days_before: string;
  membership_days_before: string;
  campaign_days_before: string;
  birthday_digest: boolean;
  birthday_digest_day: number;
  staff_digest_frequency: "off" | "weekly";
  staff_digest_day: number;
  expense_monthly_digest: boolean;
  annual_balance_digest: boolean;
};

export const DEFAULT_REMINDERS: ReminderSettings = {
  certificate_warning_days: 30,
  cert_days_before: "60, 30, 15, 7, 1",
  membership_days_before: "30, 15, 7, 1",
  campaign_days_before: "3, 1",
  birthday_digest: true,
  birthday_digest_day: 1,
  staff_digest_frequency: "off",
  staff_digest_day: 1,
  expense_monthly_digest: false,
  annual_balance_digest: false,
};

export type MemberPrefs = {
  email_service: boolean;
  email_marketing: boolean;
  telegram: boolean;
  push: boolean;
  inapp: boolean;
};

export const DEFAULT_MEMBER_PREFS: MemberPrefs = {
  email_service: true,
  email_marketing: false,
  telegram: true,
  push: true,
  inapp: true,
};

export function mergePrefs(raw: any): MemberPrefs {
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw || "{}") : raw || {};
    return { ...DEFAULT_MEMBER_PREFS, ...parsed };
  } catch {
    return { ...DEFAULT_MEMBER_PREFS };
  }
}

export const DEFAULT_PAGES: Array<{
  slug: string;
  title: string;
  subtitle: string;
  body_md: string;
}> = [
  {
    slug: "chi-siamo",
    title: "Una squadra nata dal mare.",
    subtitle: "La nostra storia, il nostro modo di stare in strada.",
    body_md: `Il Pedale Bellariese nasce a Bellaria-Igea Marina dall'idea di un gruppo di amici che non riusciva a fare a meno della bicicletta. Da allora il club è cresciuto: oggi riunisce cicloamatori, agonisti, giovani e sostenitori che condividono uscite, trasferte e il piacere di tornare a casa con la testa leggera.

## Come pedaliamo

- **In gruppo, prima di tutto.** Si parte insieme e si rientra insieme: nessuno resta solo.
- **Sicurezza e regole.** Segnalazioni chiare, fila compatta, rispetto del codice della strada.
- **Certificato medico in regola.** Per partecipare alle attività sportive chiediamo un certificato medico valido, caricato nell'area soci.
- **Tesseramento annuale.** La tessera associativa e quella federale, quando richiesta, vengono gestite dalla segreteria.

## La nostra casa

Ci ritroviamo sul lungomare di Bellaria-Igea Marina. Le uscite del fine settimana alternano pianura, colline e lunghe pedalate verso l'entroterra romagnolo, senza dimenticare le gare e gli eventi organizzati dal club.

## Vuoi conoscere il gruppo?

Scrivici dal modulo contatti o passa a trovarci: la bicicletta è solo il punto di partenza.`,
  },
  {
    slug: "diventa-socio",
    title: "Entra nel Pedale.",
    subtitle: "Tre passi per iniziare a pedalare con noi.",
    body_md: `Diventare socio del Pedale Bellariese è semplice. L'iscrizione si rinnova ogni anno e dà accesso a tutte le attività del club, all'area soci del sito e alle comunicazioni ufficiali.

## 1. Registrati nell'area soci

Crea il tuo account, compila l'anagrafica e firma i consensi privacy. Se sei minorenne serve il consenso di chi esercita la responsabilità genitoriale.

## 2. Carica il certificato medico

Per l'attività sportiva organizza è necessario un certificato medico valido. Caricalo in PDF o foto dalla tua area: la segreteria lo verifica e ti avvisa quando è approvato.

## 3. Completa il tesseramento

La segreteria attiva la tessera associativa (e quella federale, se richiesta) dopo il pagamento della quota annuale. Trovi l'importo e le modalità nella tua area soci.

## Programma amico

Se è la tua prima uscita con noi, scrivici: ti accompagneremo in un giro di conoscenza. Per partecipare alle uscite organizzate è comunque necessario essere in regola con tessera e certificato medico.

## Hai dubbi?

Contattaci: risponderemo il prima possibile.`,
  },
  {
    slug: "privacy",
    title: "Privacy e consensi.",
    subtitle: "Come trattiamo i dati dei soci, dei certificati medici e degli iscritti alla mailing list.",
    body_md: `Questo sito raccoglie i dati necessari alla vita associativa del Pedale Bellariese: anagrafiche, contatti, tesseramenti, certificati medici, ordini di vestiario, iscrizioni a eventi e preferenze di comunicazione.

## Titolare del trattamento

Il titolare del trattamento è l'ASD Pedale Bellariese, con sede a Bellaria-Igea Marina (RN). Per richieste relative ai tuoi dati scrivi a **{email}**. Il testo definitivo dell'informativa va completato a cura del club con i dati societari e i riferimenti del responsabile della protezione dei dati, se nominato.

## Dati particolari (certificati medici)

I certificati medici contengono dati relativi alla salute e sono trattati solo per consentire la partecipazione alle attività sportive. Sono conservati in uno spazio privato, accessibile al socio interessato e agli operatori autorizzati. Ogni accesso da parte degli operatori viene registrato.

## Finalità e basi giuridiche

- **Associazione e tesseramento:** esecuzione del rapporto associativo.
- **Certificati medici e sicurezza sportiva:** obblighi di legge e tutela della salute.
- **Comunicazioni di servizio:** esecuzione del rapporto associativo.
- **Newsletter e comunicazioni promozionali:** consenso, revocabile in ogni momento.

## Conservazione

I dati sono conservati per il tempo necessario alle finalità associative e agli obblighi di legge. I certificati scaduti restano archiviati finché sono utili alla tutela del club, salvo richiesta di cancellazione.

## I tuoi diritti

Puoi chiedere accesso, rettifica, cancellazione, limitazione, portabilità e opposizione scrivendo a **{email}**. Puoi revocare i consensi in ogni momento dalla tua area soci o tramite il link di disiscrizione presente in ogni email promozionale. È tuo diritto proporre reclamo al Garante per la protezione dei dati personali.

## Cookie e servizi esterni

Il sito usa solo cookie tecnici per la sessione di accesso. Non usiamo analytics, pixel pubblicitari o tracciamento di terze parti. L'invio delle email avviene tramite SendGrid e i messaggi Telegram tramite Bot API di Telegram, limitatamente ai dati necessari alla consegna.`,
  },
];

