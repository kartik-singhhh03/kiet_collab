import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { roleGuard } from "../middleware/roleGuard.js";
import type { Request, Response } from "express";

function mockRes() {
  const res = {
    statusCode: 200,
    body: null as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res as unknown as Response & { statusCode: number; body: unknown };
}

describe("roleGuard", () => {
  it("rejects unauthenticated requests", () => {
    const guard = roleGuard("admin");
    const req = {} as Request;
    const res = mockRes();
    let nextCalled = false;
    guard(req, res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 401);
  });

  it("forbids a student from admin routes using the JWT user role", () => {
    const guard = roleGuard("admin");
    const req = { user: { role: "student" } } as unknown as Request;
    const res = mockRes();
    let nextCalled = false;
    guard(req, res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 403);
  });

  it("allows an admin through", () => {
    const guard = roleGuard("admin");
    const req = { user: { role: "admin" } } as unknown as Request;
    const res = mockRes();
    let nextCalled = false;
    guard(req, res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
  });
});
