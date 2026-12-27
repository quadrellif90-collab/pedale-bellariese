import "server-only";
import { getSetting } from "@/lib/firebase/firestore";
import { getBaseUrl } from "@/lib/utils";
import {
  normalizeStripeSettings,
  stripeAvailability,
  stripeEnvConfig,
  stripeLinkSecret,
  stripePaymentLink,
  type StripeAvailability,
  type StripeEnv,
  type StripeSettings,
  type StripeTargetType,
} from "./stripe";

export type StripePaymentState = {
  settings: StripeSettings;
  env: StripeEnv;
  availability: StripeAvailability;
  baseUrl: string;
  secret: string;
};

/** Carica impostazione Stripe, chiavi d'ambiente e segreto dei link di pagamento. */
export async function loadStripePaymentState(opts: { withBaseUrl?: boolean } = {}): Promise<StripePaymentState> {
  const [raw, system, baseUrl] = await Promise.all([
    getSetting<any>("stripe", {}).catch(() => ({})),
    getSetting<any>("system", {}).catch(() => ({})),
    opts.withBaseUrl === false ? Promise.resolve("") : getBaseUrl().catch(() => ""),
  ]);
  const settings = normalizeStripeSettings(raw);
  const env = stripeEnvConfig(process.env);
  return {
    settings,
    env,
    availability: stripeAvailability(settings, env),
    baseUrl,
    secret: stripeLinkSecret(system),
  };
}

/** Link pubblico firmato per il pagamento di una quota o di un ordine. */
export function stripePaymentLinkFor(
  state: Pick<StripePaymentState, "baseUrl" | "secret">,
  targetType: StripeTargetType,
  targetId: string,
): string {
  if (!state?.baseUrl || !state?.secret) return "";
  return stripePaymentLink(state.baseUrl, targetType, targetId, state.secret);
}

/** Crea una sessione Stripe Checkout dal server e restituisce id e URL di pagamento. */
export async function createStripeCheckoutSession(input: {
  secretKey: string;
  params: Record<string, string>;
}): Promise<{ id: string; url: string }> {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(input.params)) body.set(key, value);
  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${input.secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
    cache: "no-store",
  });
  const data: any = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = String(data?.error?.message || data?.message || `Errore Stripe (${response.status})`);
    throw new Error(`Stripe: ${message}`);
  }
  const id = String(data?.id || "");
  const url = String(data?.url || "");
  if (!id || !url) throw new Error("Stripe non ha restituito il link di pagamento.");
  return { id, url };
}
