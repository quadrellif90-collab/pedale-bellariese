import "server-only";
import { COLLECTIONS, listAllDocs } from "@/lib/firebase/firestore";
import {
  buildPrimaNota,
  normalizePrimaNotaFilters,
  primaNotaSeasonOptions,
  type PrimaNota,
  type PrimaNotaFilters,
} from "./accounting-export";
import { getSeasonSettings } from "./seasons-server";
import { todayInRome } from "./utils";

export type PrimaNotaLoadResult = {
  primaNota: PrimaNota;
  seasonOptions: string[];
};

/**
 * Carica i dati necessari e costruisce la prima nota contabile filtrata per
 * stagione e periodo. La usano la pagina /gestione/pagamenti/prima-nota e
 * l'export CSV/XLSX (/api/export/primanota).
 */
export async function loadPrimaNota(rawFilters: PrimaNotaFilters & Record<string, any> = {}): Promise<PrimaNotaLoadResult> {
  const [payments, members, memberships, clothingOrders, orderCampaigns, eventRegistrations, events, seasonSettings] = await Promise.all([
    listAllDocs(COLLECTIONS.payments, [], null, 5000),
    listAllDocs(COLLECTIONS.members, [], null, 5000),
    listAllDocs(COLLECTIONS.memberships, [], null, 5000),
    listAllDocs(COLLECTIONS.clothingOrders, [], null, 2000),
    listAllDocs(COLLECTIONS.orderCampaigns, [], null, 500),
    listAllDocs(COLLECTIONS.eventRegistrations, [], null, 5000),
    listAllDocs(COLLECTIONS.events, [], null, 1000),
    getSeasonSettings().catch(() => null),
  ]);
  const filters = normalizePrimaNotaFilters(rawFilters);
  const today = todayInRome();
  const primaNota = buildPrimaNota({
    payments,
    members,
    memberships,
    clothingOrders,
    orderCampaigns,
    eventRegistrations,
    events,
    filters,
    today,
  });
  const seasonOptions = primaNotaSeasonOptions({
    activeYear: seasonSettings?.activeYear,
    seasons: seasonSettings?.seasons || [],
    memberships,
    events,
    orders: clothingOrders,
    campaigns: orderCampaigns,
    payments,
  });
  return { primaNota, seasonOptions };
}
