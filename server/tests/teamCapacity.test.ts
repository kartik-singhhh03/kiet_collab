import { describe, it } from "node:test";
import assert from "node:assert/strict";

/**
 * Documents the atomic capacity gate used by join + accept:
 *   { members: { $ne: userId }, $expr: { $lt: [{ $size: "$members" }, "$max_team_size"] } }
 *
 * Without a live MongoDB we simulate the condition so race semantics stay explicit.
 */
function wouldAdmit(opts: {
  members: string[];
  max: number;
  candidate: string;
}): boolean {
  const { members, max, candidate } = opts;
  if (members.includes(candidate)) return false;
  if (members.length >= max) return false;
  return true;
}

describe("team capacity race gate (simulated)", () => {
  it("admits only one of two concurrent last-slot candidates", () => {
    const members = ["A", "B", "C"];
    const max = 4;
    const first = wouldAdmit({ members, max, candidate: "B2" });
    // After first succeeds, state updates
    const after = first ? [...members, "B2"] : members;
    const second = wouldAdmit({ members: after, max, candidate: "C2" });
    assert.equal(first, true);
    assert.equal(second, false);
    assert.equal(after.length, max);
  });

  it("rejects duplicate membership", () => {
    assert.equal(
      wouldAdmit({ members: ["A", "B"], max: 4, candidate: "A" }),
      false,
    );
  });
});
