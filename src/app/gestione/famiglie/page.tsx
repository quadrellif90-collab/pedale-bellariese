import Link from "next/link";
import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/data";
import { exportUrl } from "@/lib/exports";
import { buildFamilyHouseholds } from "@/lib/families";
import { collectSeasonYears, isValidSeasonYear } from "@/lib/seasons";
import { getSeasonSettings } from "@/lib/seasons-server";
import { euro, formatDate, getErrorMessage, todayInRome } from "@/lib/utils";
import { ListToolbar } from "@/components/ListToolbar";
import { matches, param, sortRows } from "@/lib/list-filters";


export const dynamic = "force-dynamic";

export const metadata = { title: "Famiglie" };

export default async function FamiliesAdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  await requireStaffPage("members.write");
  const seasonSettings = await getSeasonSettings();
  const activeYear = seasonSettings.activeYear;
  const requestedSeason = Number(typeof sp.stagione === "string" ? sp.stagione : "");
  const seasonYear = isValidSeasonYear(requestedSeason) ? Math.trunc(requestedSeason) : activeYear;
  let members: any[] = [];
  let memberships: any[] = [];
  let payments: any[] = [];
  let loadError = "";
  try {
    [members, memberships, payments] = await Promise.all([
      listAllDocs(COLLECTIONS.members, [], null, 5000),
      listAllDocs(COLLECTIONS.memberships, [], null, 5000),
      listAllDocs(COLLECTIONS.payments, [], null, 5000),
    ]);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  const today = todayInRome();
  const households = buildFamilyHouseholds({ members, memberships, payments, seasonYear, today });
  const seasonYears = Array.from(
    new Set([
      seasonYear,
      ...collectSeasonYears({
        activeYear,
        history: seasonSettings.seasons,
        memberships,
      }),
    ]),
  ).sort((a, b) => b - a);
  const q=param(sp,"q"),quota=param(sp,"quota"),sort=param(sp,"sort")||"nome",dir=param(sp,"dir")||"asc";
  const visibleHouseholds=sortRows(households.filter(h=>matches(q,...h.guardians.map(g=>g.name),...h.members.map(m=>m.name))&&(!quota||(quota==="con-tesseramento"?h.members.some(m=>m.hasMembership):!h.members.some(m=>m.hasMembership)))),sort,dir,(h,k)=>k==="membri"?h.members.length:h.guardians[0]?.name||h.members[0]?.name||"",["nome","membri"],"nome");

  return (
    <div>
      <PageHeader
        kicker="Nuclei familiari"
        title="Famiglie."
        intro="Soci minorenni raggruppati per tutore in comune, con i contatti del nucleo e il riepilogo delle quote della stagione selezionata."
        actions={
          <>
            <form method="get" className="flex items-end gap-2">
              <div>
                <label className="label" htmlFor="fam-season">Stagione</label>
                <select id="fam-season" name="stagione" defaultValue={String(seasonYear)} className="select min-w-[120px]">
                  {seasonYears.map((year) => (
                    <option key={year} value={year}>{year}</option>
                  ))}
                </select>
              </div>
              <SubmitButton variant="outline" className="btn-sm">Mostra</SubmitButton>
            </form>
            <a href={exportUrl("famiglie", "csv", { stagione: seasonYear })} className="btn-outline btn-sm">
              <Icon name="download" /> CSV
            </a>
            <a href={exportUrl("famiglie", "xlsx", { stagione: seasonYear })} className="btn-outline btn-sm">
              <Icon name="download" /> XLSX
            </a>
          </>
        }
      />
      {loadError ? <Notice tone="error" className="mb-6">Errore nel caricamento dati: {loadError}</Notice> : null}

      <ListToolbar action="/gestione/famiglie" q={q} placeholder="Cerca tutore o socio…" extra={{stagione:String(seasonYear)}} fields={[{name:"quota",label:"Tesseramento",value:quota,options:[{value:"con-tesseramento",label:"Con tesseramento"},{value:"senza-tesseramento",label:"Senza tesseramento"}]}]} sort={sort} dir={dir} sortOptions={[{value:"nome",label:"Nome nucleo"},{value:"membri",label:"Numero membri"}]} total={households.length} shown={visibleHouseholds.length}/>
      {visibleHouseholds.length ? (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-nero/65">
              Stagione {seasonYear}: {visibleHouseholds.length} di {households.length} nuclei familiari.
            </p>
            <Badge tone="neutral">{visibleHouseholds.length}</Badge>
          </div>
          <div className="space-y-4">
            {visibleHouseholds.map((household) => {
              const hasMembership = household.members.some((member) => member.hasMembership);
              const title = household.guardians[0]?.name || household.members[0]?.name || "Nucleo familiare";
              return (
                <section key={household.id} className="card">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="eyebrow mb-1">Nucleo familiare</div>
                      <h2 className="panel-title break-words">{title}</h2>
                      <p className="mt-1 text-sm text-nero/65">Tutori, contatti e minori collegati</p>
                    </div>
                    {hasMembership ? (
                      <Badge tone={household.balanceCents > 0 ? "warn" : "ok"}>
                        {household.balanceCents > 0 ? `Saldo ${euro(household.balanceCents)}` : "Quote saldate"}
                      </Badge>
                    ) : (
                      <Badge tone="neutral">Nessun tesseramento</Badge>
                    )}
                  </div>

                  <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                    {household.guardians.map((guardian) => (
                      <div key={guardian.id} className="rounded-xl border border-nero/10 bg-paper/60 px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold">{guardian.name || "Tutore"}</span>
                          {guardian.primary ? <Badge tone="info">Tutore principale</Badge> : null}
                          {guardian.relation ? <Badge tone="neutral">{guardian.relation}</Badge> : null}
                        </div>
                        <div className="mt-1 space-y-0.5 text-xs text-nero/65">
                          {guardian.email ? <div className="break-all">{guardian.email}</div> : null}
                          {guardian.phone ? <div>{guardian.phone}</div> : null}
                          {guardian.fiscalCode ? <div>Codice fiscale: {guardian.fiscalCode}</div> : null}
                          {!guardian.email && !guardian.phone && !guardian.fiscalCode ? (
                            <div>Nessun contatto registrato</div>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="mt-5 border-t border-nero/10 pt-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-bold uppercase tracking-[0.1em] text-nero/65">Soci minorenni del nucleo</h3>
                      <Badge tone="neutral">{household.members.length}</Badge>
                    </div>
                    <div className="space-y-2">
                      {household.members.map((member) => (
                        <div
                          key={member.memberId}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-nero/10 bg-white/55 px-4 py-3"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold">{member.name}</div>
                            <div className="mt-0.5 break-words text-xs text-nero/65">
                              {member.fiscalCode || "—"}
                              {member.birthDate ? ` · nato il ${formatDate(member.birthDate)}` : ""}
                            </div>
                            <div className="mt-1 text-xs font-semibold text-nero/70">
                              {member.hasMembership
                                ? `Quota ${seasonYear}: dovuto ${euro(member.dueCents)} · pagato ${euro(member.paidCents)} · saldo ${euro(member.balanceCents)}`
                                : `Nessun tesseramento ${seasonYear}`}
                            </div>
                          </div>
                          <Link href={`/gestione/soci/${member.memberId}`} className="btn-outline btn-sm">
                            Scheda <Icon name="arrow" />
                          </Link>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="mt-5 grid gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-nero/10 bg-paper/60 px-4 py-3">
                      <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-nero/60">Dovuto</div>
                      <div className="mt-1 text-lg font-semibold text-nero">{euro(household.dueCents)}</div>
                    </div>
                    <div className="rounded-xl border border-nero/10 bg-paper/60 px-4 py-3">
                      <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-nero/60">Pagato</div>
                      <div className="mt-1 text-lg font-semibold text-nero">{euro(household.paidCents)}</div>
                    </div>
                    <div className="rounded-xl border border-nero/10 bg-paper/60 px-4 py-3">
                      <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-nero/60">Saldo</div>
                      <div className="mt-1 text-lg font-semibold text-nero">{euro(household.balanceCents)}</div>
                    </div>
                  </div>
                </section>
              );
            })}
          </div>
        </>
      ) : (
        <div className="rounded-2xl border border-dashed border-nero/20 bg-paper/60 px-5 py-10 text-center text-sm text-nero/65">
          <div className="font-display text-2xl font-bold uppercase tracking-tight text-nero">Nessun nucleo familiare</div>
          <p className="mx-auto mt-2 max-w-md">
            Nessun socio minorenne con tutore registrato per la stagione {seasonYear}.
          </p>
        </div>
      )}
    </div>
  );
}
