import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  validateProfilePayload,
  buildProfileUpdates,
  hasRequiredOnboardingFields,
  isOnboardingComplete,
  stripForbiddenFields,
  normaliseProfileBody,
  normaliseArray,
} from "../utils/profile.js";

describe("profile validation", () => {
  it("accepts available | busy | away and rejects other statuses", () => {
    assert.equal(
      validateProfilePayload({ availability_status: "busy" }),
      null,
    );
    assert.equal(
      validateProfilePayload({ availability_status: "online" }),
      "availability_status must be available, busy, or away",
    );
  });

  it("validates github, linkedin and website fields", () => {
    assert.equal(validateProfilePayload({ github_url: "ananya-dev" }), null);
    assert.equal(
      validateProfilePayload({ github_url: "https://github.com/ananya-dev" }),
      null,
    );
    assert.match(
      validateProfilePayload({ github_url: "https://evil.com/x" }) ?? "",
      /github/,
    );
    assert.match(
      validateProfilePayload({ website_url: "not-a-url" }) ?? "",
      /website/,
    );
  });

  it("strips role, email, password and userId so clients cannot escalate", () => {
    const cleaned = stripForbiddenFields({
      role: "admin",
      email: "attacker@kiet.edu",
      password: "hacked",
      userId: "abc",
      bio: "hello",
    });
    assert.equal(cleaned.role, undefined);
    assert.equal(cleaned.email, undefined);
    assert.equal(cleaned.password, undefined);
    assert.equal(cleaned.userId, undefined);
    assert.equal(cleaned.bio, "hello");
  });

  it("normalises multipart skills[] and passout_year strings", () => {
    const body = normaliseProfileBody({
      "skills[]": ["React", "Go"],
      passout_year: "2027",
      role: "admin",
    });
    assert.deepEqual(body.skills, ["React", "Go"]);
    assert.equal(body.passout_year, 2027);
    assert.equal(body.role, undefined);
  });

  it("builds additive skill updates without trusting empty arrays incorrectly", () => {
    const updates = buildProfileUpdates(
      { addSkills: "Rust,Go", removeSkills: "java" },
      { skills: ["Java", "React"] },
    );
    assert.deepEqual(updates.skills, ["React", "Rust", "Go"]);
  });

  it("normaliseArray splits comma-separated strings", () => {
    assert.deepEqual(normaliseArray("a, b , ,c"), ["a", "b", "c"]);
  });

  it("requires bio or skills before onboarding can complete", () => {
    assert.equal(
      hasRequiredOnboardingFields({
        name: "Ananya",
        branch: "CSIT",
        passout_year: 2027,
      }),
      false,
    );
    assert.equal(
      hasRequiredOnboardingFields({
        name: "Ananya",
        branch: "CSIT",
        passout_year: 2027,
        skills: ["React"],
      }),
      true,
    );
  });

  it("skips onboarding for non-students even without the flag", () => {
    assert.equal(isOnboardingComplete({ role: "admin" }), true);
    assert.equal(
      isOnboardingComplete({ role: "student", onboardingCompleted: false }),
      false,
    );
    assert.equal(
      isOnboardingComplete({ role: "student", onboardingCompleted: true }),
      true,
    );
  });
});
