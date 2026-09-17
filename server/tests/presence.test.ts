import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addOnlineUser,
  removeOnlineUser,
  isUserOnline,
  validateChatMessage,
} from "../utils/presence.js";
import { directPairKey } from "../models/Conversation.js";

describe("presence multi-socket", () => {
  it("stays online when one of two sockets disconnects", () => {
    const map = new Map<string, Set<string>>();
    assert.equal(addOnlineUser(map, "u1", "s1"), true);
    assert.equal(addOnlineUser(map, "u1", "s2"), false);
    assert.equal(isUserOnline(map, "u1"), true);
    assert.equal(removeOnlineUser(map, "u1", "s1"), false);
    assert.equal(isUserOnline(map, "u1"), true);
    assert.equal(removeOnlineUser(map, "u1", "s2"), true);
    assert.equal(isUserOnline(map, "u1"), false);
  });

  it("single socket offline on disconnect", () => {
    const map = new Map<string, Set<string>>();
    addOnlineUser(map, "u2", "a");
    assert.equal(removeOnlineUser(map, "u2", "a"), true);
  });
});

describe("chat message validation", () => {
  it("rejects empty / whitespace / oversized", () => {
    assert.equal(validateChatMessage(""), null);
    assert.equal(validateChatMessage("   "), null);
    assert.equal(validateChatMessage("x".repeat(2001)), null);
    assert.equal(validateChatMessage(" hello "), "hello");
  });
});

describe("direct conversation pair key", () => {
  it("is order-independent", () => {
    assert.equal(directPairKey("a", "b"), directPairKey("b", "a"));
    assert.notEqual(directPairKey("a", "b"), directPairKey("a", "c"));
  });

  it("rejects self conceptually by unequal ids in callers", () => {
    assert.equal(directPairKey("x", "x"), "x:x");
  });
});
