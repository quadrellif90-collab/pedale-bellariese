#!/usr/bin/env node
/**
 * Migrazione Firestore -> Supabase + backup dump nostro.
 * NON eseguito in automatico: lo lancia Filippo/operatore con env impostate.
 *   node scripts/migrazione-supabase.mjs export  > dump.json   (Firestore -> JSON)
 *   node scripts/migrazione-supabase.mjs import  < dump.json   (JSON -> Supabase documents)
 *   node scripts/migrazione-supabase.mjs backup               (Supabase -> bucket privato S3, JSON)
 * Env (nomi soltanto): FIREBASE_ADMIN_PROJECT_ID, FIREBASE_ADMIN_CLIENT_EMAIL,
 * FIREBASE_ADMIN_PRIVATE_KEY, SUPABASE_URL/NEXT_PUBLIC_SUPABASE_URL,
 * SUPABASE_SECRET_KEY, S3_ENDPOINT, S3_REGION, S3_BUCKET,
 * S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY.
 * Il dump contiene dati personali: mai in Git/chat, solo file locale protetto
 * o bucket privato; cancellare la copia locale dopo import verificato.
 */
import { createClient } from "@supabase/supabase-js";

const COLLECTIONS = ["settings","roles","role_permissions","user_roles","operator_invites","members","medical_certificates","member_documents","membership_types","memberships","payments","expenses","suppliers","reimbursements","receipt_claims","garments","garment_variants","order_campaigns","campaign_items","clothing_orders","order_items","events","event_registrations","enrollment_forms","enrollment_submissions","consent_logs","news_posts","site_pages","sponsors","contact_messages","meeting_minutes","messages","message_deliveries","communication_templates","communication_images","communication_attachments","audience_segments","mailing_subscribers","telegram_links","push_subscriptions","notifications","reminder_dispatches","import_batches","rate_limits","audit_log","users"];

function supabase() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Mancano SUPABASE_URL / SUPABASE_SECRET_KEY");
  return createClient(url, key, { auth: { persistSession: false } });
}
function normalize(v) {
  if (v === null || v === undefined) return v ?? null;
  if (v instanceof Date) return v.toISOString();
  if (typeof v?.toDate === "function") return v.toDate().toISOString();
  if (Array.isArray(v)) return v.map(normalize);
  if (typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, normalize(x)]));
  return v;
}
async function readStdin() { let s = ""; for await (const c of process.stdin) s += c; return s; }

const mode = process.argv[2];
if (mode === "export") {
  const { initializeApp, cert } = await import("firebase-admin/app");
  const { getFirestore } = await import("firebase-admin/firestore");
  initializeApp({ credential: cert({
    projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
    clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
    privateKey: (process.env.FIREBASE_ADMIN_PRIVATE_KEY || "").replace(/\\n/g, "\n"),
  }) });
  const db = getFirestore();
  const out = { exportedAt: new Date().toISOString(), collections: {} };
  for (const c of COLLECTIONS) {
    const snap = await db.collection(c).get();
    out.collections[c] = snap.docs.map((d) => ({ id: d.id, data: normalize(d.data()) }));
    console.error(`${c}: ${snap.size}`);
  }
  process.stdout.write(JSON.stringify(out));
} else if (mode === "import") {
  const dump = JSON.parse(await readStdin());
  const sb = supabase();
  for (const [collection, rows] of Object.entries(dump.collections || {})) {
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500).map((r) => ({ collection, id: r.id, data: r.data }));
      const { error } = await sb.from("documents").upsert(chunk, { onConflict: "collection,id" });
      if (error) throw new Error(`${collection}: ${error.message}`);
    }
    console.error(`${collection}: ${rows.length} importati`);
  }
} else if (mode === "backup") {
  const sb = supabase();
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from("documents").select("collection,id,data").range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...data);
    if (data.length < 1000) break;
  }
  const dump = JSON.stringify({ exportedAt: new Date().toISOString(), rows });
  const { S3Client, PutObjectCommand } = await import("@aws-sdk/client-s3");
  const s3 = new S3Client({
    endpoint: process.env.S3_ENDPOINT, region: process.env.S3_REGION || "eu-west-1", forcePathStyle: true,
    credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY },
    requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED",
  });
  const key = `backups/supabase-documents-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  await s3.send(new PutObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key, Body: dump, ContentType: "application/json" }));
  console.error(`Backup ${rows.length} documenti -> ${key} (bucket privato)`);
} else {
  console.error("Uso: migrazione-supabase.mjs export|import|backup");
  process.exit(2);
}
