import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TECH_JOB_ID, technicianJobListItem } from "../test-fixtures";
import { TechnicianJobList } from "./job-cards";
import { WorkOrderUpdateList } from "./work-order-updates";

const TIME_ZONE = "America/New_York";

describe("TechnicianJobList", () => {
  it("links each job to its page by id and shows the visit on the business's clocks", () => {
    render(
      <TechnicianJobList jobs={[technicianJobListItem()]} timeZone={TIME_ZONE} label="Jobs" />,
    );
    const list = screen.getByRole("list", { name: "Jobs" });
    const link = within(list).getByRole("link", { name: /JOB-2026-00007/ });
    expect(link).toHaveAttribute("href", `/technician/jobs/${TECH_JOB_ID}`);
    expect(list).toHaveTextContent("Amara Okafor · Harbor City");
    expect(list).toHaveTextContent("10:00");
    expect(list).toHaveTextContent("Scheduled");
  });

  it("says how many issues were reported, in words", () => {
    render(
      <TechnicianJobList
        jobs={[technicianJobListItem({ issueCount: 2 })]}
        timeZone={TIME_ZONE}
        label="Jobs"
      />,
    );
    expect(screen.getByText("2 issues reported")).toBeVisible();
  });
});

describe("WorkOrderUpdateList", () => {
  it("labels each note by its kind and author, newest first as given", () => {
    render(
      <WorkOrderUpdateList
        label="Updates"
        timeZone={TIME_ZONE}
        updates={[
          {
            id: "u-2",
            kind: "ISSUE",
            message: "The part is the wrong size.",
            author: { name: "Jordan Lee" },
            createdAt: "2026-03-03T16:00:00.000Z",
          },
          {
            id: "u-1",
            kind: "PROGRESS",
            message: "Old capacitor removed.",
            author: { name: "Jordan Lee" },
            createdAt: "2026-03-03T15:30:00.000Z",
          },
        ]}
      />,
    );
    const items = within(screen.getByRole("list", { name: "Updates" })).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Issue reported");
    expect(items[0]).toHaveTextContent("The part is the wrong size.");
    expect(items[1]).toHaveTextContent("Progress update");
    expect(items[1]).toHaveTextContent("Jordan Lee");
  });
});
