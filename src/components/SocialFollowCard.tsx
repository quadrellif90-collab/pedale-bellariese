import { Badge, Icon, SubmitButton } from "@/components/ui";
import { SocialIcon } from "@/components/site/SocialFollowButtons";
import { saveSocialFollowAction, unlinkSocialFollowAction } from "@/app/actions";
import {
  SOCIAL_PLATFORMS,
  allSocialFollowsComplete,
  normalizeSocialFollows,
  officialSocialUrl,
} from "@/lib/social-follow";

export function SocialFollowCard({
  member,
  facebook,
  instagram,
  back = "/area/preferenze#social",
  compact = false,
}: {
  member: any;
  facebook?: string;
  instagram?: string;
  back?: string;
  compact?: boolean;
}) {
  const follows = normalizeSocialFollows(member?.socialFollows);
  const complete = allSocialFollowsComplete(member?.socialFollows);
  const configured = { facebook, instagram };

  return (
    <section id="social" className="card scroll-mt-24" aria-labelledby="social-follow-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="eyebrow mb-1">Social del club</div>
          <h2 id="social-follow-title" className="panel-title">
            {complete ? "Ci segui già sui social." : "Segui il Pedale anche sui social."}
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-nero/65">
            Apri Facebook o Instagram, segui il club e poi conferma qui con “Ho già seguito”.
            Non chiediamo password e non colleghiamo automaticamente il tuo account: la conferma è manuale.
          </p>
        </div>
        <Badge tone={complete ? "ok" : "info"}>{complete ? "Completato" : "Facoltativo"}</Badge>
      </div>

      <div className={`mt-5 grid gap-4 ${compact ? "" : "md:grid-cols-2"}`}>
        {SOCIAL_PLATFORMS.map((platform) => {
          const state = follows[platform.id];
          return (
            <article key={platform.id} className="rounded-2xl border border-nero/10 bg-paper/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 font-display text-xl font-bold uppercase tracking-tight">
                  <SocialIcon platform={platform.id} className="h-5 w-5" />
                  {platform.label}
                </h3>
                <Badge tone={state.following ? "ok" : "neutral"}>
                  {state.following ? "Già seguito" : "Da seguire"}
                </Badge>
              </div>

              <a
                href={officialSocialUrl(platform.id, configured[platform.id])}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-dark btn-sm mt-4 w-full"
                aria-label={`${platform.actionLabel} Pedale Bellariese (si apre in una nuova scheda)`}
              >
                {platform.actionLabel} <Icon name="external" />
              </a>

              <form action={saveSocialFollowAction} className="mt-4 space-y-3">
                <input type="hidden" name="platform" value={platform.id} />
                <input type="hidden" name="back" value={back} />
                <div>
                  <label className="label" htmlFor={`social-profile-${platform.id}`}>
                    Il tuo profilo {platform.label} (facoltativo)
                  </label>
                  <input
                    id={`social-profile-${platform.id}`}
                    name="profile"
                    defaultValue={state.profileUrl || state.profileHandle || ""}
                    placeholder={platform.profilePlaceholder}
                    className="input"
                    autoComplete="off"
                    inputMode="url"
                  />
                  <p className="hint">Serve solo se vuoi collegarlo alla tua scheda. Nessuna password.</p>
                </div>
                <label className="flex items-start gap-2 text-xs leading-relaxed text-nero/65">
                  <input
                    type="checkbox"
                    name="visibility_staff"
                    defaultChecked={state.visibility === "staff"}
                    className="checkbox mt-0.5"
                  />
                  <span>
                    Consento allo staff autorizzato del club di vedere questo profilo.
                    Se non spunti, resta privato e visibile solo a te.
                  </span>
                </label>
                <SubmitButton variant={state.following ? "outline" : "primary"} className="btn-sm w-full">
                  {state.following ? "Aggiorna collegamento" : "Ho già seguito"} <Icon name="check" />
                </SubmitButton>
              </form>

              {state.following ? (
                <div className="mt-3 space-y-2 text-xs leading-relaxed text-nero/65">
                  <p>
                    Stato salvato nella tua area personale
                    {state.profileHandle ? <> · profilo <strong>{state.profileHandle}</strong></> : null}
                    {state.visibility === "staff" ? " · visibile allo staff autorizzato" : " · privato"}.
                  </p>
                  <form action={unlinkSocialFollowAction}>
                    <input type="hidden" name="platform" value={platform.id} />
                    <input type="hidden" name="back" value={back} />
                    <SubmitButton variant="outline" className="btn-sm w-full">
                      Scollega / non seguo più
                    </SubmitButton>
                  </form>
                </div>
              ) : null}
            </article>
          );
        })}
      </div>

      <p className="mt-4 text-xs leading-relaxed text-nero/60">
        Facebook è un gruppo del club e Instagram è il profilo ufficiale. Il collegamento OAuth automatico non è attivo:
        richiederebbe app Meta, revisione e permessi aggiuntivi; per questo usiamo link ufficiale + tua conferma.
      </p>
    </section>
  );
}
