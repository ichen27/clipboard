import assert from "node:assert/strict";
import { test } from "node:test";
import { KINDS, audienceWords, formId, kindWord, linkFor, newId, newQuestion, stateWord } from "../app/parts/form.js";

const ID = /^[a-z0-9]{6,12}$/;

test("the nine kinds of question, in the order they are offered", () => {
  assert.deepEqual(KINDS, [
    { kind: "short", label: "Short answer" },
    { kind: "long", label: "Paragraph" },
    { kind: "one", label: "Choose one" },
    { kind: "any", label: "Choose any" },
    { kind: "yesno", label: "Yes or no" },
    { kind: "number", label: "Number" },
    { kind: "scale", label: "Scale" },
    { kind: "date", label: "Date" },
    { kind: "email", label: "Email address" },
  ]);
  assert.equal(kindWord("any"), "Choose any");
});

test("a new ID is one the server keeps, and no two are alike", () => {
  const made = Array.from({ length: 200 }, newId);
  assert.ok(made.every((id) => ID.test(id)));
  assert.equal(new Set(made).size, 200);
});

test("a new question of each kind is empty and has what its kind needs", () => {
  for (const { kind } of KINDS) {
    const question = newQuestion(kind);
    assert.match(question.id, ID);
    assert.deepEqual(
      { ...question, id: "", choices: undefined },
      {
        id: "",
        kind,
        label: "",
        help: "",
        required: false,
        removed: false,
        choices: undefined,
        ...(kind === "number" ? { min: null, max: null } : {}),
        ...(kind === "scale" ? { top: 5, low: "", high: "" } : {}),
      },
    );
    if (kind === "one" || kind === "any") {
      assert.equal(question.choices.length, 2);
      assert.ok(question.choices.every((choice) => ID.test(choice.id) && choice.label === "" && choice.removed === false));
      assert.notEqual(question.choices[0].id, question.choices[1].id);
    } else assert.equal("choices" in question, false);
  }
  assert.throws(() => newQuestion("essay"), /kind/);
});

test("a form's link goes to the members' screen or the open one", () => {
  const origin = "https://clipboard.apps.example.test";
  assert.equal(linkFor({ id: "3f0c9d2e-7b1a", audience: "members" }, origin), `${origin}/fill?f=3f0c9d2e-7b1a`);
  assert.equal(linkFor({ id: "3f0c9d2e-7b1a", audience: "anyone" }, origin), `${origin}/open/form?f=3f0c9d2e-7b1a`);
});

test("the form an address names is its f", () => {
  assert.equal(formId("?f=3f0c9d2e-7b1a"), "3f0c9d2e-7b1a");
  assert.equal(formId("?x=1&f=abc%20def"), "abc def");
  assert.equal(formId(""), "");
  assert.equal(formId("?g=1"), "");
});

test("a form's state and audience in words", () => {
  assert.deepEqual(["draft", "open", "closed"].map(stateWord), ["Draft", "Open", "Closed"]);
  assert.equal(audienceWords({ audience: "members", named: true }), "For members, with names");
  assert.equal(audienceWords({ audience: "members", named: false }), "For members, anonymous");
  assert.equal(audienceWords({ audience: "anyone", named: false }), "For anyone with the link");
});
