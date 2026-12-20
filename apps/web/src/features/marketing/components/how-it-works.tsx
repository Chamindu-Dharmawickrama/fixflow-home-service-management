import { HOW_IT_WORKS, SECTION_EYEBROWS } from "../content/site-content";
import { CONTENT_ICONS } from "./content-icons";
import { Section, SectionHeading } from "./section";

/**
 * The four stages of the real workflow, described as it works (request, quotation, visit, invoice),
 * on the deep brand band. A glowing line joins the step cards from `lg`; it, the dot grid and the
 * glow are decoration only.
 */
export function HowItWorks() {
  return (
    <Section
      id="how-it-works"
      tone="deep"
      headingId="how-it-works-heading"
      className="relative isolate overflow-hidden"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-0 bg-dot-grid-on-dark [mask-image:linear-gradient(to_bottom,black,transparent_85%)]" />
        <div className="absolute -top-32 left-1/3 size-[30rem] rounded-full bg-accent/30 blur-3xl motion-safe:animate-drift" />
      </div>

      <SectionHeading
        id="how-it-works-heading"
        eyebrow={SECTION_EYEBROWS.howItWorks}
        title={HOW_IT_WORKS.title}
        description={HOW_IT_WORKS.intro}
        onBrand
      />
      <div className="relative">
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-13 hidden h-0.5 bg-linear-to-r from-accent-fill/0 via-accent-fill/70 to-accent-fill/0 lg:block"
        />
        <ol className="relative grid gap-6 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
          {HOW_IT_WORKS.steps.map((step, index) => {
            const Icon = CONTENT_ICONS[step.icon];
            return (
              <li
                key={step.id}
                className="group flex flex-col gap-4 rounded-2xl border border-nav-border bg-nav-hover p-6 shadow-lg transition-[border-color,transform] duration-150 ease-standard hover:-translate-y-1 hover:border-accent/70"
              >
                <div className="flex items-center justify-between">
                  <span className="flex size-14 items-center justify-center rounded-full bg-linear-to-br from-accent-fill to-accent text-surface shadow-lg ring-4 ring-brand-deep">
                    <Icon aria-hidden="true" className="size-6" />
                  </span>
                  <span
                    aria-hidden="true"
                    className="font-display text-4xl font-semibold text-nav-muted tabular-nums transition-colors duration-150 group-hover:text-accent-fill"
                  >
                    {String(index + 1).padStart(2, "0")}
                  </span>
                </div>
                <h3 className="font-display text-xl font-semibold text-surface">
                  <span className="sr-only">Step {index + 1}: </span>
                  {step.title}
                </h3>
                <p className="text-pretty text-base text-nav-text">{step.description}</p>
              </li>
            );
          })}
        </ol>
      </div>
    </Section>
  );
}
