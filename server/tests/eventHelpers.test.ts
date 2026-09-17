import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeEventBody,
  validateEventFields,
  deriveEventStatus,
  canRegisterForEvent,
  canUnregisterFromEvent,
} from "../utils/eventHelpers.js";

describe("eventHelpers validation", () => {
  it("rejects startDate after endDate", () => {
    const fields = normalizeEventBody({
      title: "SIH",
      startDate: "2026-04-10T10:00:00.000Z",
      endDate: "2026-04-09T10:00:00.000Z",
      registrationDeadline: "2026-04-01T10:00:00.000Z",
      minTeamSize: 1,
      maxTeamSize: 4,
    });
    assert.match(validateEventFields(fields, { requireAll: true }) ?? "", /startDate/);
  });

  it("rejects registrationDeadline after startDate", () => {
    const fields = normalizeEventBody({
      title: "SIH",
      startDate: "2026-04-10T10:00:00.000Z",
      endDate: "2026-04-12T10:00:00.000Z",
      registrationDeadline: "2026-04-11T10:00:00.000Z",
      minTeamSize: 1,
      maxTeamSize: 4,
    });
    assert.match(
      validateEventFields(fields, { requireAll: true }) ?? "",
      /registrationDeadline/,
    );
  });

  it("rejects invalid team sizes", () => {
    const fields = normalizeEventBody({
      title: "SIH",
      startDate: "2026-04-10T10:00:00.000Z",
      endDate: "2026-04-12T10:00:00.000Z",
      registrationDeadline: "2026-04-01T10:00:00.000Z",
      minTeamSize: 5,
      maxTeamSize: 2,
    });
    assert.match(
      validateEventFields(fields, { requireAll: true }) ?? "",
      /minTeamSize/,
    );
  });

  it("accepts a valid create payload", () => {
    const fields = normalizeEventBody({
      title: "KIET Innovate",
      description: "Campus hackathon",
      startDate: "2026-05-01T09:00:00.000Z",
      endDate: "2026-05-02T18:00:00.000Z",
      registrationDeadline: "2026-04-25T23:59:00.000Z",
      minTeamSize: 2,
      maxTeamSize: 4,
      categories: ["AI/ML", "Web"],
      prizes: ["₹30,000"],
      isOnline: "false",
      venue: "Auditorium",
    });
    assert.equal(validateEventFields(fields, { requireAll: true }), null);
    assert.equal(fields.isOnline, false);
    assert.deepEqual(fields.categories, ["AI/ML", "Web"]);
  });
});

describe("eventHelpers lifecycle", () => {
  const start = new Date("2026-06-01T00:00:00.000Z");
  const end = new Date("2026-06-03T00:00:00.000Z");

  it("derives upcoming / ongoing / completed from dates", () => {
    assert.equal(
      deriveEventStatus(start, end, "upcoming", new Date("2026-05-01")),
      "upcoming",
    );
    assert.equal(
      deriveEventStatus(start, end, "upcoming", new Date("2026-06-02")),
      "ongoing",
    );
    assert.equal(
      deriveEventStatus(start, end, "upcoming", new Date("2026-06-10")),
      "completed",
    );
  });

  it("keeps cancelled sticky", () => {
    assert.equal(
      deriveEventStatus(start, end, "cancelled", new Date("2026-06-02")),
      "cancelled",
    );
  });

  it("blocks registration after deadline / cancelled / completed", () => {
    const base = {
      status: "upcoming" as const,
      isPublished: true,
      registrationClosed: false,
      registrationDeadline: new Date("2026-05-20T00:00:00.000Z"),
      startDate: start,
      endDate: end,
    };
    assert.equal(
      canRegisterForEvent(base, new Date("2026-05-10")).ok,
      true,
    );
    assert.equal(
      canRegisterForEvent(base, new Date("2026-05-21")).ok,
      false,
    );
    assert.equal(
      canRegisterForEvent({ ...base, status: "cancelled" }, new Date("2026-05-10"))
        .ok,
      false,
    );
    assert.equal(
      canRegisterForEvent({ ...base, status: "completed" }, new Date("2026-05-10"))
        .ok,
      false,
    );
    assert.equal(
      canRegisterForEvent({ ...base, isPublished: false }, new Date("2026-05-10"))
        .ok,
      false,
    );
  });

  it("blocks unregister after event starts", () => {
    const result = canUnregisterFromEvent(
      {
        status: "ongoing",
        registrationDeadline: new Date("2026-05-20"),
        registrationClosed: false,
      },
      new Date("2026-06-02"),
    );
    assert.equal(result.ok, false);
  });
});
