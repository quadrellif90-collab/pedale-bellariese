import Link from "next/link";
import { Notice, Icon, SubmitButton } from "@/components/ui";
import { unsubscribeAction } from "@/app/actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "Disiscrizione" };

export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const ok = sp.ok === "1";
  const errore = sp.errore === "1";
  const k = typeof sp.k === "string" ? sp.k : "";
  const t = typeof sp.t === "string" ? sp.t : "";
  const id = typeof sp.id === "string" ? sp.id : "";
  return (
    <div className="container-pb flex min-h-[55vh] items-center justify-center py-16">
      <div className="card w-full max-w-lg text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-nero/[0.06] text-nero/60">
          <Icon name="mail" className="h-5 w-5" />
        </div>
        <h1 className="font-display text-4xl font-bold uppercase tracking-tight">Disiscrizione</h1>
        {ok ? (
          <Notice tone="ok" className="mt-5 text-left">Fatto: non riceverai più email promozionali. Le comunicazioni di servizio legate alla tua iscrizione al club restano attive.</Notice>
        ) : errore ? (
          <Notice tone="error" className="mt-5 text-left">Non è stato possibile completare la disiscrizione: il link potrebbe essere non valido. Scrivici dal modulo contatti.</Notice>
        ) : k && t ? (
          <>
            <p className="mt-4 text-sm leading-relaxed text-nero/65">
              Confermi di voler rimuovere la tua email dalle comunicazioni promozionali del Pedale Bellariese? Continuerai a ricevere solo gli avvisi di servizio legati alla tua iscrizione.
            </p>
            <form action={unsubscribeAction} className="mt-6">
              <input type="hidden" name="k" value={k} />
              <input type="hidden" name="t" value={t} />
              <input type="hidden" name="id" value={id} />
              <SubmitButton variant="primary" className="w-full">Conferma disiscrizione</SubmitButton>
            </form>
          </>
        ) : (
          <p className="mt-4 text-sm leading-relaxed text-nero/65">
            Per disiscriverti usa il link presente in fondo a ogni email promozionale, oppure modifica le tue preferenze dall'area soci.
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/" className="btn-outline btn-sm">Torna al sito</Link>
          <Link href="/area/preferenze" className="btn-ghost btn-sm">Preferenze area soci</Link>
        </div>
      </div>
    </div>
  );
}

