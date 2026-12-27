import Link from "next/link";
import { Icon, Notice, PageHeader } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { MeetingMinutesForm } from "@/components/MeetingMinutesForm";

export const dynamic = "force-dynamic";

export const metadata = { title: "Nuovo verbale" };

export default async function NewMeetingMinutePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  await requireStaffPage("members.write");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  return (
    <div>
      <Link
        href="/gestione/verbali"
        className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero"
      >
        <Icon name="arrow" className="rotate-180" /> Verbali
      </Link>
      <PageHeader
        kicker="Nuovo verbale"
        title="Nuovo verbale."
        intro="Registra tipo di riunione, data, luogo, partecipanti, ordine del giorno e testo del verbale. Dopo il salvataggio si apre la pagina di stampa A4."
      />
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      <section className="card">
        <h2 className="panel-title mb-5">Dati del verbale</h2>
        <MeetingMinutesForm />
      </section>
    </div>
  );
}
