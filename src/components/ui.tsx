import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type Tone = "neutral" | "ok" | "warn" | "danger" | "info" | "dark";

export function Badge({ tone = "neutral", children, className }: { tone?: Tone | string; children: ReactNode; className?: string }) {
  return <span className={cn("badge", `tone-${tone || "neutral"}`, className)}>{children}</span>;
}

export function Notice({ tone = "info", children, className }: { tone?: string; children: ReactNode; className?: string }) {
  const cls =
    tone === "ok" ? "notice-ok" : tone === "warn" ? "notice-warn" : tone === "error" || tone === "danger" ? "notice-error" : "notice-info";
  return <div className={cn("notice", cls, className)}>{children}</div>;
}

export function PageHeader({
  kicker,
  title,
  intro,
  actions,
}: {
  kicker?: string;
  title: string;
  intro?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-3xl">
        {kicker ? <div className="kicker mb-2">{kicker}</div> : null}
        <h1 className="display text-4xl text-nero sm:text-5xl">{title}</h1>
        {intro ? <div className="mt-3 text-[15px] leading-relaxed text-nero/65">{intro}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function SectionHead({
  kicker,
  title,
  intro,
  action,
  light,
}: {
  kicker?: string;
  title: string;
  intro?: ReactNode;
  action?: ReactNode;
  light?: boolean;
}) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-2xl">
        {kicker ? <div className={cn("kicker mb-2", light && "text-cyano")}>{kicker}</div> : null}
        <h2 className={cn("display text-4xl sm:text-5xl", light ? "text-paper" : "text-nero")}>{title}</h2>
        {intro ? <div className={cn("mt-3 text-[15px] leading-relaxed", light ? "text-paper/65" : "text-nero/65")}>{intro}</div> : null}
      </div>
      {action ? <div>{action}</div> : null}
    </div>
  );
}

export function EmptyState({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-nero/20 bg-cream/60 px-6 py-10 text-center">
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-nero/[0.06] text-nero/50">
        <Icon name="bike" className="h-5 w-5" />
      </div>
      <div className="font-display text-2xl font-bold uppercase tracking-tight text-nero">{title}</div>
      {text ? <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-nero/55">{text}</p> : null}
      {children ? <div className="mt-4">{children}</div> : null}
    </div>
  );
}

export function StatCard({ label, value, hint, href }: { label: string; value: ReactNode; hint?: string; href?: string }) {
  const inner = (
    <>
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
      {hint ? <div className="mt-1 text-xs text-nero/50">{hint}</div> : null}
    </>
  );
  return href ? (
    <a href={href} className="stat-card transition-colors hover:border-nero/25">
      {inner}
    </a>
  ) : (
    <div className="stat-card">{inner}</div>
  );
}

export function SubmitButton({
  children,
  variant = "primary",
  className,
  name,
  value,
  title,
}: {
  children: ReactNode;
  variant?: "primary" | "dark" | "outline" | "light" | "danger" | "ghost";
  className?: string;
  name?: string;
  value?: string;
  title?: string;
}) {
  const variantClass =
    variant === "primary"
      ? "btn-primary"
      : variant === "dark"
        ? "btn-dark"
        : variant === "outline"
          ? "btn-outline"
          : variant === "light"
            ? "btn-light"
            : variant === "danger"
              ? "btn-danger"
              : "btn-ghost";
  return (
    <button type="submit" name={name} value={value} title={title} className={cn(variantClass, className)}>
      {children}
    </button>
  );
}

const ICONS: Record<string, ReactNode> = {
  arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
  external: (
    <>
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </>
  ),
  users: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" />
    </>
  ),
  file: (
    <>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6M9 15l2 2 4-4" />
    </>
  ),
  shirt: <path d="M20.4 6.6 16 4l-1.2 1.6a4 4 0 0 1-5.6 0L8 4 3.6 6.6a2 2 0 0 0-.9 2.5l1.1 2.7a1.5 1.5 0 0 0 2 .8l1.2-.6V20h10V12l1.2.6a1.5 1.5 0 0 0 2-.8l1.1-2.7a2 2 0 0 0-.9-2.5Z" />,
  flag: (
    <>
      <path d="M4 22V4" />
      <path d="M4 4h13l-2 4 2 4H4" />
    </>
  ),
  mail: (
    <>
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="m22 7-10 6L2 7" />
    </>
  ),
  send: <path d="m22 2-7 20-4-9-9-4Z M22 2 11 13" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.09a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.09a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1Z" />
    </>
  ),
  shield: (
    <>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  bell: (
    <>
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </>
  ),
  chart: (
    <>
      <path d="M3 3v18h18" />
      <path d="m7 16 4-5 4 3 5-7" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  logout: (
    <>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 17 5-5-5-5M21 12H9" />
    </>
  ),
  download: (
    <>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="m7 10 5 5 5-5M12 15V3" />
    </>
  ),
  check: <path d="m5 12 5 5L20 7" />,
  alert: (
    <>
      <path d="m21.7 18-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3Z" />
      <path d="M12 9v4M12 17h.01" />
    </>
  ),
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  home: (
    <>
      <path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
      <path d="M9 22V12h6v10" />
    </>
  ),
  bike: (
    <>
      <circle cx="5.5" cy="17.5" r="3.5" />
      <circle cx="18.5" cy="17.5" r="3.5" />
      <path d="M15 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2ZM12 17.5V14l-3-3 4-3 2 3h2" />
    </>
  ),
  upload: (
    <>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="m17 8-5-5-5 5M12 3v12" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.3-4.3" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  bookmark: <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2Z" />,
  trash: (
    <>
      <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
      <path d="M10 11v6M14 11v6" />
    </>
  ),
  edit: (
    <>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </>
  ),
};

export function Icon({ name, className }: { name: keyof typeof ICONS | string; className?: string }) {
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
      className={cn("h-4 w-4 shrink-0", className)}
    >
      {ICONS[name] || ICONS.arrow}
    </svg>
  );
}

export function Markdown({ content, className }: { content: any; className?: string }) {
  const html = renderMarkdownSafe(content);
  return <div className={cn("prose-pb", className)} dangerouslySetInnerHTML={{ __html: html }} />;
}

// import locale per evitare dipendenze circolari nei componenti server
import { renderMarkdown as renderMarkdownSafe } from "@/lib/utils";

export function BrandMark({ light = false }: { light?: boolean }) {
  const fg = light ? "#0a0a0a" : "#ffffff";
  const accent = light ? "#00d4ff" : "#00d4ff";
  const textColor = light ? "text-nero" : "text-bianco";
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg viewBox="0 0 44 44" aria-hidden="true" className="h-9 w-9 shrink-0">
        <defs>
          <linearGradient id="skullGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#b9c4cf" />
          </linearGradient>
        </defs>
        {/* Pirate Pantani skull: bandana + skull + crossed handlebars */}
        <g transform="translate(2 2)">
          {/* Bandana / cycling cap */}
          <path d="M24 6C24 4 20 2 14 2C8 2 4 4 4 6L2 14L4 24C4 26 6 28 8 28C10 28 12 26 12 24L12 16C12 14 14 12 16 12C18 12 20 14 20 16L20 24C20 26 22 28 24 28C26 28 28 26 28 24L30 14L32 6C32 4 28 2 24 6Z" fill="none" stroke={fg} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M8 20C6 20 4 22 4 24C4 26 6 28 8 28" fill="none" stroke={accent} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M28 20C30 20 32 22 32 24C32 26 30 28 28 28" fill="none" stroke={accent} strokeWidth="2.2" strokeLinecap="round" />
          {/* Skull */}
          <ellipse cx="16" cy="13" rx="10" ry="8" fill="none" stroke={fg} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="13" cy="11" r="1.4" fill={fg} />
          <circle cx="19" cy="11" r="1.4" fill={fg} />
          <path d="M13 15Q16 17 19 15" fill="none" stroke={fg} strokeWidth="1.8" strokeLinecap="round" />
          {/* Crossed handlebars behind skull */}
          <path d="M6 26L26 6" fill="none" stroke={fg} strokeWidth="1.6" opacity="0.5" />
          <path d="M26 26L6 6" fill="none" stroke={fg} strokeWidth="1.6" opacity="0.5" />
        </g>
        {/* PB monogram EF style: solid connected letters, no cuts */}
        <path d="M28 34H24V28C24 26 26 24 28 24C30 24 32 26 32 28V34H36V30C36 28 34 26 32 26C30 26 28 28 28 30V34Z" fill="none" stroke={fg} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M32 34H28C26 34 24 32 24 30C24 28 26 26 28 26H32V34Z" fill="none" stroke={fg} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="leading-none">
        <span className={cn("block font-display text-[23px] font-extrabold uppercase leading-[0.85] tracking-tight", textColor)}>
          Pedale
        </span>
        <span className={cn("block font-display text-[23px] font-extrabold uppercase leading-[0.85] tracking-tight text-cyano")}>
          Bellariese
        </span>
      </span>
    </span>
  );
}

