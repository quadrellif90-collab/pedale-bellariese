/**
 * Schema canonico del database Appwrite TablesDB.
 * Unica fonte di veritÃ : il bootstrap crea/aggiorna tabelle, colonne e indici da qui.
 * Ogni modifica va riportata anche in docs/DATA_MODEL.md.
 */

export type ColType = "varchar" | "text" | "longtext" | "integer" | "boolean" | "datetime";

export type ColumnDef = {
  key: string;
  type: ColType;
  size?: number;
  array?: boolean;
  required?: boolean;
};

export type IndexDef = {
  key: string;
  type: "key" | "unique";
  columns: string[];
};

export type TableDef = {
  id: string;
  name: string;
  columns: ColumnDef[];
  indexes: IndexDef[];
};

const s = (key: string, size = 255, array = false): ColumnDef => ({ key, type: "varchar", size, array });
const tx = (key: string): ColumnDef => ({ key, type: "longtext" });
const i = (key: string): ColumnDef => ({ key, type: "integer" });
const b = (key: string): ColumnDef => ({ key, type: "boolean" });
const dt = (key: string): ColumnDef => ({ key, type: "datetime" });

export const DATABASE_ID = process.env.APPWRITE_DATABASE_ID?.trim() || "pedale_bellariese";

/**
 * Bucket dei file. Il piano Appwrite Cloud Free consente **un solo bucket per progetto**:
 * per questo documenti e immagini condividono lo stesso bucket `files`, con i documenti
 * privati e le immagini leggibili da chiunque tramite i permessi del singolo file
 * (vedi `server.ts` e `bootstrap.ts`). Su piani con piÃ¹ bucket (o self-hosted) si possono
 * impostare `APPWRITE_BUCKET_DOCUMENTS` e `APPWRITE_BUCKET_MEDIA` diversi e restare in
 * modalitÃ  `separati`. I vecchi id `documents`/`media` restano validi come fallback in lettura.
 */
export const FILES_BUCKET = process.env.APPWRITE_BUCKET_DOCUMENTS?.trim() || "files";
export const BUCKETS = {
  documents: FILES_BUCKET,
  media: process.env.APPWRITE_BUCKET_MEDIA?.trim() || FILES_BUCKET,
} as const;
export const LEGACY_BUCKETS = { documents: "documents", media: "media" } as const;
export const TICK_FUNCTION_ID = process.env.APPWRITE_TICK_FUNCTION_ID?.trim() || "tick";

export const TABLES: TableDef[] = [
  {
    id: "settings",
    name: "Impostazioni",
    columns: [tx("value"), dt("updated_at")],
    indexes: [],
  },
  {
    id: "roles",
    name: "Ruoli",
    columns: [s("name", 100), s("slug", 50), s("description", 255), b("is_system"), i("sort_order")],
    indexes: [{ key: "roles_slug", type: "key", columns: ["slug"] }],
  },
  {
    id: "role_permissions",
    name: "Permessi dei ruoli",
    columns: [s("role_id", 64), s("permission", 80)],
    indexes: [{ key: "rp_role", type: "key", columns: ["role_id"] }],
  },
  {
    id: "user_roles",
    name: "Ruoli degli utenti",
    columns: [s("user_id", 64), s("role_id", 64), s("user_email", 255), s("user_name", 255), dt("created_at")],
    indexes: [
      { key: "ur_user", type: "key", columns: ["user_id"] },
      { key: "ur_role", type: "key", columns: ["role_id"] },
    ],
  },
  {
    id: "members",
    name: "Soci",
    columns: [
      s("user_id", 64),
      s("status", 20),
      s("first_name", 100),
      s("last_name", 100),
      s("fiscal_code", 32),
      s("birth_date", 10),
      s("gender", 20),
      s("email", 255),
      s("phone", 40),
      s("address", 255),
      s("city", 100),
      s("province", 60),
      s("postal_code", 12),
      s("country", 80),
      s("guardian_name", 160),
      s("guardian_phone", 40),
      s("guardian_email", 255),
      s("emergency_name", 160),
      s("emergency_phone", 40),
      s("jersey_size", 20),
      s("tags", 80, true),
      tx("notes"),
      tx("prefs"),
      s("joined_on", 10),
      dt("created_at"),
      dt("updated_at"),
    ],
    indexes: [
      { key: "mb_email", type: "key", columns: ["email"] },
      { key: "mb_user", type: "key", columns: ["user_id"] },
      { key: "mb_status", type: "key", columns: ["status"] },
      { key: "mb_cf", type: "key", columns: ["fiscal_code"] },
      { key: "mb_birth", type: "key", columns: ["birth_date"] },
    ],
  },
  {
    id: "medical_certificates",
    name: "Certificati medici",
    columns: [
      s("member_id", 64),
      s("cert_type", 30),
      s("issued_on", 10),
      s("expires_on", 10),
      s("doctor_name", 160),
      s("file_id", 64),
      s("file_name", 255),
      s("mime_type", 100),
      s("review_status", 20),
      s("rejection_reason", 255),
      tx("notes"),
      s("uploaded_by", 64),
      dt("uploaded_at"),
      s("verified_by", 64),
      dt("verified_at"),
    ],
    indexes: [
      { key: "mc_member", type: "key", columns: ["member_id"] },
      { key: "mc_expires", type: "key", columns: ["expires_on"] },
      { key: "mc_status", type: "key", columns: ["review_status"] },
    ],
  },
  {
    id: "member_documents",
    name: "Documenti dei soci",
    columns: [
      s("member_id", 64),
      s("doc_type", 40),
      s("title", 200),
      s("file_id", 64),
      s("file_name", 255),
      s("mime_type", 100),
      s("issued_on", 10),
      s("expires_on", 10),
      tx("notes"),
      s("uploaded_by", 64),
      dt("uploaded_at"),
    ],
    indexes: [{ key: "md_member", type: "key", columns: ["member_id"] }],
  },
  {
    id: "membership_types",
    name: "Tipi di tesseramento",
    columns: [s("name", 100), s("code", 40), i("default_fee_cents"), b("active"), i("sort_order")],
    indexes: [],
  },
  {
    id: "memberships",
    name: "Tesseramenti",
    columns: [
      s("member_id", 64),
      i("season_year"),
      s("membership_type_id", 64),
      s("membership_type_name", 100),
      s("federation", 100),
      s("card_number", 60),
      s("status", 20),
      s("issued_on", 10),
      s("valid_from", 10),
      s("valid_until", 10),
      i("fee_cents"),
      s("payment_status", 20),
      s("paid_on", 10),
      s("payment_method", 40),
      s("receipt_no", 60),
      tx("notes"),
      s("document_file_id", 64),
      dt("created_at"),
      dt("updated_at"),
    ],
    indexes: [
      { key: "ms_member", type: "key", columns: ["member_id"] },
      { key: "ms_season", type: "key", columns: ["season_year"] },
      { key: "ms_valid", type: "key", columns: ["valid_until"] },
      { key: "ms_status", type: "key", columns: ["status"] },
    ],
  },
  {
    id: "payments",
    name: "Pagamenti",
    columns: [
      s("member_id", 64),
      s("target_type", 40),
      s("target_id", 64),
      i("amount_cents"),
      s("method", 40),
      s("paid_on", 10),
      s("reference", 120),
      s("receipt_no", 60),
      tx("notes"),
      s("recorded_by", 64),
      dt("created_at"),
    ],
    indexes: [
      { key: "pay_member", type: "key", columns: ["member_id"] },
      { key: "pay_target", type: "key", columns: ["target_id"] },
      { key: "pay_paid", type: "key", columns: ["paid_on"] },
    ],
  },
  {
    id: "garments",
    name: "Capi di vestiario",
    columns: [
      s("name", 160),
      s("slug", 120),
      tx("description"),
      s("category", 60),
      i("base_price_cents"),
      s("image_file_id", 64),
      b("active"),
      i("sort_order"),
      dt("created_at"),
    ],
    indexes: [{ key: "gm_slug", type: "key", columns: ["slug"] }],
  },
  {
    id: "garment_variants",
    name: "Varianti vestiario",
    columns: [s("garment_id", 64), s("label", 120), s("size", 40), s("color", 60), s("sku", 60), i("price_cents"), b("active"), i("sort_order")],
    indexes: [{ key: "gv_garment", type: "key", columns: ["garment_id"] }],
  },
  {
    id: "order_campaigns",
    name: "Campagne ordini",
    columns: [
      s("name", 160),
      s("slug", 120),
      tx("description"),
      s("season", 40),
      dt("opens_at"),
      dt("closes_at"),
      s("status", 20),
      tx("pickup_info"),
      tx("terms_md"),
      i("sort_order"),
      dt("created_at"),
    ],
    indexes: [
      { key: "oc_slug", type: "key", columns: ["slug"] },
      { key: "oc_status", type: "key", columns: ["status"] },
      { key: "oc_closes", type: "key", columns: ["closes_at"] },
    ],
  },
  {
    id: "campaign_items",
    name: "Articoli in campagna",
    columns: [s("campaign_id", 64), s("garment_id", 64), i("price_cents"), i("max_per_member"), b("active"), i("sort_order")],
    indexes: [
      { key: "ci_campaign", type: "key", columns: ["campaign_id"] },
      { key: "ci_garment", type: "key", columns: ["garment_id"] },
    ],
  },
  {
    id: "clothing_orders",
    name: "Ordini vestiario",
    columns: [
      s("campaign_id", 64),
      s("member_id", 64),
      s("order_number", 40),
      s("status", 20),
      s("payment_status", 20),
      i("total_cents"),
      tx("notes"),
      dt("submitted_at"),
      dt("updated_at"),
      s("processed_by", 64),
    ],
    indexes: [
      { key: "co_campaign", type: "key", columns: ["campaign_id"] },
      { key: "co_member", type: "key", columns: ["member_id"] },
      { key: "co_status", type: "key", columns: ["status"] },
      { key: "co_number", type: "key", columns: ["order_number"] },
    ],
  },
  {
    id: "order_items",
    name: "Righe ordini vestiario",
    columns: [
      s("order_id", 64),
      s("campaign_item_id", 64),
      s("garment_id", 64),
      s("variant_id", 64),
      s("name_snapshot", 200),
      s("variant_label", 160),
      i("unit_price_cents"),
      i("quantity"),
      i("line_total_cents"),
    ],
    indexes: [{ key: "oi_order", type: "key", columns: ["order_id"] }],
  },
  {
    id: "events",
    name: "Eventi e gare",
    columns: [
      s("slug", 120),
      s("title", 200),
      s("type", 40),
      tx("description"),
      s("location_name", 160),
      s("address", 200),
      dt("start_at"),
      dt("end_at"),
      dt("reg_opens_at"),
      dt("reg_closes_at"),
      i("max_participants"),
      b("waitlist_enabled"),
      i("fee_cents"),
      tx("payment_note"),
      tx("custom_fields"),
      s("cover_file_id", 64),
      s("status", 20),
      dt("published_at"),
      dt("created_at"),
    ],
    indexes: [
      { key: "ev_slug", type: "key", columns: ["slug"] },
      { key: "ev_status", type: "key", columns: ["status"] },
      { key: "ev_start", type: "key", columns: ["start_at"] },
    ],
  },
  {
    id: "event_registrations",
    name: "Iscrizioni eventi",
    columns: [
      s("event_id", 64),
      s("member_id", 64),
      s("status", 20),
      tx("answers"),
      s("bib_number", 20),
      tx("notes"),
      dt("registered_at"),
      dt("cancelled_at"),
      s("payment_status", 20),
    ],
    indexes: [
      { key: "er_event", type: "key", columns: ["event_id"] },
      { key: "er_member", type: "key", columns: ["member_id"] },
      { key: "er_status", type: "key", columns: ["status"] },
    ],
  },
  {
    id: "news_posts",
    name: "News",
    columns: [
      s("slug", 140),
      s("title", 200),
      tx("excerpt"),
      tx("body_md"),
      s("cover_file_id", 64),
      s("category", 60),
      s("status", 20),
      dt("published_at"),
      s("author_name", 160),
      dt("created_at"),
      dt("updated_at"),
    ],
    indexes: [
      { key: "np_slug", type: "key", columns: ["slug"] },
      { key: "np_status", type: "key", columns: ["status"] },
      { key: "np_pub", type: "key", columns: ["published_at"] },
    ],
  },
  {
    id: "site_pages",
    name: "Pagine del sito",
    columns: [s("slug", 80), s("title", 200), s("subtitle", 255), tx("body_md"), s("cover_file_id", 64), s("status", 20), dt("updated_at"), s("updated_by", 64)],
    indexes: [{ key: "sp_slug", type: "key", columns: ["slug"] }],
  },
  {
    id: "sponsors",
    name: "Sponsor",
    columns: [s("name", 160), s("url", 255), s("logo_file_id", 64), s("tier", 40), i("sort_order"), b("active")],
    indexes: [],
  },
  {
    id: "contact_messages",
    name: "Messaggi dal sito",
    columns: [s("name", 160), s("email", 255), s("phone", 40), s("subject", 200), tx("message"), s("status", 20), dt("created_at")],
    indexes: [{ key: "cm_status", type: "key", columns: ["status"] }],
  },
  {
    id: "messages",
    name: "Comunicazioni",
    columns: [
      s("title", 200),
      s("subject", 255),
      tx("body_md"),
      s("category", 20),
      s("channels", 30, true),
      tx("audience"),
      s("status", 20),
      dt("scheduled_at"),
      dt("sent_at"),
      s("created_by", 64),
      dt("created_at"),
      tx("stats"),
    ],
    indexes: [
      { key: "msg_status", type: "key", columns: ["status"] },
      { key: "msg_sched", type: "key", columns: ["scheduled_at"] },
    ],
  },
  {
    id: "message_deliveries",
    name: "Consegne comunicazioni",
    columns: [
      s("message_id", 64),
      s("channel", 30),
      s("recipient_type", 30),
      s("recipient_id", 64),
      s("recipient_name", 160),
      s("address", 255),
      s("status", 20),
      i("attempts"),
      tx("last_error"),
      dt("sent_at"),
      dt("created_at"),
    ],
    indexes: [
      { key: "dl_message", type: "key", columns: ["message_id"] },
      { key: "dl_status", type: "key", columns: ["status"] },
      { key: "dl_channel", type: "key", columns: ["channel"] },
    ],
  },
  {
    id: "communication_templates",
    name: "Template comunicazioni",
    columns: [s("name", 160), s("channel", 30), s("category", 20), s("subject", 255), tx("body_md"), b("active")],
    indexes: [],
  },
  {
    id: "mailing_subscribers",
    name: "Iscritti mailing list",
    columns: [
      s("email", 255),
      s("first_name", 100),
      s("last_name", 100),
      s("status", 20),
      s("token", 80),
      s("source", 80),
      b("consent"),
      s("member_id", 64),
      dt("created_at"),
      dt("confirmed_at"),
      dt("unsubscribed_at"),
    ],
    indexes: [
      { key: "ml_email", type: "key", columns: ["email"] },
      { key: "ml_status", type: "key", columns: ["status"] },
      { key: "ml_token", type: "key", columns: ["token"] },
    ],
  },
  {
    id: "telegram_links",
    name: "Collegamenti Telegram",
    columns: [s("user_id", 64), s("chat_id", 64), s("telegram_username", 100), b("active"), s("link_code", 80), dt("code_expires_at"), dt("created_at")],
    indexes: [
      { key: "tg_user", type: "key", columns: ["user_id"] },
      { key: "tg_code", type: "key", columns: ["link_code"] },
    ],
  },
  {
    id: "push_subscriptions",
    name: "Sottoscrizioni push",
    columns: [s("user_id", 64), tx("endpoint"), s("p256dh", 255), s("auth", 255), s("user_agent", 255), b("active"), dt("created_at"), dt("last_seen_at")],
    indexes: [
      { key: "ps_user", type: "key", columns: ["user_id"] },
      { key: "ps_active", type: "key", columns: ["active"] },
    ],
  },
  {
    id: "notifications",
    name: "Notifiche interne",
    columns: [s("user_id", 64), s("title", 200), tx("body"), s("link", 255), s("category", 40), dt("read_at"), dt("created_at")],
    indexes: [
      { key: "nt_user", type: "key", columns: ["user_id"] },
      { key: "nt_created", type: "key", columns: ["created_at"] },
    ],
  },
  {
    id: "reminder_dispatches",
    name: "Promemoria inviati",
    columns: [s("rule_key", 80), s("entity_type", 40), s("entity_id", 64), s("due_key", 40), dt("sent_at")],
    indexes: [
      { key: "rd_rule", type: "key", columns: ["rule_key"] },
      { key: "rd_entity", type: "key", columns: ["entity_id"] },
    ],
  },
  {
    id: "import_batches",
    name: "Lotti di importazione",
    columns: [s("kind", 40), s("file_name", 255), s("status", 20), tx("stats"), tx("files"), s("created_by", 64), dt("created_at"), dt("completed_at")],
    indexes: [{ key: "ib_created", type: "key", columns: ["created_at"] }],
  },
  {
    id: "rate_limits",
    name: "Limiti di frequenza",
    columns: [i("hits"), dt("reset_at")],
    indexes: [{ key: "rl_reset", type: "key", columns: ["reset_at"] }],
  },
  {
    id: "audit_log",
    name: "Registro attivitÃ ",
    columns: [s("actor_user_id", 64), s("actor_name", 200), s("action", 80), s("entity_type", 60), s("entity_id", 64), s("summary", 255), tx("metadata"), dt("created_at")],
    indexes: [{ key: "al_created", type: "key", columns: ["created_at"] }],
  },
];

export const TABLE_IDS = TABLES.map((t) => t.id);

