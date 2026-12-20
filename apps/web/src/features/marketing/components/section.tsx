import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils";

export type SectionTone = "page" | "surface" | "brand" | "deep";

const TONES: Record<SectionTone, string> = {
  page: "bg-page",
  surface: "bg-surface",
  brand: "bg-brand text-surface",
  deep: "border-nav-border bg-brand-deep text-surface",
};

export interface SectionProps extends Omit<ComponentProps<"section">, "title"> {
  tone?: SectionTone;
  /** The heading's id; the section is labelled by it, so it is a named landmark for screen readers. */
  headingId: string;
}

/**
 * A full-width band of the marketing pages: the background runs edge to edge and the content sits
 * in the 7xl column used by the header and footer, with the same vertical rhythm on every band.
 * The inner column is not positioned, so an absolutely positioned decorative child is placed
 * against the band itself (give the band `relative isolate overflow-hidden`).
 */
export function Section({ tone = "page", headingId, className, children, ...props }: SectionProps) {
  return (
    <section
      aria-labelledby={headingId}
      data-surface={tone === "deep" || tone === "brand" ? "dark" : undefined}
      className={cn("scroll-mt-20 border-b border-border", TONES[tone], className)}
      {...props}
    >
      <div className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">{children}</div>
    </section>
  );
}

export interface SectionEyebrowProps {
  children: ReactNode;
  onBrand?: boolean | undefined;
  className?: string | undefined;
}

/** The small label above a marketing heading: a short rule and an uppercase word in the accent colour. */
export function SectionEyebrow({ children, onBrand, className }: SectionEyebrowProps) {
  return (
    <p
      className={cn(
        "mb-3 flex items-center gap-3 text-sm font-semibold uppercase tracking-wide",
        onBrand ? "text-accent-fill" : "text-accent",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "h-0.5 w-8 rounded-full bg-linear-to-r",
          onBrand ? "from-accent-fill to-accent-fill/0" : "from-accent to-accent-fill",
        )}
      />
      {children}
    </p>
  );
}

export interface SectionHeadingProps {
  id: string;
  title: string;
  description?: ReactNode;
  /** A short label shown above the title. */
  eyebrow?: string | undefined;
  /** A link or button aligned to the right of the heading from `sm`. */
  action?: ReactNode;
  /** The band is on the brand colour, so the text is light. */
  onBrand?: boolean;
  className?: string | undefined;
}

export function SectionHeading({
  id,
  title,
  description,
  eyebrow,
  action,
  onBrand,
  className,
}: SectionHeadingProps) {
  return (
    <div
      className={cn(
        "mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between lg:mb-10",
        className,
      )}
    >
      <div className="max-w-2xl">
        {eyebrow ? <SectionEyebrow onBrand={onBrand}>{eyebrow}</SectionEyebrow> : null}
        <h2
          id={id}
          className={cn(
            "font-display text-3xl font-semibold text-balance",
            onBrand ? "text-surface" : "text-ink",
          )}
        >
          {title}
        </h2>
        {description ? (
          <p
            className={cn(
              "mt-3 text-pretty text-lg",
              onBrand ? "text-nav-text" : "text-ink-secondary",
            )}
          >
            {description}
          </p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
