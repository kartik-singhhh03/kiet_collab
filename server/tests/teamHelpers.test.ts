import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  meetsRequiredSkills,
  femaleQuotaBlocksJoin,
  validateTeamSizeAgainstEvent,
  isUserRegisteredForEvent,
  canCreateTeamForEvent,
  canFormTeamsForEvent,
} from "../utils/teamHelpers.js";
import type { IEvent } from "../models/Event.js";

function fakeEvent(overrides: Partial<IEvent> = {}): IEvent {
  const now = Date.now();
  return {
    title: "Test Hack",
    isPublished: true,
    status: "upcoming",
    registrationClosed: false,
    registrationDeadline: new Date(now + 7 * 864e5),
    startDate: new Date(now + 14 * 864e5),
    endDate: new Date(now + 16 * 864e5),
    minTeamSize: 2,
    maxTeamSize: 5,
    registrations: [],
    ...overrides,
  } as unknown as IEvent;
}

describe("teamHelpers skills matching", () => {
  it("allows join when required_skills empty", () => {
    assert.equal(meetsRequiredSkills(["React"], []), true);
    assert.equal(meetsRequiredSkills([], undefined), true);
  });

  it("requires ALL skills case-insensitively", () => {
    assert.equal(
      meetsRequiredSkills(["React", "Node.js"], ["react", "node.js"]),
      true,
    );
    assert.equal(meetsRequiredSkills(["React"], ["react", "node"]), false);
  });
});

describe("teamHelpers female quota", () => {
  it("blocks non-female when remaining slots are reserved", () => {
    assert.equal(
      femaleQuotaBlocksJoin({
        requiredFemale: 2,
        currentFemaleCount: 1,
        currentMemberCount: 3,
        maxTeamSize: 4,
        joinerGender: "male",
      }),
      true,
    );
  });

  it("allows female when quota still needed", () => {
    assert.equal(
      femaleQuotaBlocksJoin({
        requiredFemale: 2,
        currentFemaleCount: 1,
        currentMemberCount: 3,
        maxTeamSize: 4,
        joinerGender: "female",
      }),
      false,
    );
  });
});

describe("teamHelpers size vs event", () => {
  it("accepts sizes within event min/max", () => {
    assert.equal(validateTeamSizeAgainstEvent(2, 2, 5), null);
    assert.equal(validateTeamSizeAgainstEvent(5, 2, 5), null);
  });

  it("rejects sizes outside event limits", () => {
    assert.match(validateTeamSizeAgainstEvent(1, 2, 5) ?? "", /between/);
    assert.match(validateTeamSizeAgainstEvent(6, 2, 5) ?? "", /between/);
  });
});

describe("teamHelpers registration + eligibility", () => {
  it("detects registration entries", () => {
    const event = fakeEvent({
      registrations: [{ user: "aaa111", registeredAt: new Date() }] as never,
    });
    assert.equal(isUserRegisteredForEvent(event, "aaa111"), true);
    assert.equal(isUserRegisteredForEvent(event, "bbb222"), false);
  });

  it("blocks create on unpublished / cancelled / past deadline", () => {
    assert.equal(
      canCreateTeamForEvent(fakeEvent({ isPublished: false })).ok,
      false,
    );
    assert.equal(
      canCreateTeamForEvent(fakeEvent({ status: "cancelled" })).ok,
      false,
    );
    assert.equal(
      canCreateTeamForEvent(
        fakeEvent({
          registrationDeadline: new Date(Date.now() - 864e5),
        }),
      ).ok,
      false,
    );
  });

  it("allows form/join after deadline if event still upcoming", () => {
    const event = fakeEvent({
      registrationDeadline: new Date(Date.now() - 864e5),
    });
    assert.equal(canFormTeamsForEvent(event).ok, true);
    assert.equal(canCreateTeamForEvent(event).ok, false);
  });
});
