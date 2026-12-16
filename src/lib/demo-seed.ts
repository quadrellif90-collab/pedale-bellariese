"use server";

/**
 * DATI DEMO / SEED — PEDALE BELLARIESE
 * =====================================
 * Tutti i dati qui contenuti sono DI FINZIONE, creati esclusivamente per test
 * UI/UX e smoke test sul sito live. Non corrispondono a persone reali, né a
 * dati anagrafici, fiscali o sanitari effettivi.
 *
 * I nomi, i codici fiscali, le email, i numeri di telefono e gli indirizzi
 * sono palesemente fittizi (dominio @demo.pedalebellariese.it, CF tipo
 * DEMOXXXX00X00A000X, indirizzi "Via Demo, 0").
 *
 * Questo file è committabile su GitHub: non contiene segreti, né dati reali,
 * né credenziali.
 */

import "server-only";
import { createRow, getRowSafe, listRows, setSetting } from "@/lib/appwrite/server";
import { ID } from "node-appwrite";
import { DEFAULT_MEMBER_PREFS } from "@/lib/defaults";

const NOW = new Date().toISOString();
const DEMO_PREFIX = "demo_";

function demoId(kind: string): string {
  return `${DEMO_PREFIX}${kind}_${ID.unique().slice(0, 8)}`;
}

async function exists(tableId: string, rowId: string): Promise<boolean> {
  return (await getRowSafe(tableId, rowId)) !== null;
}

export async function seedDemoData(): Promise<{ ok: boolean; created: number; skipped: number; message: string }> {
  let created = 0;
  let skipped = 0;

  const logCreate = (what: string) => {
    created++;
    console.info(`[demo-seed] creato: ${what}`);
  };
  const logSkip = (what: string) => {
    skipped++;
    console.info(`[demo-seed] già presente (saltato): ${what}`);
  };

  // ------------------------------------------------------------------
  // 1. Tipi di tesseramento (se mancanti)
  // ------------------------------------------------------------------
  const membershipTypes = [
    { name: "Ordinario", code: "ordinario", default_fee_cents: 4500, sort_order: 1 },
    { name: "Under 23", code: "under23", default_fee_cents: 2500, sort_order: 2 },
    { name: "Giovanile", code: "giovanile", default_fee_cents: 1500, sort_order: 3 },
    { name: "Sostenitore", code: "sostenitore", default_fee_cents: 7500, sort_order: 4 },
  ];
  for (const t of membershipTypes) {
    const existing = await listRows("membership_types", [`code="${t.code}"`], 1);
    if (existing.length > 0) {
      logSkip(`membership_type ${t.name}`);
      continue;
    }
    await createRow("membership_types", { ...t, active: true });
    logCreate(`membership_type ${t.name}`);
  }

  // ------------------------------------------------------------------
  // 2. Soci demo (dati di finzione)
  // ------------------------------------------------------------------
  const demoMembers = [
    {
      first_name: "Marco Demo",
      last_name: "Rossi",
      fiscal_code: "DEMO-MARIO80M01A777X",
      birth_date: "1980-03-15",
      gender: "maschio",
      email: "mario.rossi.demo@demo.pedalebellariese.it",
      phone: "+39 333 0000001",
      address: "Via Demo, 1",
      city: "Bellaria-Igea Marina",
      province: "RN",
      postal_code: "47041",
      country: "Italia",
      jersey_size: "L",
      status: "attivo",
      joined_on: "2023-05-10",
      tags: ["fondatore", "weekend"],
      prefs: JSON.stringify(DEFAULT_MEMBER_PREFS),
    },
    {
      first_name: "Giulia Demo",
      last_name: "Bianchi",
      fiscal_code: "DEMO-GIULIA85F42B555Y",
      birth_date: "1985-07-22",
      gender: "femmina",
      email: "giulia.bianchi.demo@demo.pedalebellariese.it",
      phone: "+39 333 0000002",
      address: "Via Demo, 2",
      city: "Rimini",
      province: "RN",
      postal_code: "47921",
      country: "Italia",
      jersey_size: "M",
      status: "attivo",
      joined_on: "2023-06-01",
      tags: ["gara", "donne"],
      prefs: JSON.stringify(DEFAULT_MEMBER_PREFS),
    },
    {
      first_name: "Luca Demo",
      last_name: "Verdi",
      fiscal_code: "DEMO-LUCA90M10C333Z",
      birth_date: "1990-11-05",
      gender: "maschio",
      email: "luca.verdi.demo@demo.pedalebellariese.it",
      phone: "+39 333 0000003",
      address: "Via Demo, 3",
      city: "Bellaria-Igea Marina",
      province: "RN",
      postal_code: "47041",
      country: "Italia",
      jersey_size: "XL",
      status: "attivo",
      joined_on: "2024-01-15",
      tags: ["under23", "salite"],
      prefs: JSON.stringify(DEFAULT_MEMBER_PREFS),
    },
    {
      first_name: "Sara Demo",
      last_name: "Neri",
      fiscal_code: "DEMO-SARA88F15D999W",
      birth_date: "1988-04-18",
      gender: "femmina",
      email: "sara.neri.demo@demo.pedalebellariese.it",
      phone: "+39 333 0000004",
      address: "Via Demo, 4",
      city: "Riccione",
      province: "RN",
      postal_code: "47838",
      country: "Italia",
      jersey_size: "S",
      status: "in_attesa",
      joined_on: "2024-11-01",
      tags: ["nuovo"],
      prefs: JSON.stringify(DEFAULT_MEMBER_PREFS),
    },
    {
      first_name: "Andrea Demo",
      last_name: "Gialli",
      fiscal_code: "DEMO-ANDREA75M20E111V",
      birth_date: "1975-09-30",
      gender: "maschio",
      email: "andrea.gialli.demo@demo.pedalebellariese.it",
      phone: "+39 333 0000005",
      address: "Via Demo, 5",
      city: "Cervia",
      province: "RA",
      postal_code: "48015",
      country: "Italia",
      jersey_size: "L",
      status: "sospeso",
      joined_on: "2022-03-20",
      tags: ["sostenitore"],
      prefs: JSON.stringify(DEFAULT_MEMBER_PREFS),
    },
  ];

  const memberIds: Record<string, string> = {};
  for (const m of demoMembers) {
    const rowId = `${DEMO_PREFIX}member_${m.fiscal_code}`;
    if (await exists("members", rowId)) {
      logSkip(`socio ${m.first_name} ${m.last_name}`);
      memberIds[m.email] = rowId;
      continue;
    }
    const row = await createRow("members", {
      ...m,
      $id: rowId,
      user_id: null,
      created_at: NOW,
      updated_at: NOW,
    });
    memberIds[m.email] = row.$id;
    logCreate(`socio ${m.first_name} ${m.last_name}`);
  }

  // ------------------------------------------------------------------
  // 3. Certificati medici demo
  // ------------------------------------------------------------------
  const demoCerts: Array<{
    memberEmail: string;
    cert_type: string;
    issued_on: string;
    expires_on: string;
    doctor_name: string;
    file_name: string;
    review_status: "approvato" | "in_attesa" | "rifiutato" | "scaduto";
  }> = [
    { memberEmail: "mario.rossi.demo@demo.pedalebellariese.it", cert_type: "agonistico", issued_on: "2025-06-01", expires_on: "2026-05-31", doctor_name: "Dr. Demo Bianchi", file_name: "cert_mario_rossi_demo.pdf", review_status: "approvato" },
    { memberEmail: "giulia.bianchi.demo@demo.pedalebellariese.it", cert_type: "agonistico", issued_on: "2025-07-10", expires_on: "2026-07-09", doctor_name: "Dr. Demo Verdi", file_name: "cert_giulia_bianchi_demo.pdf", review_status: "approvato" },
    { memberEmail: "luca.verdi.demo@demo.pedalebellariese.it", cert_type: "agonistico", issued_on: "2026-01-15", expires_on: "2027-01-14", doctor_name: "Dr. Demo Neri", file_name: "cert_luca_verdi_demo.pdf", review_status: "approvato" },
    { memberEmail: "sara.neri.demo@demo.pedalebellariese.it", cert_type: "non agonistico", issued_on: "2024-12-01", expires_on: "2025-11-30", doctor_name: "Dr. Demo Gialli", file_name: "cert_sara_neri_demo.pdf", review_status: "in_attesa" },
    { memberEmail: "andrea.gialli.demo@demo.pedalebellariese.it", cert_type: "agonistico", issued_on: "2024-05-20", expires_on: "2025-05-19", doctor_name: "Dr. Demo Rossi", file_name: "cert_andrea_gialli_demo.pdf", review_status: "scaduto" },
  ];

  for (const c of demoCerts) {
    const memberId = memberIds[c.memberEmail];
    if (!memberId) continue;
    const rowId = `${DEMO_PREFIX}cert_${memberId}`;
    if (await exists("medical_certificates", rowId)) {
      logSkip(`certificato ${c.memberEmail}`);
      continue;
    }
    const { memberEmail, ...certData } = c;
    await createRow("medical_certificates", {
      ...certData,
      $id: rowId,
      member_id: memberId,
      file_id: null,
      mime_type: "application/pdf",
      notes: "Certificato di test — dati di finzione",
      uploaded_by: null,
      uploaded_at: NOW,
      verified_by: null,
      verified_at: null,
    });
    logCreate(`certificato ${c.memberEmail}`);
  }

  // ------------------------------------------------------------------
  // 4. Tesseramenti demo
  // ------------------------------------------------------------------
  const demoMemberships = [
    { memberEmail: "mario.rossi.demo@demo.pedalebellariese.it", season_year: 2025, membership_type_name: "Ordinario", status: "attivo", fee_cents: 4500, payment_status: "pagato" },
    { memberEmail: "giulia.bianchi.demo@demo.pedalebellariese.it", season_year: 2025, membership_type_name: "Ordinario", status: "attivo", fee_cents: 4500, payment_status: "pagato" },
    { memberEmail: "luca.verdi.demo@demo.pedalebellariese.it", season_year: 2025, membership_type_name: "Under 23", status: "attivo", fee_cents: 2500, payment_status: "pagato" },
    { memberEmail: "sara.neri.demo@demo.pedalebellariese.it", season_year: 2025, membership_type_name: "Ordinario", status: "in_attesa", fee_cents: 4500, payment_status: "da_pagare" },
    { memberEmail: "andrea.gialli.demo@demo.pedalebellariese.it", season_year: 2024, membership_type_name: "Sostenitore", status: "scaduto", fee_cents: 7500, payment_status: "pagato" },
  ];

  const typeIds: Record<string, string> = {};
  const allTypes = await listRows("membership_types", [], 50);
  for (const t of allTypes) typeIds[t.name] = t.$id;

  for (const m of demoMemberships) {
    const memberId = memberIds[m.memberEmail];
    const typeId = typeIds[m.membership_type_name];
    if (!memberId || !typeId) continue;
    const { memberEmail, ...msData } = m;
    const rowId = `${DEMO_PREFIX}ms_${memberId.slice(-8)}_${m.season_year}`;
    if (await exists("memberships", rowId)) {
      logSkip(`tesseramento ${memberEmail} ${m.season_year}`);
      continue;
    }
    await createRow("memberships", {
      ...msData,
      $id: rowId,
      member_id: memberId,
      membership_type_id: typeId,
      federation: "FCI",
      card_number: `DEMO-${m.season_year}-${memberId.slice(-4)}`,
      issued_on: `${m.season_year}-03-01`,
      valid_from: `${m.season_year}-03-01`,
      valid_until: `${m.season_year + 1}-12-31`,
      paid_on: m.payment_status === "pagato" ? `${m.season_year}-03-10` : "",
      payment_method: "bonifico",
      receipt_no: `DEMO-RC-${m.season_year}`,
      notes: "Tesseramento di test — dati di finzione",
      document_file_id: null,
      created_at: NOW,
      updated_at: NOW,
    });
    logCreate(`tesseramento ${m.memberEmail} ${m.season_year}`);
  }

  // ------------------------------------------------------------------
  // 5. Eventi demo
  // ------------------------------------------------------------------
  const demoEvents = [
    {
      slug: "granfondo-demo-2026",
      title: "Granfondo Demo Riviera",
      type: "gara",
      description: "Granfondo dimostrativa lungo la riviera romagnola. Percorso di 85 km con ristori ogni 20 km.",
      location_name: "Lungomare di Bellaria",
      address: "Viale Pinzon, 47041 Bellaria-Igea Marina RN",
      start_at: "2026-04-12T08:30:00Z",
      end_at: "2026-04-12T13:00:00Z",
      reg_opens_at: "2026-02-01T10:00:00Z",
      reg_closes_at: "2026-04-05T23:59:00Z",
      max_participants: 200,
      waitlist_enabled: true,
      fee_cents: 3500,
      payment_note: "Iscrizione online con bonifico o carta.",
      status: "published",
      published_at: "2026-02-01T10:00:00Z",
    },
    {
      slug: "uscita-gruppo-demo-aprile",
      title: "Uscita di gruppo — Colline dell’entroterra",
      type: "uscita",
      description: "Uscita sociale del sabato pomeriggio verso le colline di Santarcangelo e Poggio Torriana.",
      location_name: "Ritrovo lungomare",
      address: "Lungomare, Bellaria-Igea Marina RN",
      start_at: "2026-04-18T14:00:00Z",
      end_at: "2026-04-18T18:30:00Z",
      reg_opens_at: "2026-04-01T10:00:00Z",
      reg_closes_at: "2026-04-17T12:00:00Z",
      max_participants: 40,
      waitlist_enabled: false,
      fee_cents: 0,
      payment_note: "Gratuita per i soci in regola.",
      status: "published",
      published_at: "2026-04-01T10:00:00Z",
    },
    {
      slug: "cena-sociale-demo-maggio",
      title: "Cena sociale di fine primavera",
      type: "riunione",
      description: "Cena annuale del club in sede. Prenotazione obbligatoria entro il 20 maggio.",
      location_name: "Sede del club",
      address: "Via Demo, 10 — Bellaria-Igea Marina RN",
      start_at: "2026-05-23T20:00:00Z",
      end_at: "2026-05-23T23:00:00Z",
      reg_opens_at: "2026-05-01T10:00:00Z",
      reg_closes_at: "2026-05-20T23:59:00Z",
      max_participants: 60,
      waitlist_enabled: true,
      fee_cents: 2500,
      payment_note: "Quota di partecipazione alla cena.",
      status: "published",
      published_at: "2026-05-01T10:00:00Z",
    },
    {
      slug: "gara-demo-giugno",
      title: "Gara regionale dimostrativa",
      type: "gara",
      description: "Gara regionale open su circuito cittadino chiuso al traffico.",
      location_name: "Circuito di Bellaria",
      address: "Viale Pinzon, 47041 Bellaria-Igea Marina RN",
      start_at: "2026-06-14T09:00:00Z",
      end_at: "2026-06-14T12:30:00Z",
      reg_opens_at: "2026-05-15T10:00:00Z",
      reg_closes_at: "2026-06-08T23:59:00Z",
      max_participants: 100,
      waitlist_enabled: true,
      fee_cents: 2000,
      payment_note: "Iscrizione riservata ai tesserati FCI.",
      status: "draft",
      published_at: null,
    },
  ];

  const eventIds: Record<string, string> = {};
  for (const e of demoEvents) {
    if (await exists("events", e.slug)) {
      logSkip(`evento ${e.title}`);
      eventIds[e.slug] = e.slug; // use slug as id for registration linking
      continue;
    }
    const row = await createRow("events", { ...e, $id: e.slug, created_at: NOW, cover_file_id: null });
    eventIds[e.slug] = row.$id;
    logCreate(`evento ${e.title}`);
  }

  // ------------------------------------------------------------------
  // 6. Iscrizioni eventi demo
  // ------------------------------------------------------------------
  const demoRegistrations = [
    { eventSlug: "granfondo-demo-2026", memberEmail: "mario.rossi.demo@demo.pedalebellariese.it", status: "confermata", bib_number: "001" },
    { eventSlug: "granfondo-demo-2026", memberEmail: "giulia.bianchi.demo@demo.pedalebellariese.it", status: "confermata", bib_number: "002" },
    { eventSlug: "granfondo-demo-2026", memberEmail: "luca.verdi.demo@demo.pedalebellariese.it", status: "lista_attesa", bib_number: null },
    { eventSlug: "uscita-gruppo-demo-aprile", memberEmail: "mario.rossi.demo@demo.pedalebellariese.it", status: "confermata", bib_number: null },
    { eventSlug: "uscita-gruppo-demo-aprile", memberEmail: "giulia.bianchi.demo@demo.pedalebellariese.it", status: "confermata", bib_number: null },
  ];

  for (const r of demoRegistrations) {
    const memberId = memberIds[r.memberEmail];
    const eventId = eventIds[r.eventSlug];
    if (!memberId || !eventId) continue;
    const { eventSlug, memberEmail, ...regData } = r;
    const rowId = `${DEMO_PREFIX}reg_${eventId.slice(-8)}_${memberId.slice(-8)}`;
    if (await exists("event_registrations", rowId)) {
      logSkip(`iscrizione evento ${memberEmail}`);
      continue;
    }
    await createRow("event_registrations", {
      ...regData,
      $id: rowId,
      event_id: eventId,
      member_id: memberId,
      answers: JSON.stringify({ dieta: "normale", bici: "strada" }),
      notes: "Iscrizione di test — dati di finzione",
      registered_at: NOW,
      cancelled_at: null,
      payment_status: "pagato",
    });
    logCreate(`iscrizione evento ${r.memberEmail}`);
  }

  // ------------------------------------------------------------------
  // 7. News demo
  // ------------------------------------------------------------------
  const demoNews = [
    {
      slug: "benvenuti-nel-club-demo",
      title: "Benvenuti nel Pedale Bellariese (demo)",
      excerpt: "Questa è una news di dimostrazione per testare l'interfaccia del sito.",
      body_md: "# Benvenuti (demo)\n\nQuesto articolo è un contenuto di prova creato per testare l'interfaccia news del sito Pedale Bellariese.\n\nI dati qui riportati sono **di finzione**.\n\n## Cosa trovi in questa sezione\n\n- Racconti di uscite e trasferte\n- Avvisi e comunicazioni del club\n- Storie di soci e appuntamenti",
      category: "Club",
      status: "published",
      published_at: "2026-03-15T10:00:00Z",
      author_name: "Redazione Demo",
    },
    {
      slug: "calendario-aprile-demo",
      title: "Il calendario di aprile (demo)",
      excerpt: "Tutte le uscite e gli eventi del mese in versione dimostrativa.",
      body_md: "# Calendario aprile (demo)\n\nQuesto è un contenuto di prova per la sezione news.\n\nProssimi appuntamenti:\n- 12 aprile: Granfondo Demo Riviera\n- 18 aprile: Uscita di gruppo\n- 23 maggio: Cena sociale",
      category: "Eventi",
      status: "published",
      published_at: "2026-04-01T09:00:00Z",
      author_name: "Segreteria Demo",
    },
    {
      slug: "nuovo-vestiario-demo",
      title: "Nuovo vestiario club (demo)",
      excerpt: "Scopri la nuova linea di abbigliamento ufficiale del Pedale Bellariese.",
      body_md: "# Vestiario club (demo)\n\nContenuto di prova per testare la scheda prodotto/news.\n\nLa nuova collezione è disponibile per i soci in regola con il tesseramento.",
      category: "Vestiario",
      status: "published",
      published_at: "2026-03-20T11:00:00Z",
      author_name: "Responsabile Vestiario Demo",
    },
  ];

  for (const n of demoNews) {
    if (await exists("news_posts", n.slug)) {
      logSkip(`news ${n.title}`);
      continue;
    }
    await createRow("news_posts", { ...n, $id: n.slug, cover_file_id: null, created_at: NOW, updated_at: NOW });
    logCreate(`news ${n.title}`);
  }

  // ------------------------------------------------------------------
  // 8. Capi di vestiario demo
  // ------------------------------------------------------------------
  const demoGarments = [
    {
      name: "Maglia gara club",
      slug: "maglia-gara-club",
      description: "Maglia tecnica a maniche corte con grafica club.",
      category: "maglia",
      base_price_cents: 6500,
      active: true,
      sort_order: 1,
    },
    {
      name: "Pantaloncini club",
      slug: "pantaloncini-club",
      description: "Pantaloncini ciclismo con fondello.",
      category: "pantaloncini",
      base_price_cents: 5500,
      active: true,
      sort_order: 2,
    },
    {
      name: "Giacca antivento",
      slug: "giacca-antivento",
      description: "Giacca leggera antivento per uscite invernali.",
      category: "giacca",
      base_price_cents: 8500,
      active: true,
      sort_order: 3,
    },
  ];

  const garmentIds: Record<string, string> = {};
  for (const g of demoGarments) {
    if (await exists("garments", g.slug)) {
      logSkip(`capo ${g.name}`);
      garmentIds[g.slug] = g.slug;
      continue;
    }
    const row = await createRow("garments", { ...g, $id: g.slug, image_file_id: null, created_at: NOW });
    garmentIds[g.slug] = row.$id;
    logCreate(`capo ${g.name}`);
  }

  // ------------------------------------------------------------------
  // 9. Campagne ordini demo
  // ------------------------------------------------------------------
  const campaignId = `${DEMO_PREFIX}campagna_primavera_2026`;
  if (!(await exists("order_campaigns", campaignId))) {
    await createRow("order_campaigns", {
      $id: campaignId,
      name: "Campagna primavera 2026",
      slug: "primavera-2026",
      description: "Finestra ordini vestiario primavera 2026 (demo).",
      season: "2026",
      opens_at: "2026-03-01T10:00:00Z",
      closes_at: "2026-03-31T23:59:00Z",
      status: "closed",
      pickup_info: "Ritiro in sede dal 15 aprile 2026.",
      terms_md: "Termini e condizioni di prova — dati di finzione.",
      sort_order: 1,
      created_at: NOW,
    });
    logCreate("campagna ordini primavera 2026");
  } else {
    logSkip("campagna ordini primavera 2026");
  }

  const campaignItemIds: Record<string, string> = {};
  const items = [
    { garment_slug: "maglia-gara-club", label: "Taglia M", size: "M", color: "Nero/Cyano", price_cents: 6500, max_per_member: 2 },
    { garment_slug: "maglia-gara-club", label: "Taglia L", size: "L", color: "Nero/Cyano", price_cents: 6500, max_per_member: 2 },
    { garment_slug: "pantaloncini-club", label: "Taglia M", size: "M", color: "Nero", price_cents: 5500, max_per_member: 2 },
    { garment_slug: "giacca-antivento", label: "Taglia L", size: "L", color: "Nero/Cyano", price_cents: 8500, max_per_member: 1 },
  ];
  for (const it of items) {
    const garmentId = garmentIds[it.garment_slug];
    if (!garmentId) continue;
    const rowId = `${DEMO_PREFIX}item_${it.garment_slug}_${it.size}`;
    if (await exists("campaign_items", rowId)) {
      logSkip(`articolo campagna ${it.label}`);
      campaignItemIds[`${it.garment_slug}_${it.size}`] = rowId;
      continue;
    }
    const { garment_slug, label, size, color, ...itemData } = it;
    const row = await createRow("campaign_items", {
      ...itemData,
      $id: rowId,
      campaign_id: campaignId,
      garment_id: garmentId,
      active: true,
      sort_order: 1,
    });
    campaignItemIds[`${it.garment_slug}_${it.size}`] = row.$id;
    logCreate(`articolo campagna ${it.label}`);
  }

  // ------------------------------------------------------------------
  // 10. Ordini vestiario demo
  // ------------------------------------------------------------------
  const demoOrders = [
    { memberEmail: "mario.rossi.demo@demo.pedalebellariese.it", items: ["maglia-gara-club_M", "pantaloncini-club_M"], status: "consegnato", payment_status: "pagato" },
    { memberEmail: "giulia.bianchi.demo@demo.pedalebellariese.it", items: ["maglia-gara-club_L", "giacca-antivento_L"], status: "in_lavorazione", payment_status: "pagato" },
  ];

  for (const o of demoOrders) {
    const memberId = memberIds[o.memberEmail];
    if (!memberId) continue;
    const rowId = `${DEMO_PREFIX}order_${memberId.slice(-8)}`;
    if (await exists("clothing_orders", rowId)) {
      logSkip(`ordine vestiario ${o.memberEmail}`);
      continue;
    }
    let total = 0;
    for (const key of o.items) {
      const itemId = campaignItemIds[key];
      if (!itemId) continue;
      const item = await getRowSafe("campaign_items", itemId);
      if (item) total += item.price_cents;
    }
    await createRow("clothing_orders", {
      $id: rowId,
      campaign_id: campaignId,
      member_id: memberId,
      order_number: `DEMO-ORD-${memberId.slice(-4)}`,
      status: o.status,
      payment_status: o.payment_status,
      total_cents: total,
      notes: "Ordine di test — dati di finzione",
      submitted_at: NOW,
      updated_at: NOW,
      processed_by: null,
    });
    logCreate(`ordine vestiario ${o.memberEmail}`);
  }

  return {
    ok: true,
    created,
    skipped,
    message: `Seed demo completato: ${created} righe create, ${skipped} già presenti.`,
  };
}
