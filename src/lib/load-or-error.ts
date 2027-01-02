/**
 * Caricamento dati delle pagine con errore esplicito: sostituisce i
 * `catch(() => [])` silenziosi, che mostrano una lista vuota anche quando il
 * database è irraggiungibile. La pagina riceve sempre un valore di ripiego
 * per poter renderizzare, più il messaggio da mostrare in un avviso.
 */

import { getErrorMessage } from "./utils";

export type Loaded<T> = { data: T; error: string };

/** Esegue `loader`; in caso di errore restituisce `fallback` e il messaggio. */
export async function loadOrError<T>(loader: () => Promise<T>, fallback: T): Promise<Loaded<T>> {
  try {
    return { data: await loader(), error: "" };
  } catch (error) {
    return { data: fallback, error: getErrorMessage(error) };
  }
}

/** Unisce gli errori di più caricamenti in un solo messaggio (deduplicato). */
export function joinLoadErrors(...errors: Array<string | null | undefined>): string {
  const unique = Array.from(new Set(errors.map((e) => String(e || "").trim()).filter(Boolean)));
  return unique.join(" · ");
}
