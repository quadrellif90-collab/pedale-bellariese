"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type SiteSessionState = { loaded: boolean; loggedIn: boolean; isStaff: boolean };

/**
 * Stato di accesso del socio per i pezzi client dell'header pubblico: chiede
 * una volta a /api/sessione se il cookie di sessione è valido. Le pagine
 * pubbliche non leggono la sessione lato server e restano servite dalla cache
 * condivisa.
 */
export function useSiteSession(): SiteSessionState {
  const [state, setState] = useState<SiteSessionState>({ loaded: false, loggedIn: false, isStaff: false });
  useEffect(() => {
    let active = true;
    fetch("/api/sessione", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        setState({ loaded: true, loggedIn: Boolean(data?.loggedIn), isStaff: Boolean(data?.isStaff) });
      })
      .catch(() => {
        if (active) setState((prev) => ({ ...prev, loaded: true }));
      });
    return () => {
      active = false;
    };
  }, []);
  return state;
}

function ArrowIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="ml-1 inline h-4 w-4"
    >
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

/** Collegamenti dell'header desktop (Area soci / Gestione) in base alla sessione. */
export function SiteHeaderActions() {
  const session = useSiteSession();
  return (
    <div className="hidden items-center gap-2 lg:flex">
      {session.loggedIn ? (
        <>
          {session.isStaff ? (
            <Link href="/gestione" className="btn-outline btn-sm border-paper/25 text-paper hover:border-paper hover:bg-paper hover:text-nero">
              Gestione
            </Link>
          ) : null}
          <Link href="/area" className="btn-primary btn-sm">
            Area soci
          </Link>
        </>
      ) : (
        <Link href="/login" className="btn-primary btn-sm">
          Area soci
        </Link>
      )}
    </div>
  );
}

/** Pulsanti della pagina «Diventa socio»: se hai già l'accesso vai alla tua area. */
export function JoinActions() {
  const session = useSiteSession();
  if (session.loggedIn) {
    return (
      <Link href="/area" className="btn-primary">
        Vai alla tua area soci <ArrowIcon />
      </Link>
    );
  }
  return (
    <>
      <Link href="/registrati" className="btn-primary">
        Registrati ora <ArrowIcon />
      </Link>
      <Link href="/login" className="btn-outline">
        Ho già un account
      </Link>
    </>
  );
}

/** Pulsante di iscrizione nella scheda di un evento pubblico. */
export function EventRegistrationLink({
  isPast,
  open,
  reason,
}: {
  isPast: boolean;
  open: boolean;
  reason: string;
}) {
  const session = useSiteSession();
  if (!session.loggedIn) {
    return (
      <Link href="/login?next=/area/eventi" className="btn-primary btn-sm w-full">
        Accedi per iscriverti
      </Link>
    );
  }
  if (isPast) {
    return (
      <span className="block rounded-full bg-white/10 px-4 py-2.5 text-center text-xs font-bold uppercase tracking-[0.1em] text-paper/60">
        Evento concluso
      </span>
    );
  }
  if (open) {
    return (
      <Link href="/area/eventi" className="btn-primary btn-sm w-full">
        Vai all&apos;iscrizione <ArrowIcon />
      </Link>
    );
  }
  return (
    <span className="block rounded-full bg-white/10 px-4 py-2.5 text-center text-xs font-bold uppercase tracking-[0.1em] text-paper/60">
      {reason || "Iscrizioni chiuse"}
    </span>
  );
}
