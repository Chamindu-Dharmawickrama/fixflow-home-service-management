import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiFetch } from "@/lib/api";

import { TECH_JOB_ID, technicianJob, technicianJobInProgress } from "../test-fixtures";
import { UpdateForm } from "./update-form";

const refresh = vi.hoisted(() => vi.fn());
const toastSuccess = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
vi.mock("@/components/ui/sonner", () => ({
  toast: { success: toastSuccess, error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  apiFetch: vi.fn(),
}));

const apiFetchMock = vi.mocked(apiFetch);
const MESSAGE = "Old capacitor removed; waiting for the system to cool down.";

beforeEach(() => {
  vi.clearAllMocks();
  apiFetchMock.mockResolvedValue({});
});

function type(text: string) {
  // fireEvent keeps a long text fast; the form reads the value on submit.
  fireEvent.change(screen.getByRole("textbox"), { target: { value: text } });
}

describe("UpdateForm (D-120)", () => {
  it("offers a progress update and an issue report on a job under way", () => {
    render(<UpdateForm job={technicianJobInProgress()} />);
    expect(screen.getByRole("form", { name: "Add an update" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Add progress update" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Report an issue" })).toBeEnabled();
  });

  it("offers only an issue report before the job is started", () => {
    render(<UpdateForm job={technicianJob()} />);
    expect(screen.getByRole("form", { name: "Report an issue" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add progress update" })).not.toBeInTheDocument();
  });

  it("draws nothing for a finished job", () => {
    const { container } = render(<UpdateForm job={technicianJob({ availableActions: [] })} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("sends a progress update, then clears the box and reloads", async () => {
    const user = userEvent.setup();
    render(<UpdateForm job={technicianJobInProgress()} />);
    type(MESSAGE);
    await user.click(screen.getByRole("button", { name: "Add progress update" }));

    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Progress update added"));
    expect(apiFetchMock).toHaveBeenCalledWith(`/technician/jobs/${TECH_JOB_ID}/updates`, {
      method: "POST",
      body: { kind: "PROGRESS", message: MESSAGE },
    });
    expect(screen.getByRole("textbox")).toHaveValue("");
    expect(refresh).toHaveBeenCalled();
  });

  it("sends an issue report with the other button", async () => {
    const user = userEvent.setup();
    render(<UpdateForm job={technicianJobInProgress()} />);
    type("The replacement part is the wrong size.");
    await user.click(screen.getByRole("button", { name: "Report an issue" }));

    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith("Issue reported to the business"),
    );
    expect(apiFetchMock.mock.calls[0]?.[1]?.body).toEqual({
      kind: "ISSUE",
      message: "The replacement part is the wrong size.",
    });
  });

  it("says beside the box when the message is too short, and sends nothing", async () => {
    const user = userEvent.setup();
    render(<UpdateForm job={technicianJobInProgress()} />);
    type("ok");
    await user.click(screen.getByRole("button", { name: "Add progress update" }));
    expect(await screen.findByText(/Write at least 5 characters/)).toBeVisible();
    expect(apiFetchMock).not.toHaveBeenCalled();
  });

  it("keeps the text and says why when the server refuses", async () => {
    apiFetchMock.mockRejectedValue(
      new ApiError({
        status: 409,
        code: "INVALID_STATE_TRANSITION",
        message: "A job that is completed takes no more progress updates.",
      }),
    );
    const user = userEvent.setup();
    render(<UpdateForm job={technicianJobInProgress()} />);
    type(MESSAGE);
    await user.click(screen.getByRole("button", { name: "Add progress update" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("takes no more progress updates");
    expect(screen.getByRole("textbox")).toHaveValue(MESSAGE);
    expect(refresh).toHaveBeenCalled();
  });
});
