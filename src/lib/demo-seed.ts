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
import { COLLECTIONS, createDoc, getDoc, listDocs, setDoc, where } from "@/lib/firebase";
import { DEFAULT_MEMBER_PREFS } from "@/lib/defaults";

const NOW = new Date().toISOString();
const DEMO_PREFIX = "demo_";

function demoId(kind: string): string {
  return `${DEMO_PREFIX}${kind}_${Math.random().toString(36).slice(2, 10)}`;
}

async function exists(collection: string, docId: string): Promise<boolean> {
  return (await getDoc(collection, docId)) !== null;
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
    { name: "Ordinario", code: "ordinario", defaultFeeCents: 4500, sortOrder: 1 },
    { name: "Under 23", code: "under23", defaultFeeCents: 2500, sortOrder: 2 },
    { name: "Giovanile", code: "giovanile", defaultFeeCents: 1500, sortOrder: 3 },
    { name: "Sostenitore", code: "sostenitore", defaultFeeCents: 7500, sortOrder: 4 },
  ];
  for (const t of membershipTypes) {
    const existing = await listDocs(COLLECTIONS.membershipTypes, [where("code", "==", t.code)], null, 1);
    if (existing.length > 0) {
      logSkip(`membership_type ${t.name}`);
      continue;
    }
    await createDoc(COLLECTIONS.membershipTypes, { ...t, active: true });
    logCreate(`membership_type ${t.name}`);
  }

  // ------------------------------------------------------------------
  // 2. Soci demo (dati di finzione)
  // ------------------------------------------------------------------
  const demoMembers = [
    {
      firstName: "Marco Demo",
      lastName: "Rossi",
      fiscalCode: "DEMO-MARIO80M01A777X",
      birthDate: "1980-03-15",
      gender: "maschio",
      email: "mario.rossi.demo@demo.pedalebellariese.it",
      phone: "+39 333 0000001",
      address: "Via Demo, 1",
      city: "Bellaria-Igea Marina",
      province: "RN",
      postalCode: "47041",
      country: "Italia",
      jerseySize: "L",
      status: "attivo",
      joinedOn: "2023-05-10",
      tags: ["fondatore", "weekend"],
      prefs: JSON.stringify(DEFAULT_MEMBER_PREFS),
    },
    {
      firstName: "Giulia Demo",
      lastName: "Bianchi",
      fiscalCode: "DEMO-GIULIA85F42B555Y",
      birthDate: "1985-07-22",
      gender: "femmina",
      email: "giulia.bianchi.demo@demo.pedalebellariese.it",
      phone: "+39 333 0000002",
      address: "Via Demo, 2",
      city: "Rimini",
      province: "RN",
      postalCode: "47921",
      country: "Italia",
      jerseySize: "M",
      status: "attivo",
      joinedOn: "2023-06-01",
      tags: ["gara", "donne"],
      prefs: JSON.stringify(DEFAULT_MEMBER_PREFS),
    },
    {
      firstName: "Luca Demo",
      lastName: "Verdi",
      fiscalCode: "DEMO-LUCA90M10C333Z",
      birthDate: "1990-11-05",
      gender: "maschio",
      email: "luca.verdi.demo@demo.pedalebellariese.it",
      phone: "+39 333 0000003",
      address: "Via Demo, 3",
      city: "Bellaria-Igea Marina",
      province: "RN",
      postalCode: "47041",
      country: "Italia",
      jerseySize: "XL",
      status: "attivo",
      joinedOn: "2024-01-15",
      tags: ["under23", "salite"],
      prefs: JSON.stringify(DEFAULT_MEMBER_PREFS),
    },
    {
      firstName: "Sara Demo",
      lastName: "Neri",
      fiscalCode: "DEMO-SARA88F15D999W",
      birthDate: "1988-04-18",
      gender: "femmina",
      email: "sara.neri.demo@demo.pedalebellariese.it",
      phone: "+39 333 0000004",
      address: "Via Demo, 4",
      city: "Riccione",
      province: "RN",
      postalCode: "47838",
      country: "Italia",
      jerseySize: "S",
      status: "in_attesa",
      joinedOn: "2024-11-01",
      tags: ["nuovo"],
      prefs: JSON.stringify(DEFAULT_MEMBER_PREFS),
    },
    {
      firstName: "Andrea Demo",
      lastName: "Gialli",
      fiscalCode: "DEMO-ANDREA75M20E111V",
      birthDate: "1975-09-30",
      gender: "maschio",
      email: "andrea.gialli.demo@demo.pedalebellariese.it",
      phone: "+39 333 0000005",
      address: "Via Demo, 5",
      city: "Cervia",
      province: "RA",
      postalCode: "48015",
      country: "Italia",
      jerseySize: "L",
      status: "sospeso",
      joinedOn: "2022-03-20",
      tags: ["sostenitore"],
      prefs: JSON.stringify(DEFAULT_MEMBER_PREFS),
    },
  ];

  const memberIds: Record<string, string> = {};
  for (const m of demoMembers) {
    const docId = `${DEMO_PREFIX}member_${m.fiscalCode}`;
    if (await exists(COLLECTIONS.members, docId)) {
      logSkip(`socio ${m.firstName} ${m.lastName}`);
      memberIds[m.email] = docId;
      continue;
    }
    const docIdCreated = await createDoc(COLLECTIONS.members, {
      ...m,
      id: docId,
      userId: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
    memberIds[m.email] = docIdCreated;
    logCreate(`socio ${m.firstName} ${m.lastName}`);
  }

  // ------------------------------------------------------------------
  // 3. Certificati medici demo
  // ------------------------------------------------------------------
  const demoCerts: Array<{
    memberEmail: string;
    certType: string;
    issuedOn: string;
    expiresOn: string;
    doctorName: string;
    fileName: string;
    reviewStatus: "approvato" | "in_attesa" | "rifiutato" | "scaduto";
  }> = [
    { memberEmail: "mario.rossi.demo@demo.pedalebellariese.it", certType: "agonistico", issuedOn: "2025-06-01", expiresOn: "2026-05-31", doctorName: "Dr. Demo Bianchi", fileName: "cert_mario_rossi_demo.pdf", reviewStatus: "approvato" },
    { memberEmail: "giulia.bianchi.demo@demo.pedalebellariese.it", certType: "agonistico", issuedOn: "2025-07-10", expiresOn: "2026-07-09", doctorName: "Dr. Demo Verdi", fileName: "cert_giulia_bianchi_demo.pdf", reviewStatus: "approvato" },
    { memberEmail: "luca.verdi.demo@demo.pedalebellariese.it", certType: "agonistico", issuedOn: "2026-01-15", expiresOn: "2027-01-14", doctorName: "Dr. Demo Neri", fileName: "cert_luca_verdi_demo.pdf", reviewStatus: "approvato" },
    { memberEmail: "sara.neri.demo@demo.pedalebellariese.it", certType: "non agonistico", issuedOn: "2024-12-01", expiresOn: "2025-11-30", doctorName: "Dr. Demo Gialli", fileName: "cert_sara_neri_demo.pdf", reviewStatus: "in_attesa" },
    { memberEmail: "andrea.gialli.demo@demo.pedalebellariese.it", certType: "agonistico", issuedOn: "2024-05-20", expiresOn: "2025-05-19", doctorName: "Dr. Demo Rossi", fileName: "cert_andrea_gialli_demo.pdf", reviewStatus: "scaduto" },
  ];

  for (const c of demoCerts) {
    const memberId = memberIds[c.memberEmail];
    if (!memberId) continue;
    const docId = `${DEMO_PREFIX}cert_${memberId}`;
    if (await exists(COLLECTIONS.medicalCertificates, docId)) {
      logSkip(`certificato ${c.memberEmail}`);
      continue;
    }
    const { memberEmail, ...certData } = c;
    await createDoc(COLLECTIONS.medicalCertificates, {
      ...certData,
      id: docId,
      memberId,
      fileId: null,
      mimeType: "application/pdf",
      notes: "Certificato di test — dati di finzione",
      uploadedBy: null,
      uploadedAt: NOW,
      verifiedBy: null,
      verifiedAt: null,
    });
    logCreate(`certificato ${c.memberEmail}`);
  }

  // ------------------------------------------------------------------
  // 4. Tesseramenti demo
  // ------------------------------------------------------------------
  const demoMemberships = [
    { memberEmail: "mario.rossi.demo@demo.pedalebellariese.it", seasonYear: 2025, membershipTypeName: "Ordinario", status: "attivo", feeCents: 4500, paymentStatus: "pagato" },
    { memberEmail: "giulia.bianchi.demo@demo.pedalebellariese.it", seasonYear: 2025, membershipTypeName: "Ordinario", status: "attivo", feeCents: 4500, paymentStatus: "pagato" },
    { memberEmail: "luca.verdi.demo@demo.pedalebellariese.it", seasonYear: 2025, membershipTypeName: "Under 23", status: "attivo", feeCents: 2500, paymentStatus: "pagato" },
    { memberEmail: "sara.neri.demo@demo.pedalebellariese.it", seasonYear: 2025, membershipTypeName: "Ordinario", status: "in_attesa", feeCents: 4500, paymentStatus: "da_pagare" },
    { memberEmail: "andrea.gialli.demo@demo.pedalebellariese.it", seasonYear: 2024, membershipTypeName: "Sostenitore", status: "scaduto", feeCents: 7500, paymentStatus: "pagato" },
  ];

  const typeIds: Record<string, string> = {};
  const allTypes = await listDocs(COLLECTIONS.membershipTypes, [], null, 50);
  for (const t of allTypes) typeIds[t.name] = t.id;

  for (const m of demoMemberships) {
    const memberId = memberIds[m.memberEmail];
    const typeId = typeIds[m.membershipTypeName];
    if (!memberId || !typeId) continue;
    const { memberEmail, ...msData } = m;
    const docId = `${DEMO_PREFIX}ms_${memberId.slice(-8)}_${m.seasonYear}`;
    if (await exists(COLLECTIONS.memberships, docId)) {
      logSkip(`tesseramento ${memberEmail} ${m.seasonYear}`);
      continue;
    }
    await createDoc(COLLECTIONS.memberships, {
      ...msData,
      id: docId,
      memberId,
      membershipTypeId: typeId,
      federation: "FCI",
      cardNumber: `DEMO-${m.seasonYear}-${memberId.slice(-4)}`,
      issuedOn: `${m.seasonYear}-03-01`,
      validFrom: `${m.seasonYear}-03-01`,
      validUntil: `${m.seasonYear + 1}-12-31`,
      paidOn: m.paymentStatus === "pagato" ? `${m.seasonYear}-03-10` : "",
      paymentMethod: "bonifico",
      receiptNo: `DEMO-RC-${m.seasonYear}`,
      notes: "Tesseramento di test — dati di finzione",
      documentFileId: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
    logCreate(`tesseramento ${m.memberEmail} ${m.seasonYear}`);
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
      locationName: "Lungomare di Bellaria",
      address: "Viale Pinzon, 47041 Bellaria-Igea Marina RN",
      startAt: "2026-04-12T08:30:00Z",
      endAt: "2026-04-12T13:00:00Z",
      regOpensAt: "2026-02-01T10:00:00Z",
      regClosesAt: "2026-04-05T23:59:00Z",
      maxParticipants: 200,
      waitlistEnabled: true,
      feeCents: 3500,
      paymentNote: "Iscrizione online con bonifico o carta.",
      status: "published",
      publishedAt: "2026-02-01T10:00:00Z",
    },
    {
      slug: "uscita-gruppo-demo-aprile",
      title: "Uscita di gruppo — Colline dell'entroterra",
      type: "uscita",
      description: "Uscita sociale del sabato pomeriggio verso le colline di Santarcangelo e Poggio Torriana.",
      locationName: "Ritrovo lungomare",
      address: "Lungomare, Bellaria-Igea Marina RN",
      startAt: "2026-04-18T14:00:00Z",
      endAt: "2026-04-18T18:30:00Z",
      regOpensAt: "2026-04-01T10:00:00Z",
      regClosesAt: "2026-04-17T12:00:00Z",
      maxParticipants: 40,
      waitlistEnabled: false,
      feeCents: 0,
      paymentNote: "Gratuita per i soci in regola.",
      status: "published",
      publishedAt: "2026-04-01T10:00:00Z",
    },
    {
      slug: "cena-sociale-demo-maggio",
      title: "Cena sociale di fine primavera",
      type: "riunione",
      description: "Cena annuale del club in sede. Prenotazione obbligatoria entro il 20 maggio.",
      locationName: "Sede del club",
      address: "Via Demo, 10 — Bellaria-Igea Marina RN",
      startAt: "2026-05-23T20:00:00Z",
      endAt: "2026-05-23T23:00:00Z",
      regOpensAt: "2026-05-01T10:00:00Z",
      regClosesAt: "2026-05-20T23:59:00Z",
      maxParticipants: 60,
      waitlistEnabled: true,
      feeCents: 2500,
      paymentNote: "Quota di partecipazione alla cena.",
      status: "published",
      publishedAt: "2026-05-01T10:00:00Z",
    },
    {
      slug: "gara-demo-giugno",
      title: "Gara regionale dimostrativa",
      type: "gara",
      description: "Gara regionale open su circuito cittadino chiuso al traffico.",
      locationName: "Circuito di Bellaria",
      address: "Viale Pinzon, 47041 Bellaria-Igea Marina RN",
      startAt: "2026-06-14T09:00:00Z",
      endAt: "2026-06-14T12:30:00Z",
      regOpensAt: "2026-05-15T10:00:00Z",
      regClosesAt: "2026-06-08T23:59:00Z",
      maxParticipants: 100,
      waitlistEnabled: true,
      feeCents: 2000,
      paymentNote: "Iscrizione riservata ai tesserati FCI.",
      status: "draft",
      publishedAt: null,
    },
  ];

  const eventIds: Record<string, string> = {};
  for (const e of demoEvents) {
    if (await exists(COLLECTIONS.events, e.slug)) {
      logSkip(`evento ${e.title}`);
      eventIds[e.slug] = e.slug;
      continue;
    }
    const docId = await createDoc(COLLECTIONS.events, { ...e, id: e.slug, createdAt: NOW, coverFileId: null });
    eventIds[e.slug] = docId;
    logCreate(`evento ${e.title}`);
  }

  // ------------------------------------------------------------------
  // 6. Iscrizioni eventi demo
  // ------------------------------------------------------------------
  const demoRegistrations = [
    { eventSlug: "granfondo-demo-2026", memberEmail: "mario.rossi.demo@demo.pedalebellariese.it", status: "confermata", bibNumber: "001" },
    { eventSlug: "granfondo-demo-2026", memberEmail: "giulia.bianchi.demo@demo.pedalebellariese.it", status: "confermata", bibNumber: "002" },
    { eventSlug: "granfondo-demo-2026", memberEmail: "luca.verdi.demo@demo.pedalebellariese.it", status: "lista_attesa", bibNumber: null },
    { eventSlug: "uscita-gruppo-demo-aprile", memberEmail: "mario.rossi.demo@demo.pedalebellariese.it", status: "confermata", bibNumber: null },
    { eventSlug: "uscita-gruppo-demo-aprile", memberEmail: "giulia.bianchi.demo@demo.pedalebellariese.it", status: "confermata", bibNumber: null },
  ];

  for (const r of demoRegistrations) {
    const memberId = memberIds[r.memberEmail];
    const eventId = eventIds[r.eventSlug];
    if (!memberId || !eventId) continue;
    const { eventSlug, memberEmail, ...regData } = r;
    const docId = `${DEMO_PREFIX}reg_${eventId.slice(-8)}_${memberId.slice(-8)}`;
    if (await exists(COLLECTIONS.eventRegistrations, docId)) {
      logSkip(`iscrizione evento ${memberEmail}`);
      continue;
    }
    await createDoc(COLLECTIONS.eventRegistrations, {
      ...regData,
      id: docId,
      eventId,
      memberId,
      answers: JSON.stringify({ dieta: "normale", bici: "strada" }),
      notes: "Iscrizione di test — dati di finzione",
      registeredAt: NOW,
      cancelledAt: null,
      paymentStatus: "pagato",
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
      bodyMd: "# Benvenuti (demo)\n\nQuesto articolo è un contenuto di prova creato per testare l'interfaccia news del sito Pedale Bellariese.\n\nI dati qui riportati sono **di finzione**.\n\n## Cosa trovi in questa sezione\n\n- Racconti di uscite e trasferte\n- Avvisi e comunicazioni del club\n- Storie di soci e appuntamenti",
      category: "Club",
      status: "published",
      publishedAt: "2026-03-15T10:00:00Z",
      authorName: "Redazione Demo",
    },
    {
      slug: "calendario-aprile-demo",
      title: "Il calendario di aprile (demo)",
      excerpt: "Tutte le uscite e gli eventi del mese in versione dimostrativa.",
      bodyMd: "# Calendario aprile (demo)\n\nQuesto è un contenuto di prova per la sezione news.\n\nProssimi appuntamenti:\n- 12 aprile: Granfondo Demo Riviera\n- 18 aprile: Uscita di gruppo\n- 23 maggio: Cena sociale",
      category: "Eventi",
      status: "published",
      publishedAt: "2026-04-01T09:00:00Z",
      authorName: "Segreteria Demo",
    },
    {
      slug: "nuovo-vestiario-demo",
      title: "Nuovo vestiario club (demo)",
      excerpt: "Scopri la nuova linea di abbigliamento ufficiale del Pedale Bellariese.",
      bodyMd: "# Vestiario club (demo)\n\nContenuto di prova per testare la scheda prodotto/news.\n\nLa nuova collezione è disponibile per i soci in regola con il tesseramento.",
      category: "Vestiario",
      status: "published",
      publishedAt: "2026-03-20T11:00:00Z",
      authorName: "Responsabile Vestiario Demo",
    },
  ];

  for (const n of demoNews) {
    if (await exists(COLLECTIONS.newsPosts, n.slug)) {
      logSkip(`news ${n.title}`);
      continue;
    }
    await createDoc(COLLECTIONS.newsPosts, { ...n, id: n.slug, coverFileId: null, createdAt: NOW, updatedAt: NOW });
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
      basePriceCents: 6500,
      active: true,
      sortOrder: 1,
    },
    {
      name: "Pantaloncini club",
      slug: "pantaloncini-club",
      description: "Pantaloncini ciclismo con fondello.",
      category: "pantaloncini",
      basePriceCents: 5500,
      active: true,
      sortOrder: 2,
    },
    {
      name: "Giacca antivento",
      slug: "giacca-antivento",
      description: "Giacca leggera antivento per uscite invernali.",
      category: "giacca",
      basePriceCents: 8500,
      active: true,
      sortOrder: 3,
    },
  ];

  const garmentIds: Record<string, string> = {};
  for (const g of demoGarments) {
    if (await exists(COLLECTIONS.garments, g.slug)) {
      logSkip(`capo ${g.name}`);
      garmentIds[g.slug] = g.slug;
      continue;
    }
    const docId = await createDoc(COLLECTIONS.garments, { ...g, id: g.slug, imageFileId: null, createdAt: NOW });
    garmentIds[g.slug] = docId;
    logCreate(`capo ${g.name}`);
  }

  // ------------------------------------------------------------------
  // 9. Campagne ordini demo
  // ------------------------------------------------------------------
  const campaignId = `${DEMO_PREFIX}campagna_primavera_2026`;
  if (!(await exists(COLLECTIONS.orderCampaigns, campaignId))) {
    await createDoc(COLLECTIONS.orderCampaigns, {
      id: campaignId,
      name: "Campagna primavera 2026",
      slug: "primavera-2026",
      description: "Finestra ordini vestiario primavera 2026 (demo).",
      season: "2026",
      opensAt: "2026-03-01T10:00:00Z",
      closesAt: "2026-03-31T23:59:00Z",
      status: "closed",
      pickupInfo: "Ritiro in sede dal 15 aprile 2026.",
      termsMd: "Termini e condizioni di prova — dati di finzione.",
      sortOrder: 1,
      createdAt: NOW,
    });
    logCreate("campagna ordini primavera 2026");
  } else {
    logSkip("campagna ordini primavera 2026");
  }

  const campaignItemIds: Record<string, string> = {};
  const items = [
    { garmentSlug: "maglia-gara-club", label: "Taglia M", size: "M", color: "Nero/Cyano", priceCents: 6500, maxPerMember: 2 },
    { garmentSlug: "maglia-gara-club", label: "Taglia L", size: "L", color: "Nero/Cyano", priceCents: 6500, maxPerMember: 2 },
    { garmentSlug: "pantaloncini-club", label: "Taglia M", size: "M", color: "Nero", priceCents: 5500, maxPerMember: 2 },
    { garmentSlug: "giacca-antivento", label: "Taglia L", size: "L", color: "Nero/Cyano", priceCents: 8500, maxPerMember: 1 },
  ];
  for (const it of items) {
    const garmentId = garmentIds[it.garmentSlug];
    if (!garmentId) continue;
    const docId = `${DEMO_PREFIX}item_${it.garmentSlug}_${it.size}`;
    if (await exists(COLLECTIONS.campaignItems, docId)) {
      logSkip(`articolo campagna ${it.label}`);
      campaignItemIds[`${it.garmentSlug}_${it.size}`] = docId;
      continue;
    }
    const { garmentSlug, label, size, color, ...itemData } = it;
    const docIdCreated = await createDoc(COLLECTIONS.campaignItems, {
      ...itemData,
      id: docId,
      campaignId,
      garmentId,
      active: true,
      sortOrder: 1,
    });
    campaignItemIds[`${it.garmentSlug}_${it.size}`] = docIdCreated;
    logCreate(`articolo campagna ${it.label}`);
  }

  // ------------------------------------------------------------------
  // 10. Ordini vestiario demo
  // ------------------------------------------------------------------
  const demoOrders = [
    { memberEmail: "mario.rossi.demo@demo.pedalebellariese.it", items: ["maglia-gara-club_M", "pantaloncini-club_M"], status: "consegnato", paymentStatus: "pagato" },
    { memberEmail: "giulia.bianchi.demo@demo.pedalebellariese.it", items: ["maglia-gara-club_L", "giacca-antivento_L"], status: "in_lavorazione", paymentStatus: "pagato" },
  ];

  for (const o of demoOrders) {
    const memberId = memberIds[o.memberEmail];
    if (!memberId) continue;
    const docId = `${DEMO_PREFIX}order_${memberId.slice(-8)}`;
    if (await exists(COLLECTIONS.clothingOrders, docId)) {
      logSkip(`ordine vestiario ${o.memberEmail}`);
      continue;
    }
    let total = 0;
    for (const key of o.items) {
      const itemId = campaignItemIds[key];
      if (!itemId) continue;
      const item = await getDoc(COLLECTIONS.campaignItems, itemId);
      if (item) total += item.priceCents;
    }
    await createDoc(COLLECTIONS.clothingOrders, {
      id: docId,
      campaignId,
      memberId,
      orderNumber: `DEMO-ORD-${memberId.slice(-4)}`,
      status: o.status,
      paymentStatus: o.paymentStatus,
      totalCents: total,
      notes: "Ordine di test — dati di finzione",
      submittedAt: NOW,
      updatedAt: NOW,
      processedBy: null,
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
