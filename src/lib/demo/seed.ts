/**
 * Seed DEMO locale: dati interamente fittizi (nomi inventati, email .demo,
 * codici fiscali segnaposto) per provare sito+gestionale senza online e
 * senza dati reali. Mai usato in produzione (guard in src/lib/backend.ts).
 */
import { ROLE_PRESETS } from "../permissions";
import { bootstrapSeed } from "../bootstrap-seed";
import { memberInviteFingerprint, memberInviteTokenHash } from "../member-activation";
import { addDays, hmacToken, todayInRome } from "../utils";

export type DemoDoc = Record<string, any> & { id: string };

const now = "2027-01-01T09:00:00.000Z";
const d = (id: string, data: Record<string, any>): DemoDoc => ({ id, createdAt: now, updatedAt: now, ...data });

export const DEMO_SPONSORS = [
  "Alexander", "Allfood", "Bellaria Express", "BIM Color", "Blu di Igea",
  "Capitan Bagati", "Edil BL", "Epila Mbra", "GAM Plastic", "Gasperoni",
  "Groupama", "Igea Carni", "Igea e Blu", "Inox BIM", "MaChef", "Manica",
  "Morri", "Newtritions", "RomagnaBanca",
];

const GARMENTS: Array<[string, string, number, string]> = [
  ["Maglia Ufficiale Estiva Nera", "Maglie", 4500, "maglia-ufficiale-nera.jpg"],
  ["Maglia Ufficiale Estiva Bianca", "Maglie", 4500, "maglia-ufficiale-bianca.jpg"],
  ["Maglia Estiva Bianca", "Maglie", 4500, "maglia-estiva-bianca.jpg"],
  ["Primaverile Leggera Ufficiale", "Maglie", 4500, "primaverile-leggera.jpg"],
  ["Primaverile Leggera Ufficiale Bianca", "Maglie", 4500, "primaverile-leggera-bianca.jpg"],
  ["Primaverile Felpata No Windstopper", "Maglie", 5000, "primaverile-leggera.jpg"],
  ["Primaverile Felpata Zerowind", "Maglie", 6000, "primaverile-zerowind.jpg"],
  ["Maglia Invernale", "Maglie", 7000, "maglia-invernale.jpg"],
  ["Pantalone Estivo Ufficiale", "Pantaloncini", 6000, "pantalone-ufficiale.jpg"],
  ["Pantalone Estivo Grigio", "Pantaloncini", 6000, "pantalone-grigio.jpg"],
  ["Pantalone Corto Felpato", "Pantaloncini", 6500, "pantalone-felpato.jpg"],
  ["Calzamaglia Lunga", "Pantaloncini", 7000, "calzamaglia.jpg"],
  ["Body Ufficiale", "Body", 10000, "body-ufficiale.jpg"],
  ["Body Bianco/Nero", "Body", 10000, "body-bianco-nero.jpg"],
  ["Body Bianco/Grigio", "Body", 10000, "body-bianco-grigio.jpg"],
  ["Smanicato EF Nero", "Accessori", 3000, "antivento.jpg"],
  ["Smanicato EF Bianco", "Accessori", 3000, "antivento.jpg"],
  ["Antivento", "Accessori", 4000, "antivento.jpg"],
  ["Antipioggia", "Accessori", 5500, "antipioggia.jpg"],
  ["Gabba Manica Corta", "Maglie", 7000, "gabba-corta.jpg"],
  ["Gabba Manica Lunga", "Maglie", 9000, "gabba-lunga.jpg"],
  ["Intimo Canotta", "Accessori", 2500, "intimo-canotta.jpg"],
  ["Intimo Manica Corta", "Accessori", 3000, "intimo-corta.jpg"],
  ["Intimo Manica Lunga", "Accessori", 4000, "intimo-lunga.jpg"],
  ["Berretta Felpata", "Accessori", 1500, "berretta.jpg"],
  ["Guantino Aero Bianco", "Accessori", 1500, "guantino-bianco.jpg"],
  ["Guantino Aero Nero", "Accessori", 1500, "guantino-nero.jpg"],
  ["Manicotti Felpati", "Accessori", 1500, "manicotti.jpg"],
  ["Gambali Felpati", "Accessori", 2000, "gambali.jpg"],
  ["Copriscarpe Aero Bianco", "Accessori", 2000, "copriscarpe.jpg"],
  ["Calzino Aero Bianco", "Accessori", 2000, "calzino-aero.jpg"],
  ["Calzino Aero Nero", "Accessori", 2000, "calzino-aero.jpg"],
  ["Calzino Sartoria Bianco", "Accessori", 1000, "calzino-sartoria.jpg"],
  ["Calzino Sartoria Nero", "Accessori", 1000, "calzino-sartoria.jpg"],
];

const MEMBERS: Array<[string, string, string, string]> = [
  // id, nome completo, email demo, stato
  ["demo-m1", "Mario Demo", "admin@pedale.demo", "attivo"],
  ["demo-m2", "Sara Esempio", "socio@pedale.demo", "attivo"],
  ["demo-m3", "Luca Prova", "segreteria@pedale.demo", "attivo"],
  ["demo-m4", "Anna Finta", "vestiario@pedale.demo", "attivo"],
  ["demo-m5", "Paolo Campione", "paolo@pedale.demo", "attivo"],
  ["demo-m6", "Giulia Test", "giulia@pedale.demo", "in_attesa"],
  ["demo-m7", "Marco Fittizio", "marco@pedale.demo", "attivo"],
  ["demo-m8", "Elena Modello", "elena@pedale.demo", "sospeso"],
];

export const DEMO_EMAIL_SECRET = "demo-email-secret-solo-locale";
export function demoActivationInvite() {
  const member = {
    inviteStatus: "in_attesa",
    inviteNonce: "demo-invite-nonce",
    inviteEmail: "giulia@pedale.demo",
    inviteRoleIds: ["admin", "atleta"],
    invitePermissionOverrides: { grant: [], deny: [] },
    inviteEffectivePermissions: ["admin.access"],
    inviteExpiresDays: 14,
    inviteSentAt: now,
  };
  const expiry = addDays(todayInRome(), 14);
  const token = `${expiry}.${hmacToken(`attivazione-socio|demo-m6|${expiry}|${memberInviteFingerprint(member)}`, DEMO_EMAIL_SECRET)}`;
  return { memberId: "demo-m6", token, path: `/attivazione/demo-m6?token=${encodeURIComponent(token)}`, member: { ...member, inviteTokenHash: memberInviteTokenHash(token) } };
}

export function demoSeed(): Record<string, DemoDoc[]> {
  const garments = GARMENTS.map(([name, category, basePriceCents, file], i) =>
    d(`demo-g${i + 1}`, {
      name, category, basePriceCents, active: true, sortOrder: i + 1,
      description: "Variazioni su misura +5€ (demo)",
      imageFileId: "", imageUrl: `/images/vestiario/${file.replace(/\.jpg$/, ".svg")}`, demoPhotoFile: file,
    }));
  const variants = garments.flatMap((g, i) =>
    ["S", "M", "L", "XL"].map((size, j) =>
      d(`demo-v${i + 1}-${j + 1}`, { garmentId: g.id, label: size, size, priceCents: 0, stockQty: 5, active: true })));
  const campaignItems = garments.map((g, i) =>
    d(`demo-ci${i + 1}`, { campaignId: "demo-campagna-2027", garmentId: g.id, priceCents: g.basePriceCents, maxPerMember: 0, sortOrder: i + 1 }));

  return {
    settings: [
      d("site", { value: { email: "pedalebellariese@gmail.com", instagram: "https://www.instagram.com/pedalebellariese/", facebook: "https://www.facebook.com/groups/245362227733681" } }),
      d("system", { value: { demo: true, email_secret: DEMO_EMAIL_SECRET } }),
      d("season", { value: { activeSeason: 2027 } }),
    ],
    roles: [
      d("admin", { slug: "admin", name: "Amministratore", sortOrder: 1 }),
      d("segreteria", { slug: "segreteria", name: "Segreteria", sortOrder: 2 }),
      d("vestiario", { slug: "vestiario", name: "Responsabile vestiario", sortOrder: 3 }),
      d("eventi", { slug: "eventi", name: "Responsabile eventi", sortOrder: 4 }),
      d("comunicazioni", { slug: "comunicazioni", name: "Comunicazioni", sortOrder: 5 }),
      d("atleta", { slug: "atleta", name: "Atleta", sortOrder: 6 }),
    ],
    role_permissions: ROLE_PRESETS.flatMap((r) => r.permissions.map((permission) => d(`${r.slug}__${permission}`, { roleId: r.slug, permission }))),
    user_roles: [
      d("demo-ur1", { userId: "demo-admin", roleId: "admin" }),
      d("demo-ur2", { userId: "demo-segreteria", roleId: "segreteria" }),
      d("demo-ur3", { userId: "demo-segreteria", roleId: "comunicazioni" }),
      d("demo-ur4", { userId: "demo-vestiario", roleId: "vestiario" }),
      d("demo-ur5", { userId: "demo-vestiario", roleId: "eventi" }),
      d("demo-ur6", { userId: "demo-socio", roleId: "atleta" }),
    ],
    users: [
      d("demo-admin", { email: "admin@pedale.demo", displayName: "Mario Demo" }),
      d("demo-socio", { email: "socio@pedale.demo", displayName: "Sara Esempio" }),
      d("demo-segreteria", { email: "segreteria@pedale.demo", displayName: "Luca Prova" }),
      d("demo-vestiario", { email: "vestiario@pedale.demo", displayName: "Anna Finta" }),
    ],
    members: MEMBERS.map(([id, fullName, email, status], i) => {
      const [firstName, ...rest] = fullName.split(" ");
      return d(id, {
        firstName, lastName: rest.join(" "), fullName, email, status,
        userId: ["demo-admin", "demo-socio", "demo-segreteria", "demo-vestiario"][i] || "",
        phone: "333000000" + i, city: "Bellaria-Igea Marina", address: "Via Demo 1", cap: "47814",
        birthDate: "1990-01-0" + (i + 1), fiscalCode: "DEMOXX90A0" + (i + 1) + "H294X",
        joinedOn: "2026-12-22", source: "demo", wizardCompletedAt: status === "attivo" ? now : "",
        cardNumber: "DEMO" + (1000 + i), membershipNumber: "DEMO" + (1000 + i),
        category: "Amatori", certificateMissing: i === 5,
        consents: { privacy: true, regolamento: true, certificato: true, marketing: false },
        ...(id === "demo-m6" ? demoActivationInvite().member : {}),
      });
    }),
    medical_certificates: [
      d("demo-cert1", { memberId: "demo-m2", status: "approved", expiresOn: "2027-12-31", expiryDate: "2027-12-31" }),
      d("demo-cert2", { memberId: "demo-m5", status: "approved", expiresOn: "2027-01-20", expiryDate: "2027-01-20" }),
      d("demo-cert3", { memberId: "demo-m7", status: "pending", expiresOn: "2027-06-30", expiryDate: "2027-06-30" }),
    ],
    membership_types: [d("demo-mt1", { name: "Quota annuale 2027", seasonYear: 2027, defaultFeeCents: 6000, active: true, sortOrder: 1 })],
    memberships: MEMBERS.slice(0, 5).map(([id], i) =>
      d(`demo-ms${i + 1}`, { memberId: id, typeId: "demo-mt1", membershipTypeName: "Quota annuale 2027", seasonYear: 2027, status: "attivo", paymentStatus: i === 1 ? "pagato" : "da_pagare", feeCents: 6000, validFrom: "2027-01-01", validUntil: "2027-12-31", cardNumber: "DEMO" + (1000 + i), category: "Amatori" })),
    payments: [
      d("demo-p1", { memberId: "demo-m2", amountCents: 6000, method: "bonifico", status: "registrato", paidOn: "2027-01-01", description: "Quota 2027 (demo)" }),
      d("demo-p2", { memberId: "demo-m5", amountCents: 10500, method: "contanti", status: "registrato", paidOn: "2027-01-01", description: "Ordine vestiario (demo)" }),
    ],
    garments, garment_variants: variants,
    order_campaigns: [d("demo-campagna-2027", {
      name: "Vestiario 2027", season: 2027, status: "open",
      opensAt: "2027-01-01T00:00:00.000Z", closesAt: "2027-03-31T21:59:00.000Z",
      description: "Campagna ordini demo", variationFeeCents: 0, pickupInfo: "Ritiro in sede (demo)", termsMd: "",
    })],
    campaign_items: campaignItems,
    clothing_orders: [
      d("demo-o1", { memberId: "demo-m2", campaignId: "demo-campagna-2027", orderNumber: "PB-DEMO-1", status: "ordinato", paymentStatus: "da_pagare", totalCents: 10500, pieces: 2, version: 1, submittedAt: now, savedAt: now, notes: "Demo", createdByStaff: false, notificationStatus: { status: "inviata", channels: ["inapp"], queued: 1, sent: 1, failed: 0, updatedAt: now } }),
      d("demo-o2", { memberId: "demo-m5", campaignId: "demo-campagna-2027", orderNumber: "PB-DEMO-2", status: "ordinato", paymentStatus: "da_pagare", totalCents: 6000, pieces: 1, version: 1, submittedAt: now, savedAt: now, notes: "", createdByStaff: true }),
    ],
    order_items: [
      d("demo-oi1", { orderId: "demo-o1", campaignItemId: "demo-ci1", garmentId: "demo-g1", variantId: "demo-v1-2", nameSnapshot: "Maglia Ufficiale Estiva Nera", variantLabel: "M", size: "M", variation: "+2 cm manica", baseUnitPriceCents: 4500, variationFeeCents: 0, quantity: 1, unitPriceCents: 4500, lineTotalCents: 4500, deliveredQty: 0 }),
      d("demo-oi2", { orderId: "demo-o1", campaignItemId: "demo-ci9", garmentId: "demo-g9", variantId: "demo-v9-2", nameSnapshot: "Pantalone Estivo Ufficiale", variantLabel: "M", size: "M", variation: "", baseUnitPriceCents: 6000, variationFeeCents: 0, quantity: 1, unitPriceCents: 6000, lineTotalCents: 6000, deliveredQty: 0 }),
      d("demo-oi3", { orderId: "demo-o2", campaignItemId: "demo-ci10", garmentId: "demo-g10", variantId: "demo-v10-3", nameSnapshot: "Pantalone Estivo Grigio", variantLabel: "L", size: "L", variation: "", baseUnitPriceCents: 6000, variationFeeCents: 0, quantity: 1, unitPriceCents: 6000, lineTotalCents: 6000, deliveredQty: 0 }),
    ],
    order_versions: [], order_snapshots: [],
    events: [
      d("demo-e1", { title: "Uscita sociale demo", slug: "uscita-sociale-demo", status: "published", startAt: "2027-01-10T08:30:00.000Z", location: "Lungomare Bellaria", description: "Evento fittizio per prova locale." }),
      d("demo-e2", { title: "Granfondo demo", slug: "granfondo-demo", status: "published", startAt: "2027-03-15T07:00:00.000Z", location: "Bellaria-Igea Marina", description: "Evento fittizio per prova locale." }),
    ],
    event_registrations: [d("demo-er1", { eventId: "demo-e1", memberId: "demo-m2", status: "iscritto" })],
    news_posts: [
      d("demo-n1", { title: "Apertura campagna vestiario 2027 (demo)", slug: "campagna-vestiario-2027-demo", status: "published", publishedAt: now, excerpt: "Ordini aperti dal gestionale.", bodyMd: "News fittizia per prova locale." }),
      d("demo-n2", { title: "Nuova stagione demo", slug: "nuova-stagione-demo", status: "published", publishedAt: now, excerpt: "Si riparte.", bodyMd: "News fittizia per prova locale." }),
    ],
    sponsors: DEMO_SPONSORS.map((name, i) => d(`demo-sp${i + 1}`, { name, active: true, sortOrder: i + 1, url: "" })),
    notifications: [d("demo-not1", { type: "certificato-mancante", audience: "staff", read: false, title: "Certificato mancante (demo)", memberId: "demo-m6" })],
    messages: [], message_deliveries: [], communication_templates: [],
    telegram_links: [], push_subscriptions: [], audit_log: [], import_batches: [],
    meeting_minutes: [], expenses: [], suppliers: [], reimbursements: [],
    member_documents: [], enrollment_forms: [], enrollment_submissions: [],
    consent_logs: [], site_pages: [], contact_messages: [], audience_segments: [],
    mailing_subscribers: [], reminder_dispatches: [], rate_limits: [],
    operator_invites: [], receipt_claims: [], communication_images: [], communication_attachments: [],
  };
}

/** Demo DB vuoto: bootstrap controllato + solo admin demo, nessun socio/ordine/evento. */
export function demoEmptySeed(): Record<string, DemoDoc[]> {
  const b:any=bootstrapSeed(2027); const out:Record<string,DemoDoc[]>={};
  for(const [k,docs] of Object.entries(b)) out[k]=(docs as any[]).map(x=>d(x.id,x));
  out.settings.push(d("system",{value:{demo:true,empty:true}}));
  out.users=[d("demo-admin",{email:"admin@pedale.demo",displayName:"Admin Demo"})];
  out.user_roles=[d("demo-ur1",{userId:"demo-admin",roleId:"admin"})];
  out.members=[d("demo-m1",{firstName:"Admin",lastName:"Demo",fullName:"Admin Demo",email:"admin@pedale.demo",status:"attivo",userId:"demo-admin",source:"demo-empty",wizardCompletedAt:now,consents:{privacy:true,regolamento:true,certificato:true,marketing:false}})];
  return out;
}
