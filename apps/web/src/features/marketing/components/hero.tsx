import { House, ListChecks } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button-variants";
import { HOME_HERO_PHOTO } from "@/features/catalogue/lib/bundled-assets";

import { HERO } from "../content/site-content";
import { CONTENT_ICONS } from "./content-icons";
import { HeroExample } from "./hero-example";
import { RequestServiceLink } from "./request-service-link";

/** The headline with its highlighted phrase drawn in the brand gradient over a hand-drawn underline. */
function Headline() {
  const start = HERO.headline.indexOf(HERO.headlineHighlight);
  if (start < 0) return <>{HERO.headline}</>;
  const before = HERO.headline.slice(0, start);
  const after = HERO.headline.slice(start + HERO.headlineHighlight.length);

  return (
    <>
      {before}
      <span className="relative inline">
        <span className="bg-linear-to-r from-brand via-accent to-brand bg-clip-text text-transparent forced-colors:bg-none forced-colors:text-current">
          {HERO.headlineHighlight}
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 300 12"
          preserveAspectRatio="none"
          className="absolute -bottom-2 right-0 h-3 w-2/3 text-accent-fill/70"
        >
          <path
            d="M2 9.5C60 3.5 140 1.5 298 6"
            fill="none"
            stroke="currentColor"
            strokeWidth="4"
            strokeLinecap="round"
          />
        </svg>
      </span>
      {after}
    </>
  );
}

/**
 * The homepage's first screen: what the business offers, the two next steps, a photograph of a
 * home, and an example of what the customer's account shows laid over it. On a phone the example
 * card follows the photograph and overlaps its lower edge; from `lg` it sits over the photograph's
 * lower left corner. Soft glows, a faded dot grid and a tilted panel behind the photograph are
 * decoration only (`aria-hidden`); the glows drift slowly unless reduced motion is preferred.
 */
export function Hero() {
  const Shield = CONTENT_ICONS["shield-check"];

  return (
    <section
      aria-labelledby="hero-heading"
      className="relative isolate overflow-hidden border-b border-border bg-surface"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-0 bg-dot-grid [mask-image:radial-gradient(ellipse_60%_70%_at_75%_35%,black,transparent)]" />
        <div className="absolute -top-40 -right-24 size-[34rem] rounded-full bg-accent-fill/15 blur-3xl motion-safe:animate-drift" />
        <div className="absolute -bottom-48 -left-32 size-[30rem] rounded-full bg-brand-soft blur-3xl motion-safe:animate-drift motion-safe:[animation-delay:-9s]" />
      </div>

      <div className="mx-auto grid w-full max-w-7xl gap-12 px-4 py-14 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:items-center lg:gap-16 lg:px-8 lg:py-24">
        <div className="flex flex-col items-start gap-6">
          <p className="inline-flex items-center gap-2 rounded-full border border-accent-fill/40 bg-surface/80 py-1 pr-4 pl-1 text-sm font-medium text-accent shadow-sm backdrop-blur">
            <span className="flex size-6 items-center justify-center rounded-full bg-accent-soft">
              <House aria-hidden="true" className="size-3.5" />
            </span>
            {HERO.eyebrow}
          </p>
          <h1
            id="hero-heading"
            className="font-display text-3xl font-semibold text-balance text-ink sm:text-4xl lg:text-5xl"
          >
            <Headline />
          </h1>
          <p className="max-w-xl text-pretty text-lg text-ink-secondary">{HERO.lead}</p>
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <RequestServiceLink
              size="lg"
              className="shadow-md transition-[background-color,box-shadow,transform] hover:-translate-y-0.5 hover:shadow-lg"
            >
              {HERO.primaryCta}
            </RequestServiceLink>
            <Link
              href="/services"
              className={buttonVariants({
                variant: "outline",
                size: "lg",
                className: "bg-surface/80",
              })}
            >
              {HERO.secondaryCta}
            </Link>
          </div>
          <div className="flex flex-col gap-1.5 text-sm text-ink-secondary">
            <p className="flex items-center gap-2 font-medium text-ink">
              <Shield aria-hidden="true" className="size-5 shrink-0 text-accent" />
              {HERO.assurance}
            </p>
            <p className="pl-7">{HERO.accountHint}</p>
          </div>
        </div>

        <div className="relative lg:mb-10 lg:ml-6">
          <div
            aria-hidden="true"
            className="absolute inset-0 hidden translate-x-5 -translate-y-5 rotate-3 rounded-2xl bg-linear-to-br from-accent-fill/50 via-accent/30 to-brand/40 sm:block"
          />
          <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-brand-soft shadow-lg ring-1 ring-border">
            <Image
              src={HOME_HERO_PHOTO.src}
              alt=""
              fill
              loading="eager"
              fetchPriority="high"
              sizes="(min-width: 1280px) 560px, (min-width: 1024px) 45vw, 100vw"
              className="object-cover"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-linear-to-t from-brand-deep/30 via-transparent to-transparent"
            />
            <p className="absolute top-4 right-4 flex items-center gap-2 rounded-full bg-surface/90 px-3 py-1.5 text-sm font-medium text-ink shadow-md backdrop-blur">
              <ListChecks aria-hidden="true" className="size-4 text-accent" />
              {HERO.photoChip}
            </p>
          </div>
          <div className="relative z-10 -mt-14 px-3 sm:mx-auto sm:max-w-md sm:px-0 lg:absolute lg:-bottom-10 lg:-left-12 lg:mx-0 lg:mt-0 lg:w-80">
            <HeroExample />
          </div>
        </div>
      </div>
    </section>
  );
}
