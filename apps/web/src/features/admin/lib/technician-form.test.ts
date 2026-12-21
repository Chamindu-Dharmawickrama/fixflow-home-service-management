import type { AdminTechnicianDto } from "@fixflow/shared";
import { describe, expect, it } from "vitest";

import {
  emptyTechnicianValues,
  formFieldForApiError,
  sortSpecialties,
  TECHNICIAN_FIELD_LABELS,
  technicianFormSchema,
  type TechnicianFormValues,
  technicianToFormValues,
  toggleSpecialty,
  toTechnicianBody,
} from "./technician-form";

const VALID: TechnicianFormValues = {
  name: "Jordan Lee",
  phone: "(212) 555-0151",
  email: "jordan.lee@coolbreeze.test",
  specialties: ["Air conditioning", "Heat pumps"],
  notes: "Senior technician.",
  calendarColor: "blue",
};

function messagesFor(values: Partial<TechnicianFormValues>): Record<string, string> {
  const result = technicianFormSchema.safeParse({ ...VALID, ...values });
  if (result.success) return {};
  return Object.fromEntries(
    result.error.issues.map((issue) => [issue.path.join("."), issue.message]),
  );
}

describe("technicianFormSchema", () => {
  it("accepts a full technician and a bare one", () => {
    expect(technicianFormSchema.safeParse(VALID).success).toBe(true);
    expect(technicianFormSchema.safeParse(emptyTechnicianValues("teal")).success).toBe(false);
    expect(
      technicianFormSchema.safeParse({ ...emptyTechnicianValues("teal"), name: "Jo" }).success,
    ).toBe(true);
  });

  it.each([
    ["", "Enter the name."],
    ["   ", "Enter the name."],
    ["J", "The name must be at least 2 characters."],
    ["x".repeat(101), "The name must be 100 characters or fewer."],
  ])("refuses the name %j", (name, message) => {
    expect(messagesFor({ name })).toEqual({ name: message });
  });

  it("checks the phone number like the API does, and allows none", () => {
    expect(messagesFor({ phone: "" })).toEqual({});
    expect(messagesFor({ phone: "   " })).toEqual({});
    expect(messagesFor({ phone: "+44 20 7946 0958" })).toEqual({});
    expect(messagesFor({ phone: "12345" }).phone).toMatch(
      /^Enter a phone number with 7 to 15 digits/,
    );
    expect(messagesFor({ phone: "call me" }).phone).toMatch(/^Enter a phone number/);
  });

  it("checks the email address, and allows none", () => {
    expect(messagesFor({ email: "" })).toEqual({});
    expect(messagesFor({ email: "jordan@coolbreeze.test" })).toEqual({});
    expect(messagesFor({ email: "jordan@" })).toEqual({
      email: "Enter a valid email address, like name@example.com.",
    });
  });

  it("allows twenty specialties and no more (they are ticked from the categories, D-121)", () => {
    const twenty = Array.from({ length: 20 }, (_, i) => `Category ${String(i)}`);
    expect(messagesFor({ specialties: twenty })).toEqual({});
    expect(messagesFor({ specialties: [...twenty, "Category 20"] })).toEqual({
      specialties: "Choose no more than 20 specialties.",
    });
  });

  it("allows 1000 characters of notes and not 1001", () => {
    expect(messagesFor({ notes: "n".repeat(1000) })).toEqual({});
    expect(messagesFor({ notes: "n".repeat(1001) })).toEqual({
      notes: "The notes must be 1000 characters or fewer.",
    });
  });

  it("insists on a colour from the palette", () => {
    expect(messagesFor({ calendarColor: "chartreuse" as never }).calendarColor).toBe(
      "Choose a colour.",
    );
  });

  it("has a label for every field the error summary can name", () => {
    for (const field of ["name", "phone", "email", "specialties", "notes", "calendarColor"]) {
      expect(TECHNICIAN_FIELD_LABELS[field], field).toBeTruthy();
    }
  });
});

describe("toTechnicianBody", () => {
  it("trims, tidies the phone number, lower-cases the email and sends blanks as null", () => {
    expect(
      toTechnicianBody({
        name: "  Jordan Lee ",
        phone: "  (212)   555-0151 ",
        email: " Jordan.Lee@CoolBreeze.test ",
        specialties: [" Heat pumps ", "  ", "Dryers"],
        notes: "  Takes the early visits.  ",
        calendarColor: "green",
      }),
    ).toEqual({
      name: "Jordan Lee",
      phone: "(212) 555-0151",
      email: "jordan.lee@coolbreeze.test",
      specialties: ["Heat pumps", "Dryers"],
      notes: "Takes the early visits.",
      calendarColor: "green",
    });
    expect(toTechnicianBody({ ...VALID, phone: " ", email: "", notes: "\n " })).toMatchObject({
      phone: null,
      email: null,
      notes: null,
    });
  });
});

describe("technicianToFormValues", () => {
  const technician = {
    name: "Jordan Lee",
    phone: null,
    email: "jordan.lee@coolbreeze.test",
    specialties: ["Heat pumps"],
    notes: null,
    calendarColor: "rose",
  } as AdminTechnicianDto;

  it("shows a missing phone number and notes as empty boxes", () => {
    expect(technicianToFormValues(technician)).toEqual({
      name: "Jordan Lee",
      phone: "",
      email: "jordan.lee@coolbreeze.test",
      specialties: ["Heat pumps"],
      notes: "",
      calendarColor: "rose",
    });
  });

  it("round-trips: a form opened and saved untouched sends what was stored", () => {
    expect(toTechnicianBody(technicianToFormValues(technician))).toEqual({
      name: "Jordan Lee",
      phone: null,
      email: "jordan.lee@coolbreeze.test",
      specialties: ["Heat pumps"],
      notes: null,
      calendarColor: "rose",
    });
  });

  it("copies the specialties, so editing the form cannot change the record it came from", () => {
    const values = technicianToFormValues(technician);
    expect(values.specialties).not.toBe(technician.specialties);
  });
});

describe("emptyTechnicianValues", () => {
  it("offers the colour it is given and nothing else filled in", () => {
    expect(emptyTechnicianValues("purple")).toEqual({
      name: "",
      phone: "",
      email: "",
      specialties: [],
      notes: "",
      calendarColor: "purple",
    });
  });
});

describe("formFieldForApiError", () => {
  it("puts an error about one tag on the specialties", () => {
    expect(formFieldForApiError("specialties.3")).toBe("specialties");
    expect(formFieldForApiError("specialties")).toBe("specialties");
    expect(formFieldForApiError("name")).toBe("name");
    expect(formFieldForApiError("_")).toBe("_");
  });
});

describe("sortSpecialties (D-121)", () => {
  const OPTIONS = ["Air conditioning", "Appliance repair", "Cleaning"];

  it("keeps the ones that are categories, in the categories' spelling and order", () => {
    expect(sortSpecialties(["cleaning", "AIR CONDITIONING"], OPTIONS)).toEqual({
      chosen: ["Air conditioning", "Cleaning"],
      unknown: [],
    });
  });

  it("names the ones that are not categories, as they were stored", () => {
    expect(sortSpecialties(["Air conditioning", "Heat pumps", "Diagnostics"], OPTIONS)).toEqual({
      chosen: ["Air conditioning"],
      unknown: ["Heat pumps", "Diagnostics"],
    });
  });

  it("finds nothing chosen when there are no categories at all", () => {
    expect(sortSpecialties(["Cleaning"], [])).toEqual({ chosen: [], unknown: ["Cleaning"] });
  });
});

describe("toggleSpecialty", () => {
  it("adds a ticked category and removes an unticked one, ignoring case", () => {
    expect(toggleSpecialty(["Cleaning"], "Air conditioning", true)).toEqual([
      "Cleaning",
      "Air conditioning",
    ]);
    expect(toggleSpecialty(["cleaning", "Air conditioning"], "Cleaning", false)).toEqual([
      "Air conditioning",
    ]);
  });

  it("does not add a category twice, and leaves the others alone", () => {
    expect(toggleSpecialty(["Heat pumps", "cleaning"], "Cleaning", true)).toEqual([
      "Heat pumps",
      "Cleaning",
    ]);
  });
});
