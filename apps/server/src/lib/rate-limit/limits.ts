import type { RateLimitRule } from "./types.js";

/**
 * Every named rate limit, in one place. Later tasks add their limits here (request submission,
 * quotation decisions, ...) and attach them with `rateLimitByName`.
 */
export const RATE_LIMITS = {
  /** Generous per-IP ceiling for the whole API, to blunt scripted abuse. */
  global: { limit: 300, windowSeconds: 60 },

  // Authentication (T05, D-12, D-51). Counted per IP unless the comment says otherwise.
  /** Every sign-in attempt from one IP. */
  login: { limit: 20, windowSeconds: 60 },
  /** FAILED sign-ins per IP + email address; checked with `peek` before the password is tried. */
  loginFailures: { limit: 5, windowSeconds: 15 * 60 },
  register: { limit: 5, windowSeconds: 60 * 60 },
  google: { limit: 10, windowSeconds: 60 },
  /** Reset requests per email address (counted whether or not the account exists). */
  forgotEmail: { limit: 3, windowSeconds: 60 * 60 },
  forgotIp: { limit: 10, windowSeconds: 60 * 60 },
  reset: { limit: 10, windowSeconds: 60 * 60 },
  /** Password changes per signed-in user. */
  passwordChange: { limit: 10, windowSeconds: 60 * 60 },
  logout: { limit: 30, windowSeconds: 60 },

  // Notifications (T06). Counted per signed-in user. The bell asks for the count once a minute per
  // open tab, so the read limit leaves room for several tabs and for opening the list.
  notificationsRead: { limit: 120, windowSeconds: 60 },
  notificationsWrite: { limit: 60, windowSeconds: 60 },

  // Business configuration (T07). Counted per signed-in admin: a person editing a form never gets
  // near it, a script or a stolen session does.
  adminWrite: { limit: 60, windowSeconds: 60 },

  // Customer profile and addresses (T10). Counted per signed-in customer; saving a form is one
  // request, so only a script or a stolen session comes near it.
  customerWrite: { limit: 30, windowSeconds: 60 },

  // The technician area (T28, D-120). Counted per signed-in technician: starting, completing and
  // writing updates on their own jobs is a few requests an hour, so only a script comes near it.
  technicianWrite: { limit: 30, windowSeconds: 60 },

  // Service requests (T11). Counted per signed-in customer, and a repeated submission counts too:
  // ten requests an hour is far more than a household makes and little enough to stop a script
  // from filling the business's queue.
  requestSubmit: { limit: 10, windowSeconds: 60 * 60 },

  // Quotation decisions (T15). Counted per signed-in customer, accept and decline together and a
  // refused answer too: a customer answers a handful of quotations, never twenty in an hour.
  quotationDecision: { limit: 20, windowSeconds: 60 * 60 },

  // Invoice PDFs (T22). Counted per signed-in user. A PDF is built on the server on every request, so
  // this keeps a script from using its memory and time; a person downloads a handful an hour.
  invoicePdf: { limit: 30, windowSeconds: 60 * 60 },

  // CSV exports (T23). Counted per signed-in admin. An export reads a whole list from the database, so
  // this keeps a script from asking for one over and over; a person downloads a file now and then.
  adminExport: { limit: 10, windowSeconds: 60 },

  // The public demo (T24, D-09). Both apply only while DEMO_MODE is on.
  // Writes (POST, PATCH, PUT, DELETE) made by a session of one of the shared demo accounts, counted per
  // account and IP address: the published credentials let anyone in, so this keeps one visitor or one
  // script from filling the demo with data between resets. Browsing is not limited.
  demoWrite: { limit: 60, windowSeconds: 10 * 60 },
  // New local accounts per IP address, on top of `register`: open sign-up stays open, but a script cannot
  // fill the demo database with accounts.
  demoRegister: { limit: 3, windowSeconds: 60 * 60 },
} as const satisfies Record<string, RateLimitRule>;

export type RateLimitName = keyof typeof RATE_LIMITS;

/** The limits actually in force: {@link RATE_LIMITS} after the multiplier and overrides. */
export type RateLimitTable = Readonly<Record<RateLimitName, RateLimitRule>>;

export interface ResolveRateLimitsOptions {
  /** Scales every limit (the window is unchanged). Test and E2E environments raise it. */
  multiplier?: number;
  /** Explicit rules that replace a named limit outright (the multiplier is not applied). */
  overrides?: Partial<Record<RateLimitName, RateLimitRule>>;
}

export function resolveRateLimits(options: ResolveRateLimitsOptions = {}): RateLimitTable {
  const { multiplier = 1, overrides = {} } = options;
  const names = Object.keys(RATE_LIMITS) as RateLimitName[];

  const table = {} as Record<RateLimitName, RateLimitRule>;
  for (const name of names) {
    const base = RATE_LIMITS[name];
    table[name] = overrides[name] ?? {
      limit: Math.max(1, Math.ceil(base.limit * multiplier)),
      windowSeconds: base.windowSeconds,
    };
  }
  return Object.freeze(table);
}
