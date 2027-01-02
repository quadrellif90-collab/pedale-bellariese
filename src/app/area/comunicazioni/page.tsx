import Link from "next/link";
import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { requireMemberPage } from "@/lib/auth";
import { getMyNotifications } from "@/lib/content";
import { markNotificationsReadAction } from "@/app/actions";
import { formatDateTime } from "@/lib/utils";
import { ListToolbar } from "@/components/ListToolbar";
import { matches, param, sortRows } from "@/lib/list-filters";


export const dynamic = "force-dynamic";

export const metadata = { title: "Comunicazioni" };

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const session = await requireMemberPage();
  const allNotifications = await getMyNotifications(session.uid, 60);
  const q=param(sp,"q"),stato=param(sp,"stato"),categoria=param(sp,"categoria"),sort=param(sp,"sort")||"data",dir=param(sp,"dir")||"desc";
  const notifications=sortRows(allNotifications.filter(n=>matches(q,n.title,n.body,n.category)&&(!stato||(stato==="nuove"?!n.readAt:!!n.readAt))&&(!categoria||n.category===categoria)),sort,dir,(n,k)=>k==="titolo"?n.title:k==="categoria"?n.category:n.createdAt||"",["data","titolo","categoria"],"data");
  const unread = allNotifications.filter((n) => !n.readAt).length;
  return (
    <div>
      <PageHeader
        kicker="Centro notifiche"
        title="Comunicazioni."
        intro="Avvisi di servizio, scadenze, conferme e messaggi del club. Le stesse comunicazioni possono arrivare via email, Telegram e notifica push in base alle tue preferenze."
        actions={
          unread > 0 ? (
            <form action={markNotificationsReadAction}>
              <input type="hidden" name="back" value="/area/comunicazioni" />
              <SubmitButton variant="outline" className="btn-sm"><Icon name="check" /> Segna tutte come lette</SubmitButton>
            </form>
          ) : (
            <Badge tone="ok">Tutto letto</Badge>
          )
        }
      />
      {sp.ok === "letto" ? <Notice tone="ok" className="mb-6">Notifiche segnate come lette.</Notice> : null}
      <ListToolbar action="/area/comunicazioni" q={q} placeholder="Cerca comunicazione…" fields={[{name:"stato",label:"Stato",value:stato,options:[{value:"nuove",label:"Nuove"},{value:"lette",label:"Lette"}]},{name:"categoria",label:"Categoria",value:categoria,options:[{value:"servizio",label:"Servizio"},{value:"informativa",label:"Informativa"},{value:"marketing",label:"Newsletter"}]}]} sort={sort} dir={dir} sortOptions={[{value:"data",label:"Data"},{value:"titolo",label:"Titolo"},{value:"categoria",label:"Categoria"}]} total={allNotifications.length} shown={notifications.length}/>
      {notifications.length ? (
        <div className="space-y-3">
          {notifications.map((n) => (
            <article key={n.id} className={`card-flat ${n.readAt ? "" : "border-l-4 border-l-signal"}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2">
                    {!n.readAt ? <Badge tone="danger">Nuova</Badge> : null}
                    <Badge tone={n.category === "marketing" ? "info" : "neutral"}>{n.category === "marketing" ? "Newsletter" : n.category === "informativa" ? "Informativa" : "Servizio"}</Badge>
                    <span className="text-xs text-nero/65">{formatDateTime(n.createdAt)}</span>
                  </div>
                  <h2 className="mt-2 font-display text-2xl font-bold uppercase leading-none tracking-tight">{n.title}</h2>
                  <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-nero/70">{n.body}</p>
                </div>
                {n.link ? (
                  <Link href={n.link} className="btn-outline btn-sm shrink-0">Apri <Icon name="arrow" /></Link>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-nero/20 bg-cream/60 px-6 py-10 text-center">
          <div className="font-display text-3xl font-bold uppercase tracking-tight">Ancora nessuna comunicazione.</div>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-nero/65">
            Quando il club invierà un avviso lo troverai qui. Per ricevere anche email, Telegram o push controlla le tue <Link href="/area/preferenze" className="font-semibold text-nero underline underline-offset-2">preferenze</Link>.
          </p>
        </div>
      )}
    </div>
  );
}

