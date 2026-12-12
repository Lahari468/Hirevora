import { cn } from "../../lib/cn.js";

export interface HirevoraLogoProps {
  variant?: "full" | "mark" | "compact";
  tone?: "color" | "reversed" | "mono";
  className?: string;
}
function Mark({ size, tone }: { size: number; tone: "color" | "reversed" | "mono" }): JSX.Element {
  const white = tone === "mono" ? "#F7F4EC" : "#FFFFFF";
  const teal = tone === "mono" ? white : "#55B7AF";
  const gold = tone === "mono" ? white : "#D6A85F";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Hirevora"
    >
      <rect width="40" height="40" rx="10" fill="#243B53" />
      <path
        d="M9 29V11L20 22"
        stroke={white}
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M20 22L31 11V29"
        stroke={teal}
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="31.5" cy="7.5" r="2.5" fill={gold} />
    </svg>
  );
}

export function HirevoraLogo({
  variant = "full",
  tone = "color",
  className,
}: HirevoraLogoProps): JSX.Element {
  const size = variant === "compact" ? 24 : 32;
  const textColor = tone === "reversed" ? "text-white" : "text-navy-900";

  if (variant === "mark" || variant === "compact") {
    return (
      <span className={cn("inline-flex shrink-0", className)}>
        <Mark size={size} tone={tone} />
      </span>
    );
  }

  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <Mark size={size} tone={tone} />
      <span className={cn("font-display text-lg font-bold tracking-tight", textColor)}>
        Hirevora
      </span>
    </span>
  );
}

export default HirevoraLogo;
