import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeTag,
  normalizeTags,
  validateQuestionInput,
  validateAnswerBody,
  toggleVoteIds,
  reputationKey,
  amountFor,
  FORUM_REPUTATION,
  isModerator,
} from "../utils/forumRules.js";

describe("forum tags", () => {
  it("normalizes case and whitespace variants to one tag", () => {
    assert.equal(normalizeTag("React"), "react");
    assert.equal(normalizeTag(" REACT "), "react");
    assert.equal(normalizeTag("react"), "react");
  });

  it("dedupes and caps tag count", () => {
    const tags = normalizeTags([
      "React",
      "react",
      " REACT ",
      "Node.js",
      "a",
      "b",
      "c",
      "d",
    ]);
    assert.deepEqual(tags.slice(0, 2), ["react", "node.js"]);
    assert.ok(tags.length <= 5);
  });
});

describe("forum question validation", () => {
  it("rejects short title/body and missing tags", () => {
    const bad = validateQuestionInput({
      title: "short",
      body: "too short",
      tags: [],
    });
    assert.equal(bad.ok, false);

    const ok = validateQuestionInput({
      title: "How do I fix MongoDB connection on Render?",
      body: "I get MongoServerSelectionError when deploying. Here are details…",
      tags: ["MongoDB", "Node.js"],
    });
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.tags.includes("mongodb"), true);
    }
  });
});

describe("forum answer validation", () => {
  it("rejects empty/short answers", () => {
    assert.equal(validateAnswerBody("hi").ok, false);
    assert.equal(
      validateAnswerBody("This is a sufficiently long answer body.").ok,
      true,
    );
  });
});

describe("forum voting helpers", () => {
  it("toggles vote deterministically without duplicates", () => {
    let { next, added } = toggleVoteIds([], "u1");
    assert.equal(added, true);
    assert.deepEqual(next, ["u1"]);
    ({ next, added } = toggleVoteIds(next, "u1"));
    assert.equal(added, false);
    assert.deepEqual(next, []);
    ({ next, added } = toggleVoteIds(["u1"], "u2"));
    assert.equal(added, true);
    assert.ok(next.includes("u1") && next.includes("u2"));
  });
});

describe("forum reputation keys & amounts", () => {
  it("uses stable unique keys and centralized amounts", () => {
    assert.equal(
      reputationKey("question_upvote", {
        questionId: "q1",
        actorId: "a1",
      }),
      "question_upvote:q1:a1",
    );
    assert.equal(
      reputationKey("answer_accepted", {
        questionId: "q1",
        actorId: "author",
      }),
      "answer_accepted:q1",
    );
    assert.equal(amountFor("question_upvote"), FORUM_REPUTATION.QUESTION_UPVOTE);
    assert.equal(amountFor("answer_upvote"), FORUM_REPUTATION.ANSWER_UPVOTE);
    assert.equal(amountFor("answer_accepted"), FORUM_REPUTATION.ANSWER_ACCEPTED);
  });

  it("documents expected toggle reputation net effect", () => {
    // upvote then unvote → net 0
    let rep = 0;
    rep += FORUM_REPUTATION.QUESTION_UPVOTE;
    rep -= FORUM_REPUTATION.QUESTION_UPVOTE;
    assert.equal(rep, 0);

    // accept switch: reverse old (+remove), apply new
    let authorB = FORUM_REPUTATION.ANSWER_ACCEPTED;
    let authorC = 0;
    authorB -= FORUM_REPUTATION.ANSWER_ACCEPTED;
    authorC += FORUM_REPUTATION.ANSWER_ACCEPTED;
    assert.equal(authorB, 0);
    assert.equal(authorC, FORUM_REPUTATION.ANSWER_ACCEPTED);
  });
});

describe("forum moderation roles", () => {
  it("allows admin/faculty only", () => {
    assert.equal(isModerator("admin"), true);
    assert.equal(isModerator("faculty"), true);
    assert.equal(isModerator("student"), false);
    assert.equal(isModerator("judge"), false);
  });
});
