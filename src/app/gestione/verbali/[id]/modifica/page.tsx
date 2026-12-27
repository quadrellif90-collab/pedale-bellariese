import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon, Notice, PageHeader } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, getDoc } from "@/lib/firebase";
import { MeetingMinutesForm } from "@/components/MeetingMinutesForm";

export const dynamic = "force-dynamic";

export const metadata = { title: "Modifica verbale" };

export default async function EditMeetingMinutePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  await requireStaffPage("members.write");
  const minute = await getDoc(COLLECTIONS.meetingMinutes, id).catch(() => null);
  if (!minute) notFound();
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  return (
    <div>
      <Link
        href={`/gestione/verbali/${minute.id}`}
        className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero"
      >
        <Icon name="arrow" className="rotate-180" /> Verbale
      </Link>
      <PageHeader
        kicker="Modifica verbale"
        title={String(minute.title || "Verbale")}
        intro="Correggi i dati o il testo del verbale: la pagina di stampa si aggiorna subito dopo il salvataggio."
      />
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      <section className="card">
        <h2 className="panel-title mb-5">Dati del verbale</h2>
        <MeetingMinutesForm minute={minute} />
      </section>
    </div>
  );
}
