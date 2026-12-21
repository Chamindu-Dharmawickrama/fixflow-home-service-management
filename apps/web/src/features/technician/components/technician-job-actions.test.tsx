import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiFetchEnvelope } from "@/lib/api";

import { TECH_JOB_ID, technicianJob, technicianJobInProgress } from "../test-fixtures";
import { TechnicianJobActions } from "./technician-job-actions";

const refresh = vi.hoisted(() => vi.fn());
const toastSuccess = vi.hoisted(() => vi.fn());
const toastWarning = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
vi.mock("@/components/ui/sonner", () => ({
  toast: { success: toastSuccess, error: vi.fn(), info: vi.fn(), warning: toastWarning },
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  apiFetchEnvelope: vi.fn(),
}));

const envelopeMock = vi.mocked(apiFetchEnvelope);
const TIME_ZONE = "America/New_York";
const SUMMARY = "Replaced the run capacitor and checked the cooling. All working.";

beforeEach(() => {
  vi.clearAllMocks();
  envelopeMock.mockResolvedValue({ data: {}, meta: { startedBeforeSchedule: false } });
});

function renderActions(job = technicianJob()) {
  const user = userEvent.setup();
  render(<TechnicianJobActions job={job} timeZone={TIME_ZONE} />);
  return user;
}

const button = (name: string) => screen.getByRole("button", { name });
const queryButton = (name: string) => screen.queryByRole("button", { name });

describe("TechnicianJobActions: which buttons the server's actions become (D-120)", () => {
  it("offers Start job on a booked job, and no Complete", () => {
    renderActions();
    expect(button("Start job")).toBeEnabled();
    expect(queryButton("Complete job")).not.toBeInTheDocument();
  });

  it("offers Complete job on a job under way, and no Start", () => {
    renderActions(technicianJobInProgress());
    expect(button("Complete job")).toBeEnabled();
    expect(queryButton("Start job")).not.toBeInTheDocument();
  });

  it("draws nothing for a finished job", () => {
    const { container } = render(
      <TechnicianJobActions
        job={technicianJob({ status: "COMPLETED", availableActions: [] })}
        timeZone={TIME_ZONE}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe("TechnicianJobActions: Start job", () => {
  it("asks first, and says what the customer will and will not be told", async () => {
    const user = renderActions();
    await user.click(button("Start job"));

    const dialog = await screen.findByRole("alertdialog", { name: "Start JOB-2026-00007?" });
    expect(dialog).toHaveTextContent("In progress");
    expect(dialog).toHaveTextContent("They are not sent a message");
    expect(envelopeMock).not.toHaveBeenCalled();
  });

  it("warns when the booked time is still to come", async () => {
    const user = renderActions(
      technicianJob({
        scheduledStart: "2099-03-03T15:00:00.000Z",
        scheduledEnd: "2099-03-03T17:00:00.000Z",
      }),
    );
    await user.click(button("Start job"));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByRole("note")).toHaveTextContent(
      /booked for .* which is later than now/,
    );
  });

  it("sends START to the technician endpoint with the status the page showed, then reloads", async () => {
    const user = renderActions();
    await user.click(button("Start job"));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Start job" }));

    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    expect(envelopeMock).toHaveBeenCalledWith(`/technician/jobs/${TECH_JOB_ID}/transitions`, {
      method: "POST",
      body: { action: "START", expectedStatus: "SCHEDULED" },
    });
    expect(toastSuccess.mock.calls[0]?.[0]).toBe("JOB-2026-00007 is in progress");
    expect(refresh).toHaveBeenCalled();
  });

  it("says so when the server reports the job was started before its time", async () => {
    envelopeMock.mockResolvedValue({ data: {}, meta: { startedBeforeSchedule: true } });
    const user = renderActions();
    await user.click(button("Start job"));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Start job" }),
    );
    await waitFor(() => expect(toastWarning).toHaveBeenCalled());
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it("keeps the dialog open and reloads the page when the business changed the job", async () => {
    envelopeMock.mockRejectedValue(
      new ApiError({ status: 409, code: "STALE_STATE", message: "Refresh." }),
    );
    const user = renderActions();
    await user.click(button("Start job"));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Start job" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This job was changed by the business, so the page has been reloaded.",
    );
    expect(refresh).toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toBeVisible();
  });
});

describe("TechnicianJobActions: Complete job", () => {
  async function openComplete() {
    const user = renderActions(technicianJobInProgress());
    await user.click(button("Complete job"));
    const dialog = await screen.findByRole("alertdialog", { name: "Complete JOB-2026-00007?" });
    return { user, dialog };
  }

  it("labels the two notes by who reads them, and says the business is told", async () => {
    const { dialog } = await openComplete();
    expect(within(dialog).getByLabelText(/Completion summary for the customer/)).toBeRequired();
    expect(within(dialog).getByLabelText(/Note for the business \(optional\)/)).not.toBeRequired();
    expect(dialog).toHaveTextContent("The business is told too, so it can send the invoice.");
  });

  it("will not confirm until the summary has at least 10 characters", async () => {
    const { user, dialog } = await openComplete();
    const confirm = within(dialog).getByRole("button", { name: "Complete job" });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/Completion summary/), "Done.");
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/Completion summary/), " All fixed up.");
    expect(confirm).toBeEnabled();
  });

  it("sends both notes to the technician endpoint", async () => {
    const { user, dialog } = await openComplete();
    await user.type(within(dialog).getByLabelText(/Completion summary/), SUMMARY);
    await user.type(within(dialog).getByLabelText(/Note for the business/), "Needs a new pad.");
    await user.click(within(dialog).getByRole("button", { name: "Complete job" }));

    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    expect(envelopeMock).toHaveBeenCalledWith(`/technician/jobs/${TECH_JOB_ID}/transitions`, {
      method: "POST",
      body: {
        action: "COMPLETE",
        expectedStatus: "IN_PROGRESS",
        completionNote: SUMMARY,
        internalNote: "Needs a new pad.",
      },
    });
  });

  it("keeps what was typed when the server refuses, and says why", async () => {
    envelopeMock.mockRejectedValue(
      new ApiError({ status: 422, code: "VALIDATION_ERROR", message: "Enter a summary." }),
    );
    const { user, dialog } = await openComplete();
    await user.type(within(dialog).getByLabelText(/Completion summary/), SUMMARY);
    await user.click(within(dialog).getByRole("button", { name: "Complete job" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Enter a summary.");
    expect(within(dialog).getByLabelText(/Completion summary/)).toHaveValue(SUMMARY);
    expect(toastSuccess).not.toHaveBeenCalled();
  });
});
