import { MessageCircleQuestion, Plus } from "lucide-react";

import { isDemoMode } from "@/lib/demo-mode";

import { FAQ, FAQ_CONTACT_PROMPT, faqEntriesFor, SECTION_EYEBROWS } from "../content/site-content";
import { Section, SectionEyebrow } from "./section";

/**
 * Frequently asked questions, answered from how the workflow and the policies really work. Native
 * `<details>` elements: keyboard and screen-reader support come with the browser, and it needs no
 * client JavaScript. An open question is outlined in the accent colour.
 */
export function Faq() {
  const entries = faqEntriesFor(isDemoMode());

  return (
    <Section id="faq" tone="surface" headingId="faq-heading">
      <div className="grid gap-8 lg:grid-cols-[1fr_2fr] lg:gap-14">
        <div className="lg:sticky lg:top-6 lg:self-start">
          <SectionEyebrow>{SECTION_EYEBROWS.faq}</SectionEyebrow>
          <h2
            id="faq-heading"
            className="font-display text-3xl font-semibold text-balance text-ink"
          >
            {FAQ.title}
          </h2>
          <p className="mt-3 text-pretty text-lg text-ink-secondary">{FAQ.intro}</p>
          <div className="mt-8 hidden flex-col gap-2 rounded-2xl bg-linear-to-br from-brand-soft to-accent-soft p-6 lg:flex">
            <MessageCircleQuestion aria-hidden="true" className="mb-1 size-7 text-accent" />
            <p className="font-semibold text-ink">{FAQ_CONTACT_PROMPT.title}</p>
            <p className="text-sm text-ink-secondary">{FAQ_CONTACT_PROMPT.description}</p>
            <a
              href="#contact"
              className="mt-1 self-start rounded-sm text-sm font-medium text-brand underline underline-offset-4 hover:text-brand-hover"
            >
              {FAQ_CONTACT_PROMPT.linkLabel}
            </a>
          </div>
        </div>
        <div className="flex flex-col gap-3">
          {entries.map((entry) => (
            <details
              key={entry.id}
              className="group rounded-xl border border-border bg-page transition-[background-color,border-color,box-shadow] duration-150 ease-standard hover:border-border-strong/40 open:border-accent-fill/60 open:bg-surface open:shadow-md"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-xl p-5 text-left text-base font-semibold text-ink [&::-webkit-details-marker]:hidden">
                {entry.question}
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface text-ink-secondary shadow-sm transition-[background-color,color,transform] duration-150 ease-standard group-open:rotate-45 group-open:bg-accent group-open:text-surface">
                  <Plus aria-hidden="true" className="size-4" />
                </span>
              </summary>
              <div className="flex flex-col gap-3 px-5 pb-5 text-base text-ink-secondary">
                {entry.answer.map((paragraph) => (
                  <p key={paragraph} className="text-pretty">
                    {paragraph}
                  </p>
                ))}
              </div>
            </details>
          ))}
        </div>
      </div>
    </Section>
  );
}
