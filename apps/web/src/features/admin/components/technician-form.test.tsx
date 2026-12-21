import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";

import {
  emptyTechnicianValues,
  type TechnicianFormValues,
  technicianToFormValues,
} from "../lib/technician-form";
import { TechnicianForm } from "./technician-form";

/** The service categories a specialty is ticked from (D-121). */
const OPTIONS = ["Air conditioning", "Appliance repair", "Cleaning"];

const onSubmit = vi.fn<(body: unknown) => Promise<void>>();
const onCancel = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  onSubmit.mockResolvedValue(undefined);
});

function renderForm(
  props: Partial<React.ComponentProps<typeof TechnicianForm>> & {
    initialValues?: TechnicianFormValues;
  } = {},
) {
  return render(
    <TechnicianForm
      label="Add technician"
      initialValues={emptyTechnicianValues("blue")}
      onSubmit={onSubmit}
      onCancel={onCancel}
      submitLabel="Add technician"
      specialtyOptions={OPTIONS}
      {...props}
    />,
  );
}

const field = (name: RegExp | string) => screen.getByLabelText(name);
const save = () => screen.getByRole("button", { name: "Add technician" });

describe("what the form shows", () => {
  it("has a labelled box for each detail, and says which are optional and who sees the notes", () => {
    renderForm();

    expect(screen.getByRole("form", { name: "Add technician" })).toBeInTheDocument();
    expect(field(/^Name/)).toBeRequired();
    expect(field("Phone number")).toBeInTheDocument();
    expect(field("Email address")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: /Specialties/ })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: /Calendar colour/ })).toBeInTheDocument();
    expect(field("Notes")).toBeInTheDocument();
    expect(
      screen.getByText("Only you and your team can see this. Customers never do."),
    ).toBeVisible();
    expect(screen.getByText(/Sign-in access is given separately, on their page/)).toBeVisible();
  });

  it("offers every colour with its name, and starts on the one it was given", () => {
    renderForm({ initialValues: emptyTechnicianValues("purple") });

    const colours = within(screen.getByRole("group", { name: /Calendar colour/ })).getAllByRole(
      "radio",
    );
    expect(colours.map((radio) => radio.getAttribute("value"))).toEqual([
      "blue",
      "green",
      "amber",
      "purple",
      "rose",
      "teal",
      "orange",
      "slate",
    ]);
    expect(screen.getByRole("radio", { name: "Purple" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Blue" })).not.toBeChecked();
  });
});

describe("saving", () => {
  it("sends what was typed, tidied, once every field is valid", async () => {
    const user = userEvent.setup();
    renderForm();

    await user.type(field(/^Name/), "  Jordan Lee ");
    await user.type(field("Phone number"), "(212) 555-0151");
    await user.type(field("Email address"), "Jordan.Lee@CoolBreeze.test");
    await user.click(screen.getByRole("radio", { name: "Teal" }));
    await user.click(save());

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });
    expect(onSubmit).toHaveBeenCalledWith({
      name: "Jordan Lee",
      phone: "(212) 555-0151",
      email: "jordan.lee@coolbreeze.test",
      specialties: [],
      notes: null,
      calendarColor: "teal",
    });
  });

  it("tells what is wrong beside each field, in a summary, and sends nothing", async () => {
    const user = userEvent.setup();
    renderForm();

    await user.type(field("Phone number"), "12345");
    await user.type(field("Email address"), "jordan@");
    await user.click(save());

    expect(await screen.findByText("Enter the name.", { selector: "span" })).toBeVisible();
    expect(
      screen.getByText(/Enter a phone number with 7 to 15 digits/, { selector: "span" }),
    ).toBeVisible();
    expect(
      screen.getByText("Enter a valid email address, like name@example.com.", { selector: "span" }),
    ).toBeVisible();
    expect(field(/^Name/)).toHaveAttribute("aria-invalid", "true");
    expect(onSubmit).not.toHaveBeenCalled();
    // What was typed is still there.
    expect(field("Phone number")).toHaveValue("12345");
  });

  it("blocks a second click while the first save is on its way", async () => {
    const user = userEvent.setup();
    let finish: () => void = () => undefined;
    onSubmit.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    renderForm({ initialValues: { ...emptyTechnicianValues("blue"), name: "Jordan Lee" } });

    await user.click(save());
    await waitFor(() => {
      expect(save()).toHaveAttribute("aria-busy", "true");
    });
    await user.click(save());
    await user.click(save());
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(field(/^Name/)).toBeDisabled();

    finish();
    await waitFor(() => {
      expect(field(/^Name/)).toBeEnabled();
    });
  });

  it("keeps Save unavailable when editing until something has changed", async () => {
    const user = userEvent.setup();
    renderForm({
      label: "Edit Jordan Lee",
      submitLabel: "Save changes",
      requireChange: true,
      initialValues: { ...emptyTechnicianValues("blue"), name: "Jordan Lee" },
    });
    const saveChanges = screen.getByRole("button", { name: "Save changes" });

    expect(saveChanges).toBeDisabled();
    await user.type(field("Phone number"), "2125550151");
    expect(saveChanges).toBeEnabled();
  });

  it("closes through Cancel without saving", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.type(field(/^Name/), "Jordan");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("when the server says no", () => {
  const filled = { ...emptyTechnicianValues("blue"), name: "Jordan Lee" };

  it("puts the server's message beside the field it names and keeps everything typed", async () => {
    const user = userEvent.setup();
    onSubmit.mockRejectedValue(
      new ApiError({
        status: 422,
        code: "VALIDATION_ERROR",
        message: "Check the highlighted fields.",
        fieldErrors: { name: "The name must be at least 2 characters." },
      }),
    );
    renderForm({ initialValues: filled });

    await user.type(field("Phone number"), "(212) 555-0151");
    await user.click(save());

    expect(
      await screen.findByText("The name must be at least 2 characters.", { selector: "span" }),
    ).toBeVisible();
    expect(field("Phone number")).toHaveValue("(212) 555-0151");
    expect(field(/^Name/)).toHaveValue("Jordan Lee");
    expect(save()).toBeEnabled();
  });

  it("shows the server's message about the specialties on the group", async () => {
    const user = userEvent.setup();
    onSubmit.mockRejectedValue(
      new ApiError({
        status: 422,
        code: "VALIDATION_ERROR",
        message: "Check the highlighted fields.",
        fieldErrors: {
          specialties:
            "“Heat pumps” is not a service category. Choose specialties from the list of your service categories.",
        },
      }),
    );
    renderForm({ initialValues: filled });

    await user.click(save());

    const group = screen.getByRole("group", { name: "Specialties" });
    expect(await within(group).findByText(/“Heat pumps” is not a service category/)).toBeVisible();
  });

  it("shows a failure that is not about a field above the form", async () => {
    const user = userEvent.setup();
    onSubmit.mockRejectedValue(
      new ApiError({ status: 500, code: "INTERNAL_ERROR", message: "Something went wrong." }),
    );
    renderForm({ initialValues: filled });

    await user.click(save());

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Something went wrong.");
    expect(field(/^Name/)).toHaveValue("Jordan Lee");
  });
});

describe("specialties, ticked from the service categories (D-121)", () => {
  const box = (name: string) => screen.getByRole("checkbox", { name });

  it("offers each category as a box to tick, and nothing to type", () => {
    renderForm();

    const group = screen.getByRole("group", { name: "Specialties" });
    expect(
      within(group)
        .getAllByRole("checkbox")
        .map((checkbox) => checkbox.getAttribute("aria-checked") === "true"),
    ).toEqual([false, false, false]);
    for (const option of OPTIONS) {
      expect(box(option)).toBeInTheDocument();
    }
    expect(within(group).queryByRole("textbox")).not.toBeInTheDocument();
    expect(
      screen.getByText(
        "The service categories they work on. They are only offered for jobs of these.",
      ),
    ).toBeVisible();
  });

  it("sends the ticked categories, in the catalogue's order", async () => {
    const user = userEvent.setup();
    renderForm({ initialValues: { ...emptyTechnicianValues("blue"), name: "Jordan Lee" } });

    await user.click(box("Cleaning"));
    await user.click(box("Air conditioning"));
    expect(box("Cleaning")).toBeChecked();
    await user.click(save());

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ specialties: ["Air conditioning", "Cleaning"] }),
    );
  });

  it("unticks a category", async () => {
    const user = userEvent.setup();
    renderForm({
      initialValues: {
        ...emptyTechnicianValues("blue"),
        name: "Jordan Lee",
        specialties: ["Cleaning"],
      },
    });

    expect(box("Cleaning")).toBeChecked();
    await user.click(box("Cleaning"));
    await user.click(save());

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ specialties: [] }));
    });
  });

  it("names a stored specialty that is not a category and leaves it out on save, even with nothing else changed", async () => {
    const user = userEvent.setup();
    renderForm({
      label: "Edit Jordan Lee",
      submitLabel: "Save changes",
      requireChange: true,
      initialValues: {
        ...emptyTechnicianValues("blue"),
        name: "Jordan Lee",
        specialties: ["Heat pumps", "cleaning", "Diagnostics"],
      },
    });

    expect(box("Cleaning")).toBeChecked();
    expect(screen.getByRole("note")).toHaveTextContent(
      "Not a service category, so removed when you save: Heat pumps, Diagnostics.",
    );
    const saveChanges = screen.getByRole("button", { name: "Save changes" });
    expect(saveChanges).toBeEnabled();
    await user.click(saveChanges);

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ specialties: ["Cleaning"] }));
    });
  });

  it("says where categories come from when there are none yet", () => {
    renderForm({ specialtyOptions: [] });

    const group = screen.getByRole("group", { name: "Specialties" });
    expect(within(group).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(group).getByText(/There are no service categories yet/)).toBeVisible();
    expect(within(group).getByRole("link", { name: "the service catalogue" })).toHaveAttribute(
      "href",
      "/app/settings/services",
    );
  });
});

describe("editing", () => {
  it("opens with the technician's details", () => {
    renderForm({
      label: "Edit Jordan Lee",
      initialValues: technicianToFormValues({
        name: "Jordan Lee",
        phone: "(212) 555-0151",
        email: "jordan.lee@coolbreeze.test",
        specialties: ["Cleaning"],
        notes: "Senior technician.",
        calendarColor: "rose",
      } as never),
    });

    expect(field(/^Name/)).toHaveValue("Jordan Lee");
    expect(field("Phone number")).toHaveValue("(212) 555-0151");
    expect(field("Email address")).toHaveValue("jordan.lee@coolbreeze.test");
    expect(field("Notes")).toHaveValue("Senior technician.");
    expect(screen.getByRole("checkbox", { name: "Cleaning" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Air conditioning" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "Rose" })).toBeChecked();
  });
});
