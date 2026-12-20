import { SECTION_EYEBROWS, TRUST } from "../content/site-content";
import { CONTENT_ICONS } from "./content-icons";
import { Section, SectionHeading } from "./section";

/**
 * What the way of working gives a customer, limited to things the product really does. Each point
 * is a card with a gradient edge and its icon drawn again, large and faint, as a watermark.
 */
export function TrustPoints() {
  return (
    <Section tone="page" headingId="trust-heading">
      <SectionHeading
        id="trust-heading"
        eyebrow={SECTION_EYEBROWS.trust}
        title={TRUST.title}
        description={TRUST.intro}
      />
      <ul className="grid gap-6 lg:grid-cols-3">
        {TRUST.points.map((point) => {
          const Icon = CONTENT_ICONS[point.icon];
          return (
            <li
              key={point.id}
              className="group relative isolate flex flex-col gap-3 overflow-hidden rounded-2xl border border-border bg-surface p-7 shadow-sm transition-[box-shadow,transform] duration-150 ease-standard hover:-translate-y-1 hover:shadow-lg"
            >
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-1 bg-linear-to-r from-accent-fill via-accent to-brand"
              />
              <Icon
                aria-hidden="true"
                className="pointer-events-none absolute -right-6 -bottom-6 -z-10 size-32 text-accent-soft/80 transition-transform duration-300 ease-standard group-hover:-rotate-6"
              />
              <span className="mb-2 flex size-12 items-center justify-center rounded-xl bg-linear-to-br from-accent to-brand text-surface shadow-md">
                <Icon aria-hidden="true" className="size-6" />
              </span>
              <h3 className="font-display text-xl font-semibold text-ink">{point.title}</h3>
              <p className="text-pretty text-base text-ink-secondary">{point.description}</p>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
