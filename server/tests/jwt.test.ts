import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { signToken, verifyToken } from "../utils/jwt.js";

describe("jwt helpers", () => {
  before(() => {
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || "test-secret-please-change";
  });

  it("signs and verifies a userId-only payload", () => {
    const token = signToken("user-123");
    const decoded = verifyToken(token);
    assert.equal(decoded.userId, "user-123");
    assert.equal("role" in decoded, false);
  });

  it("rejects a tampered token", () => {
    const token = signToken("user-123");
    assert.throws(() => verifyToken(token + "x"));
  });
});
