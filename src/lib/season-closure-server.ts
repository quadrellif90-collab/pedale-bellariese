import "server-only";
import { COLLECTIONS, listAllDocs } from "@/lib/firebase/firestore";

export type SeasonClosureSources = {
  members: any[];
  memberships: any[];
  payments: any[];
  events: any[];
  clothingOrders: any[];
  orderCampaigns: any[];
  eventRegistrations: any[];
};

/** Carica in parallelo le collezioni necessarie al riepilogo e alla chiusura della stagione. */
export async function loadSeasonClosureSources(): Promise<SeasonClosureSources> {
  const [members, memberships, payments, events, clothingOrders, orderCampaigns, eventRegistrations] = await Promise.all([
    listAllDocs(COLLECTIONS.members, [], null, 5000),
    listAllDocs(COLLECTIONS.memberships, [], null, 5000),
    listAllDocs(COLLECTIONS.payments, [], null, 5000),
    listAllDocs(COLLECTIONS.events, [], null, 1000),
    listAllDocs(COLLECTIONS.clothingOrders, [], null, 2000),
    listAllDocs(COLLECTIONS.orderCampaigns, [], null, 500),
    listAllDocs(COLLECTIONS.eventRegistrations, [], null, 5000),
  ]);
  return { members, memberships, payments, events, clothingOrders, orderCampaigns, eventRegistrations };
}
