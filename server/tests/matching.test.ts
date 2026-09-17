import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeCompatibility,
  radarCoordinates,
  normalizeTags,
  intersectionDisplay,
  availabilityWeight,
  requiredSkillsMatch,
} from "../utils/matching.js";

describe("matching normalization", () => {
  it("normalizes case and whitespace; dedupes", () => {
    const { set } = normalizeTags(["React", " react ", "REACT", "Node"]);
    assert.equal(set.size, 2);
    assert.ok(set.has("react"));
    assert.ok(set.has("node"));
  });

  it("intersection is case-insensitive", () => {
    assert.deepEqual(
      intersectionDisplay(["React", "Go"], ["react", "python"]),
      ["React"],
    );
  });
});

describe("matching compatibility scores", () => {
  it("identical skill/interest sets score high when available", () => {
    const r = computeCompatibility(
      { skills: ["React", "Node"], interests: ["AI"], availability_status: "available" },
      { skills: ["react", "node"], interests: ["ai"], availability_status: "available" },
    );
    assert.ok(r.compatibilityScore >= 90);
    assert.equal(r.sharedSkills.length, 2);
    assert.equal(r.sharedInterests.length, 1);
  });

  it("no shared skills / interests stays within bounds", () => {
    const r = computeCompatibility(
      { skills: ["React"], interests: ["Web"], availability_status: "available" },
      { skills: ["Verilog"], interests: ["VLSI"], availability_status: "away" },
    );
    assert.ok(r.compatibilityScore >= 0 && r.compatibilityScore <= 100);
    assert.equal(r.sharedSkills.length, 0);
    assert.equal(r.sharedInterests.length, 0);
  });

  it("partial skill overlap is between none and identical", () => {
    const none = computeCompatibility(
      { skills: ["A", "B"], interests: [], availability_status: "available" },
      { skills: ["C", "D"], interests: [], availability_status: "available" },
    );
    const partial = computeCompatibility(
      { skills: ["A", "B"], interests: [], availability_status: "available" },
      { skills: ["A", "C"], interests: [], availability_status: "available" },
    );
    const full = computeCompatibility(
      { skills: ["A", "B"], interests: [], availability_status: "available" },
      { skills: ["A", "B"], interests: [], availability_status: "available" },
    );
    assert.ok(partial.compatibilityScore > none.compatibilityScore);
    assert.ok(full.compatibilityScore > partial.compatibilityScore);
  });

  it("identical interests increase score", () => {
    const a = computeCompatibility(
      { skills: [], interests: ["Hackathons", "AI"], availability_status: "busy" },
      { skills: [], interests: ["hackathons", "ai"], availability_status: "busy" },
    );
    const b = computeCompatibility(
      { skills: [], interests: ["Hackathons", "AI"], availability_status: "busy" },
      { skills: [], interests: ["Music"], availability_status: "busy" },
    );
    assert.ok(a.compatibilityScore > b.compatibilityScore);
  });

  it("empty profiles do not yield NaN", () => {
    const r = computeCompatibility({}, {});
    assert.ok(Number.isFinite(r.compatibilityScore));
    assert.ok(r.compatibilityScore >= 0 && r.compatibilityScore <= 100);
  });

  it("availability weighting prefers available", () => {
    assert.ok(availabilityWeight("available") > availabilityWeight("busy"));
    assert.ok(availabilityWeight("busy") > availabilityWeight("away"));
  });

  it("required team skills are reflected in explanation", () => {
    const r = computeCompatibility(
      { skills: ["React"], interests: [], availability_status: "available" },
      { skills: ["React", "MongoDB"], interests: [], availability_status: "available" },
      { requiredSkills: ["React", "Node", "MongoDB"] },
    );
    assert.equal(r.matchedRequiredSkills.length, 2);
    assert.equal(r.missingRequiredSkills.length, 1);
    assert.ok(r.reasons.some((x) => /required skills/i.test(x)));
  });

  it("requiredSkillsMatch is case-insensitive", () => {
    const m = requiredSkillsMatch(["react"], ["React", "Go"]);
    assert.deepEqual(m.matched, ["React"]);
    assert.deepEqual(m.missing, ["Go"]);
  });

  it("duplicate skills do not inflate score", () => {
    const a = computeCompatibility(
      { skills: ["React", "React", "react"], interests: [], availability_status: "available" },
      { skills: ["React"], interests: [], availability_status: "available" },
    );
    const b = computeCompatibility(
      { skills: ["React"], interests: [], availability_status: "available" },
      { skills: ["React"], interests: [], availability_status: "available" },
    );
    assert.equal(a.compatibilityScore, b.compatibilityScore);
  });

  it("score is deterministic", () => {
    const opts = {
      skills: ["React", "Node"],
      interests: ["AI"],
      availability_status: "available" as const,
    };
    const cand = {
      skills: ["node", "python"],
      interests: ["ai", "ml"],
      availability_status: "busy" as const,
    };
    assert.equal(
      computeCompatibility(opts, cand).compatibilityScore,
      computeCompatibility(opts, cand).compatibilityScore,
    );
  });
});

describe("radar coordinates", () => {
  it("is deterministic for same inputs", () => {
    const a = radarCoordinates("abc123", 82, 0);
    const b = radarCoordinates("abc123", 82, 0);
    assert.deepEqual(a, b);
  });

  it("higher scores map to inner rings", () => {
    assert.equal(radarCoordinates("u1", 95).ring, 0);
    assert.equal(radarCoordinates("u1", 50).ring, 1);
    assert.equal(radarCoordinates("u1", 10).ring, 2);
  });

  it("indexInBand shifts angle deterministically", () => {
    const a = radarCoordinates("same", 70, 0);
    const b = radarCoordinates("same", 70, 3);
    assert.notEqual(a.angle, b.angle);
  });
});
