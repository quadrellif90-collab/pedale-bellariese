import "server-only";
import { getSetting } from "@/lib/firebase/firestore";
import { normalizeSeasonSettings, type SeasonSettings } from "./seasons";
import { todayInRome } from "./utils";

/** Impostazione `settings/seasons` con anno attivo valido e cronologia delle stagioni. */
export async function getSeasonSettings(): Promise<SeasonSettings> {
  const fallbackYear = Number(todayInRome().slice(0, 4));
  const raw = await getSetting<any>("seasons", {}).catch(() => ({}));
  return normalizeSeasonSettings(raw, fallbackYear);
}

/** Anno della stagione attiva del club (predefinita: anno corrente a Roma). */
export async function getActiveSeasonYear(): Promise<number> {
  return (await getSeasonSettings()).activeYear;
}
