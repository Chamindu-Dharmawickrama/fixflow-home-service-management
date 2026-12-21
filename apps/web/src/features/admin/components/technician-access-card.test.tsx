import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiFetch } from "@/lib/api";

import { adminTechnician, TECHNICIAN_ID } from "../test-fixtures";
import { TechnicianAccessCard } from "./technician-access-card";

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
const TIME_ZONE = "America/New_York";
const PASSWORD = "amber kettle walks north";

const NO_ACCESS = adminTechnician({
  signIn: "NONE",
  access: null,
  availableActions: ["EDIT", "DEACTIVATE", "GRANT_ACCESS"],
});

beforeEach(() => {
  vi.clearAllMocks();
  apiFetchMock.mockResolvedValue(adminTechnician());
});

describe("TechnicianAccessCard (D-120)", () => {
  it("says a technician with no sign-in cannot be given jobs, and offers to give access", () => {
    render(<TechnicianAccessCard technician={NO_ACCESS} timeZone={TIME_ZONE} />);
    expect(screen.getByText(/has no sign-in yet, so they cannot be given jobs/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Give sign-in access" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Set a new password" })).not.toBeInTheDocument();
  });

  it("gives access with the email and the temporary password, then reloads", async () => {
    const user = userEvent.setup();
    render(<TechnicianAccessCard technician={NO_ACCESS} timeZone={TIME_ZONE} />);
    await user.click(screen.getByRole("button", { name: "Give sign-in access" }));
    const dialog = await screen.findByRole("dialog", { name: /Give Jordan Lee sign-in access/ });
    // The contact email is offered as the sign-in email.
    expect(within(dialog).getByLabelText(/Sign-in email/)).toHaveValue(
      "jordan.lee@coolbreeze.test",
    );
    fireEvent.change(within(dialog).getByLabelText(/Temporary password/), {
      target: { value: PASSWORD },
    });
    await user.click(within(dialog).getByRole("button", { name: "Give access" }));

    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    expect(apiFetchMock).toHaveBeenCalledWith(`/admin/technicians/${TECHNICIAN_ID}/access`, {
      method: "POST",
      body: { email: "jordan.lee@coolbreeze.test", password: PASSWORD },
    });
    expect(refresh).toHaveBeenCalled();
  });

  it("shows the server's message beside the field and keeps what was typed", async () => {
    apiFetchMock.mockRejectedValue(
      new ApiError({
        status: 409,
        code: "EMAIL_TAKEN",
        message: "Another account already uses this email address.",
        fieldErrors: { email: "Another account already uses this email address." },
      }),
    );
    const user = userEvent.setup();
    render(<TechnicianAccessCard technician={NO_ACCESS} timeZone={TIME_ZONE} />);
    await user.click(screen.getByRole("button", { name: "Give sign-in access" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/Temporary password/), {
      target: { value: PASSWORD },
    });
    await user.click(within(dialog).getByRole("button", { name: "Give access" }));

    expect(
      await within(dialog).findByText("Another account already uses this email address."),
    ).toBeVisible();
    expect(within(dialog).getByLabelText(/Temporary password/)).toHaveValue(PASSWORD);
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it("refuses a short password beside the field without asking the server", async () => {
    const user = userEvent.setup();
    render(<TechnicianAccessCard technician={NO_ACCESS} timeZone={TIME_ZONE} />);
    await user.click(screen.getByRole("button", { name: "Give sign-in access" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/Temporary password/), {
      target: { value: "short" },
    });
    await user.click(within(dialog).getByRole("button", { name: "Give access" }));
    expect(await within(dialog).findByText(/Use at least 10 characters/)).toBeVisible();
    expect(apiFetchMock).not.toHaveBeenCalled();
  });

  it("shows the sign-in of a technician who has one, and the two steps that fit", () => {
    render(<TechnicianAccessCard technician={adminTechnician()} timeZone={TIME_ZONE} />);
    expect(screen.getByText("Can sign in")).toBeVisible();
    expect(screen.getByText("jordan@coolbreeze.test")).toBeVisible();
    expect(screen.getByRole("button", { name: "Set a new password" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Turn off sign-in" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Give sign-in access" })).not.toBeInTheDocument();
  });

  it("asks before turning sign-in off and says what happens to the jobs", async () => {
    const user = userEvent.setup();
    render(<TechnicianAccessCard technician={adminTechnician()} timeZone={TIME_ZONE} />);
    await user.click(screen.getByRole("button", { name: "Turn off sign-in" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: "Turn off sign-in for Jordan Lee?",
    });
    expect(dialog).toHaveTextContent("Their jobs stay assigned to them");
    expect(apiFetchMock).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Turn off sign-in" }));
    await waitFor(() =>
      expect(apiFetchMock).toHaveBeenCalledWith(
        `/admin/technicians/${TECHNICIAN_ID}/access/disable`,
        { method: "POST" },
      ),
    );
  });

  it("turns sign-in back on for a technician whose access is off", async () => {
    const user = userEvent.setup();
    render(
      <TechnicianAccessCard
        technician={adminTechnician({
          signIn: "DISABLED",
          availableActions: ["EDIT", "DEACTIVATE", "ENABLE_ACCESS"],
        })}
        timeZone={TIME_ZONE}
      />,
    );
    expect(screen.getByText("Sign-in turned off")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Turn sign-in back on" }));
    await waitFor(() =>
      expect(apiFetchMock).toHaveBeenCalledWith(
        `/admin/technicians/${TECHNICIAN_ID}/access/enable`,
        { method: "POST" },
      ),
    );
  });
});
