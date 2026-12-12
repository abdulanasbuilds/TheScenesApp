import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import * as DropdownPrimitive from "@radix-ui/react-dropdown-menu";
import { ArrowUpRight, Check, ChevronDown, Clock, Sparkles, X } from "lucide-react";
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import type {
  SetupStep,
  StateAction,
  StateTone,
  StateType,
} from "@/components/feedback/state-view";
import { StateView } from "@/components/feedback/state-view";
import { cn, hashHue, initials } from "@/lib/utils";

/* ------------------------------------------------------------------ buttons */

type Variant = "primary" | "secondary" | "ghost" | "dark" | "clay" | "danger" | "soft";
type Size = "sm" | "md" | "lg" | "icon";

const variants: Record<Variant, string> = {
  primary:
    "bg-indigo-700 text-white hover:bg-indigo-800 active:bg-indigo-900 shadow-[0_1px_2px_rgba(15,23,42,0.12)]",
  secondary:
    "bg-white text-slate-800 border border-slate-300 hover:border-slate-400 hover:bg-slate-50",
  ghost: "bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900",
  dark: "bg-slate-900 text-white hover:bg-slate-800",
  clay: "bg-clay-600 text-white hover:bg-clay-700",
  danger: "bg-red-600 text-white hover:bg-red-700",
  soft: "bg-indigo-50 text-indigo-800 hover:bg-indigo-100",
};

const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-[13px] gap-1.5",
  md: "h-10 px-4 text-sm gap-2",
  lg: "h-12 px-6 text-[15px] gap-2",
  icon: "h-9 w-9",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", className?: string) {
  return cn(
    "inline-flex select-none items-center justify-center rounded-full font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50",
    variants[variant],
    sizes[size],
    className,
  );
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return (
    <button className={buttonClass(variant, size, className)} {...props}>
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------- surfaces */

export function Card({
  children,
  className,
  as: Tag = "div",
}: {
  children: ReactNode;
  className?: string;
  as?: "div" | "article" | "section" | "li";
}) {
  return (
    <Tag className={cn("rounded-xl border border-slate-200 bg-white", className)}>{children}</Tag>
  );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p
      className={cn(
        "text-[11px] font-semibold tracking-[0.16em] text-indigo-700 uppercase",
        className,
      )}
    >
      {children}
    </p>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  action,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-end justify-between gap-4", className)}>
      <div className="max-w-2xl">
        {eyebrow ? <Eyebrow className="mb-2">{eyebrow}</Eyebrow> : null}
        <h2 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
          {title}
        </h2>
        {description ? (
          <p className="mt-2 text-sm leading-relaxed text-slate-600">{description}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}

/**
 * Borderless numbered list for feature or value-prop sections.
 *
 * Replaces icon-box cards: each item is separated by a hairline rule with generous padding, and the
 * visual anchor is a typographic index rather than a tinted icon badge.
 */
export function NumberedList({
  items,
  className,
}: {
  items: readonly { title: string; detail?: ReactNode }[];
  className?: string;
}) {
  return (
    <ol className={cn("border-t border-slate-200", className)}>
      {items.map((item, index) => (
        <li
          key={item.title}
          className="grid grid-cols-[2.5rem_1fr] gap-4 border-b border-slate-200 py-6 sm:grid-cols-[3rem_1fr] sm:gap-6 sm:py-8"
        >
          <span className="font-mono text-xs font-semibold text-slate-400 tabular-nums">
            {String(index + 1).padStart(2, "0")}
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-base font-bold tracking-tight text-slate-900 sm:text-lg">
              {item.title}
            </h3>
            {item.detail ? (
              <p className="mt-1.5 text-sm leading-6 text-slate-600">{item.detail}</p>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

/**
 * Asymmetric editorial split: a narrow headline column beside a wider content column. On mobile the
 * two columns stack into a single column.
 */
export function EditorialSplit({
  aside,
  children,
  className,
  sticky = false,
}: {
  aside: ReactNode;
  children: ReactNode;
  className?: string;
  sticky?: boolean;
}) {
  return (
    <div className={cn("grid gap-8 lg:grid-cols-[0.42fr_0.58fr] lg:gap-16", className)}>
      <div className={cn("min-w-0", sticky && "lg:sticky lg:top-24 lg:self-start")}>{aside}</div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Badge({
  children,
  tone = "slate",
  className,
}: {
  children: ReactNode;
  tone?: "slate" | "indigo" | "green" | "amber" | "clay" | "outline";
  className?: string;
}) {
  const tones = {
    slate: "bg-slate-100 text-slate-700",
    indigo: "bg-indigo-600 text-white",
    green: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200",
    amber: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
    clay: "bg-clay-50 text-clay-700 ring-1 ring-clay-200",
    outline: "border border-slate-300 bg-white text-slate-600",
  } as const;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/**
 * Canonical "not available yet" marker. Use it on any control, tab or card that looks
 * interactive but has no working backend behind it, so the interface never implies a
 * capability the product does not have yet.
 */
export function ComingSoonBadge({
  children = "Coming soon",
  title,
  className,
}: {
  children?: ReactNode;
  /** Optional tooltip for a longer, plain-language explanation. */
  title?: string;
  className?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600",
        className,
      )}
    >
      <Clock className="h-3 w-3" aria-hidden="true" />
      {children}
    </span>
  );
}

/** Backwards-compatible alias. New code should use ComingSoonBadge. */
export const ComingSoon = ComingSoonBadge;

/**
 * Consistent teaser for a feature that is visible but not operational. It explains what is
 * missing, states plainly that nothing was changed, and offers a real way to register interest
 * through the founder feedback channel instead of leaving a dead button.
 */
export function FeatureTeaserModal({
  open,
  onOpenChange,
  feature,
  title,
  description,
  points,
  requestHref = "/help#feedback",
  requestLabel = "Request early access",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Short feature name, e.g. "Direct messaging". */
  feature: string;
  title: string;
  description?: string;
  points?: readonly string[];
  requestHref?: string;
  requestLabel?: string;
}) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      footer={
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <a href={requestHref} className={buttonClass("primary", "md")}>
            <Sparkles className="h-4 w-4" aria-hidden="true" /> {requestLabel}
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      }
    >
      <div className="space-y-4">
        <ComingSoonBadge>{feature} · Coming soon</ComingSoonBadge>
        {points?.length ? (
          <ul className="space-y-2 text-sm leading-6 text-slate-700">
            {points.map((point) => (
              <li key={point} className="flex gap-2">
                <span
                  aria-hidden="true"
                  className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500"
                />
                {point}
              </li>
            ))}
          </ul>
        ) : null}
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950">
          This feature is not connected yet, so nothing you do here changes your account. Requesting
          early access opens the founder feedback section on the Help page — choose “Idea or
          request”, mention this feature, and send it so the founder can reply.
        </p>
      </div>
    </Modal>
  );
}

export function Chip({
  active,
  children,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
        active
          ? "bg-indigo-600 text-white hover:bg-indigo-700"
          : "bg-slate-100 text-slate-700 hover:bg-slate-200",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/* ---------------------------------------------------------------------- forms */

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
  className,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label
        htmlFor={htmlFor}
        className="flex items-center gap-1 text-[13px] font-semibold text-slate-800"
      >
        {label}
        {required ? (
          <span className="text-clay-600" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} role="alert" className="text-xs font-medium text-red-600">
          {error}
        </p>
      ) : hint ? (
        <p id={`${htmlFor}-hint`} className="text-xs text-slate-500">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

const fieldBase =
  "w-full rounded-lg border bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-600/20 disabled:bg-slate-50";

export function Input({
  className,
  invalid,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return (
    <input
      className={cn(
        fieldBase,
        "h-10",
        invalid
          ? "border-red-400 focus:border-red-500 focus:ring-red-500/20"
          : "border-slate-300 focus:border-indigo-600",
        className,
      )}
      aria-invalid={invalid || undefined}
      {...props}
    />
  );
}

export function Textarea({
  className,
  invalid,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return (
    <textarea
      className={cn(
        fieldBase,
        "min-h-28 py-2.5 leading-relaxed",
        invalid
          ? "border-red-400 focus:border-red-500 focus:ring-red-500/20"
          : "border-slate-300 focus:border-indigo-600",
        className,
      )}
      aria-invalid={invalid || undefined}
      {...props}
    />
  );
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select
        className={cn(
          "h-10 w-full appearance-none rounded-lg border border-slate-300 bg-white pr-9 pl-3.5 text-sm font-medium text-slate-900 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 focus:outline-none",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400"
      />
    </div>
  );
}

export function Checkbox({
  id,
  checked,
  onChange,
  label,
  description,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
}) {
  return (
    <div className="flex gap-3">
      <button
        type="button"
        id={id}
        role="checkbox"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors",
          checked
            ? "border-indigo-700 bg-indigo-700 text-white"
            : "border-slate-300 bg-white hover:border-slate-400",
        )}
      >
        {checked ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
      </button>
      <label htmlFor={id} className="cursor-pointer text-sm leading-snug text-slate-700">
        <span className="font-medium text-slate-900">{label}</span>
        {description ? (
          <span className="mt-0.5 block text-xs text-slate-500">{description}</span>
        ) : null}
      </label>
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
  id,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  id: string;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div>
        <label htmlFor={id} className="text-sm font-semibold text-slate-900">
          {label}
        </label>
        {description ? (
          <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{description}</p>
        ) : null}
      </div>
      <SwitchPrimitive.Root
        id={id}
        checked={checked}
        onCheckedChange={onChange}
        className={cn(
          "relative h-6 w-11 shrink-0 rounded-full transition-colors",
          checked ? "bg-indigo-700" : "bg-slate-300",
        )}
      >
        <SwitchPrimitive.Thumb className="block h-5 w-5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[22px]" />
      </SwitchPrimitive.Root>
    </div>
  );
}

/* ------------------------------------------------------------------- feedback */

export function Progress({
  value,
  className,
  tone = "indigo",
  label,
}: {
  value: number;
  className?: string;
  tone?: "indigo" | "emerald" | "clay";
  label?: string;
}) {
  const tones = {
    indigo: "bg-indigo-600",
    emerald: "bg-emerald-600",
    clay: "bg-clay-600",
  } as const;
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? "Progress"}
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-slate-200", className)}
    >
      <div
        className={cn("h-full rounded-full transition-[width] duration-300", tones[tone])}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
  type = "empty",
  tone,
  secondaryAction,
  helperText,
  checklist,
  meta,
  compact,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
  /** State semantics; defaults to "empty" so existing call sites keep working. */
  type?: StateType;
  tone?: StateTone;
  secondaryAction?: StateAction;
  helperText?: string;
  checklist?: SetupStep[];
  meta?: ReactNode;
  compact?: boolean;
}) {
  // Delegates to the shared state system so every empty/loading/error/permission state
  // across the product uses one accessible, consistent presentation. See
  // `src/components/feedback/state-view.tsx`.
  return (
    <StateView
      type={type}
      tone={tone}
      icon={icon}
      title={title}
      description={description}
      action={action}
      secondaryAction={secondaryAction}
      helperText={helperText}
      checklist={checklist}
      meta={meta}
      compact={compact}
      className={className}
    />
  );
}

export function Stat({
  label,
  value,
  hint,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  className?: string;
}) {
  return (
    <div className={cn("rounded-xl border border-slate-200 bg-white p-4", className)}>
      <p className="text-[11px] font-semibold tracking-[0.12em] text-slate-500 uppercase">
        {label}
      </p>
      <p className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums">
        {value}
      </p>
      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-slate-200/80", className)} />;
}

/* --------------------------------------------------------------------- people */

export function Avatar({
  name,
  size = 36,
  online,
  className,
  src,
  hue: hueOverride,
}: {
  name: string;
  size?: number;
  online?: boolean;
  className?: string;
  src?: string;
  /** Optional generated tint, used by onboarding avatar choices. */
  hue?: number;
}) {
  const hue = hueOverride ?? hashHue(name);
  return (
    <span
      className={cn("relative inline-flex shrink-0", className)}
      style={{ width: size, height: size }}
    >
      {src ? (
        <img src={src} alt="" className="h-full w-full rounded-full object-cover" loading="lazy" />
      ) : (
        <span
          aria-hidden="true"
          className="flex h-full w-full items-center justify-center rounded-full font-semibold text-white ring-2 ring-white"
          style={{
            background: `linear-gradient(140deg, hsl(${hue} 46% 42%), hsl(${(hue + 38) % 360} 54% 30%))`,
            fontSize: Math.max(10, size * 0.34),
          }}
        >
          {initials(name)}
        </span>
      )}
      {online ? (
        <span className="absolute right-0 bottom-0 block h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
      ) : null}
      <span className="sr-only">{name}</span>
    </span>
  );
}

export function AvatarStack({ names, max = 4 }: { names: string[]; max?: number }) {
  const shown = names.slice(0, max);
  const rest = names.length - shown.length;
  return (
    <div className="flex items-center">
      {shown.map((name) => (
        <span key={name} className="-ml-2 first:ml-0">
          <Avatar name={name} size={28} />
        </span>
      ))}
      {rest > 0 ? (
        <span className="-ml-2 flex h-7 w-7 items-center justify-center rounded-full bg-slate-200 text-[10px] font-bold text-slate-600 ring-2 ring-white">
          +{rest}
        </span>
      ) : null}
    </div>
  );
}

/* ----------------------------------------------------------------- cover art */

/**
 * Stable 32-bit hash so a cover looks the same on every render and every request.
 */
function coverSeed(seed: string): number {
  let value = 0;
  for (let i = 0; i < seed.length; i += 1) value = (value * 31 + seed.charCodeAt(i)) >>> 0;
  return value;
}

/**
 * Generated cover for a course, community or product that has no uploaded image.
 *
 * Three flat poster compositions share one grid and one palette rule, so a classroom reads as a
 * set instead of a row of unrelated gradients. Colour comes from the record's accent hue; the
 * composition comes from the slug, which keeps the art stable across renders.
 */
export function CoverArt({
  seed,
  hue,
  className,
  label,
  rounded = "rounded-xl",
}: {
  seed: string;
  hue: number;
  className?: string;
  label?: string;
  rounded?: string;
}) {
  const hash = coverSeed(seed);
  const variant = hash % 3;
  const id = `cover-${hash}`;
  const accent = `hsl(${hue} 78% 64%)`;
  const accentSoft = `hsl(${hue} 62% 46%)`;
  const deep = `hsl(${hue} 46% 17%)`;
  const mid = `hsl(${hue} 44% 26%)`;

  return (
    <div
      role="img"
      aria-label={label ?? `Abstract cover art for ${seed}`}
      className={cn("relative overflow-hidden", rounded, className)}
      style={{ backgroundColor: mid }}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 400 260"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full"
      >
        <defs>
          <linearGradient id={`${id}-base`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={mid} />
            <stop offset="100%" stopColor={deep} />
          </linearGradient>
          <pattern id={`${id}-grid`} width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="white" strokeOpacity="0.07" />
          </pattern>
          <pattern id={`${id}-dots`} width="14" height="14" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1.5" fill="white" fillOpacity="0.22" />
          </pattern>
          <clipPath id={`${id}-clip`}>
            <rect width="400" height="260" />
          </clipPath>
        </defs>

        <rect width="400" height="260" fill={`url(#${id}-base)`} />

        <g clipPath={`url(#${id}-clip)`}>
          {variant === 0 ? (
            <>
              <rect width="400" height="260" fill={`url(#${id}-grid)`} />
              <path
                d="M 0 260 A 210 210 0 0 1 210 50 L 210 260 Z"
                fill={accentSoft}
                fillOpacity="0.9"
              />
              <circle cx="316" cy="70" r="88" fill="none" stroke={accent} strokeOpacity="0.5" />
              <circle cx="316" cy="70" r="56" fill="none" stroke={accent} strokeOpacity="0.7" />
              <circle cx="316" cy="70" r="22" fill={accent} fillOpacity="0.9" />
              <rect x="24" y="30" width="3" height="40" fill={accent} />
            </>
          ) : variant === 1 ? (
            <>
              <rect width="400" height="260" fill={`url(#${id}-grid)`} />
              <g transform="rotate(-24 200 130)">
                <rect x="-40" y="52" width="480" height="46" fill={accentSoft} fillOpacity="0.85" />
                <rect x="-40" y="118" width="480" height="10" fill={accent} fillOpacity="0.55" />
                <rect x="-40" y="146" width="480" height="3" fill="white" fillOpacity="0.25" />
              </g>
              <circle cx="70" cy="200" r="34" fill={accent} fillOpacity="0.9" />
              <rect
                x="330"
                y="180"
                width="46"
                height="46"
                fill="none"
                stroke="white"
                strokeOpacity="0.35"
              />
            </>
          ) : (
            <>
              <rect x="0" y="0" width="230" height="260" fill={`url(#${id}-dots)`} />
              <path
                d="M 400 260 A 190 190 0 0 1 210 70 L 210 260 Z"
                fill={accentSoft}
                fillOpacity="0.9"
              />
              <path
                d="M 400 260 A 120 120 0 0 1 280 140 L 280 260 Z"
                fill={accent}
                fillOpacity="0.55"
              />
              <path d="M 0 62 H 400" stroke="white" strokeOpacity="0.18" />
              <path d="M 0 74 H 400" stroke="white" strokeOpacity="0.08" />
            </>
          )}
        </g>
      </svg>
      {label ? (
        <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/45 via-black/20 to-transparent px-4 pt-10 pb-3 text-[11px] font-semibold tracking-wide text-white">
          {label}
        </span>
      ) : null}
    </div>
  );
}

/* --------------------------------------------------------------------- tabs */

export const Tabs = TabsPrimitive.Root;

export function TabsList({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <TabsPrimitive.List
      className={cn(
        "flex items-center gap-1 overflow-x-auto border-b border-slate-200 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        className,
      )}
    >
      {children}
    </TabsPrimitive.List>
  );
}

export function TabsTrigger({ value, children }: { value: string; children: ReactNode }) {
  return (
    <TabsPrimitive.Trigger
      value={value}
      className="relative shrink-0 px-3 py-2.5 text-sm font-semibold whitespace-nowrap text-slate-500 transition-colors hover:text-slate-900 data-[state=active]:text-slate-900 after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full after:bg-indigo-700 after:opacity-0 data-[state=active]:after:opacity-100"
    >
      {children}
    </TabsPrimitive.Trigger>
  );
}

export function TabsContent({
  value,
  children,
  className,
}: {
  value: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <TabsPrimitive.Content value={value} className={cn("focus-visible:outline-none", className)}>
      {children}
    </TabsPrimitive.Content>
  );
}

/* -------------------------------------------------------------------- dialog */

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  size?: "md" | "lg";
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[70] bg-slate-950/45 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in" />
        <DialogPrimitive.Content
          className={cn(
            "fixed top-1/2 left-1/2 z-[71] max-h-[90vh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6",
            size === "lg" ? "sm:max-w-2xl" : "sm:max-w-md",
          )}
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <DialogPrimitive.Title className="font-display text-lg font-extrabold tracking-tight text-slate-900">
                {title}
              </DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="mt-1 text-sm leading-relaxed text-slate-600">
                  {description}
                </DialogPrimitive.Description>
              ) : null}
            </div>
            <DialogPrimitive.Close
              className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close dialog"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>
          {children ? <div className="mt-4">{children}</div> : null}
          {footer ? <div className="mt-6 flex flex-wrap justify-end gap-2">{footer}</div> : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/* ------------------------------------------------------------------ dropdown */

export const Dropdown = DropdownPrimitive.Root;
export const DropdownTrigger = DropdownPrimitive.Trigger;

export function DropdownContent({
  children,
  align = "end",
  className,
}: {
  children: ReactNode;
  align?: "start" | "end";
  className?: string;
}) {
  return (
    <DropdownPrimitive.Portal>
      <DropdownPrimitive.Content
        align={align}
        sideOffset={6}
        className={cn(
          "z-[72] min-w-52 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg",
          className,
        )}
      >
        {children}
      </DropdownPrimitive.Content>
    </DropdownPrimitive.Portal>
  );
}

export function DropdownItem({
  children,
  onSelect,
  className,
}: {
  children: ReactNode;
  onSelect?: () => void;
  className?: string;
}) {
  return (
    <DropdownPrimitive.Item
      onSelect={onSelect}
      className={cn(
        "flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-slate-700 outline-none select-none data-[highlighted]:bg-slate-100 data-[highlighted]:text-slate-900",
        className,
      )}
    >
      {children}
    </DropdownPrimitive.Item>
  );
}

export function DropdownSeparator() {
  return <DropdownPrimitive.Separator className="my-1 h-px bg-slate-200" />;
}
