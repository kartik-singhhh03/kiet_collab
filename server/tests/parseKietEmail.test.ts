import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseKietEmail,
  isKietDomain,
  canonicalBranch,
  KIET_EMAIL_REGEX,
} from "../utils/parseKietEmail.js";

describe("parseKietEmail", () => {
  it("parses a valid student email and derives branch + batch years", () => {
    const parsed = parseKietEmail("Ananya.2327csit1113@KIET.EDU");
    assert.equal(parsed.library_prefix, "2327");
    assert.equal(parsed.branch, "csit");
    assert.equal(parsed.canonicalBranch, "CSIT");
    assert.equal(parsed.library_suffix, "1113");
    assert.equal(parsed.library_id, "2327CSIT1113");
    assert.equal(parsed.batch_start_year, 2023);
    assert.equal(parsed.batch_end_year, 2027);
  });

  it("rejects non-kiet domains", () => {
    assert.throws(
      () => parseKietEmail("student@gmail.com"),
      /@kiet\.edu/,
    );
  });

  it("rejects emails that only match the domain but not the student pattern", () => {
    assert.throws(
      () => parseKietEmail("hod.cs@kiet.edu"),
      /Invalid KIET email format/,
    );
  });

  it("rejects unknown branch codes", () => {
    assert.throws(
      () => parseKietEmail("ananya.2327xyz1113@kiet.edu"),
      /Unknown branch code/,
    );
  });

  it("rejects 0000 batch prefixes", () => {
    assert.throws(
      () => parseKietEmail("ananya.0000csit1113@kiet.edu"),
      /Invalid batch/,
    );
  });

  it("isKietDomain accepts faculty-style addresses", () => {
    assert.equal(isKietDomain("admin@kiet.edu"), true);
    assert.equal(isKietDomain("admin@gmail.com"), false);
    assert.equal(KIET_EMAIL_REGEX.test("admin@kiet.edu"), false);
  });

  it("canonicalBranch maps email codes onto profile vocabulary", () => {
    assert.equal(canonicalBranch("cseai"), "CSE-AI");
    assert.equal(canonicalBranch("mech"), "ME");
  });
});
