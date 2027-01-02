import { SOCIAL_PLATFORMS, officialSocialUrl, type SocialPlatform } from "@/lib/social-follow";
import { cn } from "@/lib/utils";

export function SocialIcon({ platform, className = "h-4 w-4" }: { platform: SocialPlatform; className?: string }) {
  if (platform === "facebook") {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
        <path d="M13.5 21v-7h2.4l.4-3h-2.8V9.1c0-.9.3-1.5 1.6-1.5h1.3V4.9c-.3 0-1.1-.1-2-.1-2 0-3.4 1.2-3.4 3.5V11H8.5v3H11v7h2.5Z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" className={className}>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.2" cy="6.8" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function SocialFollowButtons({
  facebook,
  instagram,
  variant = "dark",
  compact = false,
  className,
}: {
  facebook?: string;
  instagram?: string;
  variant?: "dark" | "light" | "outline";
  compact?: boolean;
  className?: string;
}) {
  const configured = { facebook, instagram };
  return (
    <div className={cn("flex flex-wrap gap-2", className)} aria-label="Segui Pedale Bellariese sui social">
      {SOCIAL_PLATFORMS.map((platform) => (
        <a
          key={platform.id}
          href={officialSocialUrl(platform.id, configured[platform.id])}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${platform.actionLabel} Pedale Bellariese (si apre in una nuova scheda)`}
          className={cn(
            "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyano focus-visible:ring-offset-2",
            variant === "dark" && "bg-nero text-paper hover:bg-cyano-dark",
            variant === "light" && "border border-paper/25 bg-white/10 text-paper hover:bg-paper hover:text-nero",
            variant === "outline" && "border border-nero/20 bg-white/70 text-nero hover:border-cyano-dark hover:text-cyano-dark",
            compact && "min-h-10 px-3 py-1.5 text-xs",
          )}
        >
          <SocialIcon platform={platform.id} />
          <span>{compact ? platform.label : platform.actionLabel}</span>
        </a>
      ))}
    </div>
  );
}

export function SocialFollowIconLinks({ facebook, instagram }: { facebook?: string; instagram?: string }) {
  const configured = { facebook, instagram };
  return (
    <div className="hidden items-center gap-1 md:flex" aria-label="Segui Pedale Bellariese sui social">
      {SOCIAL_PLATFORMS.map((platform) => (
        <a
          key={platform.id}
          href={officialSocialUrl(platform.id, configured[platform.id])}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${platform.actionLabel} Pedale Bellariese (si apre in una nuova scheda)`}
          title={platform.actionLabel}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 text-paper/90 transition-colors hover:border-cyano hover:text-cyano focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyano"
        >
          <SocialIcon platform={platform.id} className="h-[18px] w-[18px]" />
        </a>
      ))}
    </div>
  );
}
