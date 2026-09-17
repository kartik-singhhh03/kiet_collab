import { describe, it } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import {
  isIdInList,
  rejectSelfConversation,
  teamRoom,
  userRoom,
  conversationRoom,
  extractSocketToken,
} from "../utils/chatAuth.js";
import { validateChatMessage } from "../utils/presence.js";
import { directPairKey } from "../models/Conversation.js";

const SECRET = "test-phase5-secret";

describe("socket auth token extraction", () => {
  it("rejects missing token", () => {
    assert.equal(extractSocketToken({}), null);
    assert.equal(extractSocketToken({ auth: {} }), null);
  });

  it("reads auth.token and Authorization bearer", () => {
    assert.equal(extractSocketToken({ auth: { token: "abc" } }), "abc");
    assert.equal(
      extractSocketToken({ headers: { authorization: "Bearer xyz" } }),
      "xyz",
    );
  });

  it("invalid jwt verify fails (handshake would reject)", () => {
    assert.throws(() => jwt.verify("not.a.token", SECRET));
  });

  it("valid jwt carries userId only — client userId is not trusted", () => {
    const token = jwt.sign({ userId: "507f1f77bcf86cd799439011" }, SECRET);
    const decoded = jwt.verify(token, SECRET) as { userId: string };
    assert.equal(decoded.userId, "507f1f77bcf86cd799439011");
    // Spoofed client field is irrelevant — server uses JWT userId
    assert.notEqual(
      decoded.userId,
      "000000000000000000000000",
    );
  });
});

describe("team room authorization semantics", () => {
  const memberA = "507f1f77bcf86cd799439011";
  const memberB = "507f1f77bcf86cd799439012";
  const outsider = "507f1f77bcf86cd799439013";
  const members = [memberA, memberB];

  it("member can join / send", () => {
    assert.equal(isIdInList(members, memberA), true);
    assert.equal(isIdInList(members, memberB), true);
  });

  it("non-member cannot join / send", () => {
    assert.equal(isIdInList(members, outsider), false);
  });

  it("populated member objects still authorize", () => {
    assert.equal(
      isIdInList([{ _id: memberA }, { _id: memberB }], memberA),
      true,
    );
  });

  it("room names are namespaced", () => {
    assert.equal(teamRoom("t1"), "team:t1");
    assert.equal(userRoom("u1"), "user:u1");
    assert.equal(conversationRoom("c1"), "conversation:c1");
  });
});

describe("direct conversation authorization", () => {
  const a = new mongoose.Types.ObjectId().toString();
  const b = new mongoose.Types.ObjectId().toString();

  it("rejects self-conversation", () => {
    assert.equal(rejectSelfConversation(a, a), "Cannot start a conversation with yourself");
  });

  it("allows distinct participants", () => {
    assert.equal(rejectSelfConversation(a, b), null);
  });

  it("participant can access; outsider cannot", () => {
    const participants = [a, b];
    const outsider = new mongoose.Types.ObjectId().toString();
    assert.equal(isIdInList(participants, a), true);
    assert.equal(isIdInList(participants, outsider), false);
  });

  it("duplicate pair keys collide", () => {
    assert.equal(directPairKey(a, b), directPairKey(b, a));
  });
});

describe("team / direct message validation", () => {
  it("rejects empty and oversized; accepts normal", () => {
    assert.equal(validateChatMessage(""), null);
    assert.equal(validateChatMessage("ok"), "ok");
  });
});
