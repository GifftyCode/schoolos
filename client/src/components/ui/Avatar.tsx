import { useState } from "react";
import { cn } from "@/lib/cn";

const SIZES = { sm: "h-8 w-8 text-xs", md: "h-10 w-10 text-sm", lg: "h-14 w-14 text-lg" } as const;
const TONES = [
  "bg-accent-soft text-accent-strong",
  "bg-info-soft text-info",
  "bg-success-soft text-success",
  "bg-warning-soft text-warning",
  "bg-sunken text-fg-muted",
];

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

interface AvatarProps {
  name: string;
  src?: string;
  size?: keyof typeof SIZES;
  className?: string;
  /** Draw the initials with CSS, so they're decoration rather than text: the control around the avatar already has a proper name. */
  textless?: boolean;
}

export function Avatar({ name, src, size = "md", className, textless = false }: AvatarProps) {
  const [failed, setFailed] = useState(false);
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold",
        SIZES[size],
        !src || failed ? TONES[hash(name) % TONES.length] : "bg-sunken",
        className
      )}
      role="img"
      aria-label={name}
    >
      {src && !failed ? (
        <img src={src} alt="" className="h-full w-full object-cover" onError={() => setFailed(true)} />
      ) : (
        <span aria-hidden="true" data-initials={initials || "?"} className={textless ? "after:content-[attr(data-initials)]" : undefined}>{textless ? null : initials || "?"}</span>
      )}
    </span>
  );
}
