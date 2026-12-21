import { describe, expect, it } from "vitest";

import { renamedSpecialties, unknownSpecialtyMessage } from "./technicians.specialties.js";

describe("renamedSpecialties (a service category renamed, D-121)", () => {
  it("puts the new name where the old one was", () => {
    expect(
      renamedSpecialties(
        ["Air conditioning", "Cleaning", "Electrical"],
        "Cleaning",
        "Home cleaning",
      ),
    ).toEqual(["Air conditioning", "Home cleaning", "Electrical"]);
  });

  it("finds the old name ignoring case and extra spaces", () => {
    expect(renamedSpecialties(["cleaning "], "Cleaning", "Home cleaning")).toEqual([
      "Home cleaning",
    ]);
  });

  it("does not repeat a category the technician already had", () => {
    expect(renamedSpecialties(["Cleaning", "home cleaning"], "Cleaning", "Home cleaning")).toEqual([
      "Home cleaning",
    ]);
  });

  it("is null for a technician without the old name, so they are not written", () => {
    expect(renamedSpecialties(["Electrical"], "Cleaning", "Home cleaning")).toBeNull();
    expect(renamedSpecialties([], "Cleaning", "Home cleaning")).toBeNull();
  });
});

describe("unknownSpecialtyMessage", () => {
  it("names the specialty and says where to choose from", () => {
    expect(unknownSpecialtyMessage("Heat pumps")).toBe(
      "“Heat pumps” is not a service category. Choose specialties from the list of your service categories.",
    );
  });
});
