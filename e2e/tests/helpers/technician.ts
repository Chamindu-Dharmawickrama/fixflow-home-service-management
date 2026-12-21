import { type Browser, expect, type Page } from "@playwright/test";

import { loginAs } from "../../support/auth.js";
import { expectHydrated, NAVIGATION_TIMEOUT, useViewport } from "./layout.js";

/**
 * Steps of the technician area (T28, D-120), each something a technician does or sees. The
 * technician signs in through the real form and works the job on their own pages.
 */

/** A browser of the technician's own, signed in and on their job list. */
export async function technicianPage(
  browser: Browser,
  signIn: { email: string; password: string },
  width = 1440,
): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await useViewport(page, width);
  expect(await loginAs(page, signIn)).toBe("/technician");
  return { page, close: () => context.close() };
}

/** Opens one of the technician's jobs and waits for it to be drawn. */
export async function openTechnicianJob(
  page: Page,
  job: { jobId: string; jobReference: string },
  options: { expectButton?: string } = {},
): Promise<void> {
  await page.goto(`/technician/jobs/${job.jobId}`);
  await expect(page.getByRole("heading", { level: 1, name: job.jobReference })).toBeVisible({
    timeout: NAVIGATION_TIMEOUT,
  });
  if (options.expectButton !== undefined) {
    const button = page.getByRole("button", { name: options.expectButton, exact: true });
    await expect(button).toBeVisible();
    await expectHydrated(button);
  }
}

/** The status badge in the header of the technician's job page. */
export const technicianJobBadge = (page: Page) =>
  page.locator("main header [data-status]").filter({ visible: true }).first();

/** Presses Start job and confirms it. */
export async function startJob(page: Page, reference: string): Promise<void> {
  const button = page.getByRole("button", { name: "Start job", exact: true });
  await expectHydrated(button);
  await button.click();
  const dialog = page.getByRole("alertdialog", { name: `Start ${reference}?` });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Start job" }).click();
  await expect(technicianJobBadge(page)).toHaveAttribute("data-status", "IN_PROGRESS", {
    timeout: 20_000,
  });
}

/** Writes a progress update or an issue report with the form on the job page. */
export async function writeUpdate(
  page: Page,
  kind: "progress" | "issue",
  message: string,
): Promise<void> {
  const box = page.getByRole("textbox", { name: /What happened|What is the problem/ });
  await expectHydrated(box);
  await box.fill(message);
  await page
    .getByRole("button", { name: kind === "issue" ? "Report an issue" : "Add progress update" })
    .click();
  await expect(page.getByRole("list", { name: "Updates on this job" })).toContainText(message, {
    timeout: 20_000,
  });
}

/** Presses Complete job, writes the summary (and the note for the business) and confirms it. */
export async function completeJob(
  page: Page,
  reference: string,
  summary: string,
  internalNote?: string,
): Promise<void> {
  const button = page.getByRole("button", { name: "Complete job", exact: true });
  await expectHydrated(button);
  await button.click();
  const dialog = page.getByRole("alertdialog", { name: `Complete ${reference}?` });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel(/Completion summary for the customer/).fill(summary);
  if (internalNote !== undefined) {
    await dialog.getByLabel(/Note for the business/).fill(internalNote);
  }
  await dialog.getByRole("button", { name: "Complete job" }).click();
  await expect(technicianJobBadge(page)).toHaveAttribute("data-status", "COMPLETED", {
    timeout: 20_000,
  });
}
