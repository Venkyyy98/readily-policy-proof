import { test } from "node:test";
import assert from "node:assert/strict";
import { check, checkList } from "../lib/answer";
import { guideTopic, realOnly } from "../lib/guide";
import { parseQuestions } from "../lib/questions";
import { quoteIsOnPage } from "../lib/verify";

const page = { policy_no: "GG.1", page_no: 2, content: "The plan shall respond\nwithin “twenty-four” (24) hours." };
const quote = 'The plan shall respond within "twenty-four" (24) hours.';
const out = { answer: "Yes" as const, source: 1, quote, reason: "r" };

test("quote matches across line breaks and curly quotes", () => assert.ok(quoteIsOnPage(quote, page.content)));
test("reworded quote is rejected", () => assert.ok(!quoteIsOnPage("The plan shall respond in one day.", page.content)));
test("very short quote is rejected", () => assert.ok(!quoteIsOnPage("The plan", page.content)));

test("made-up quote never becomes Yes", () => {
  const r = check({ ...out, quote: "The plan always responds immediately." }, [page]);
  assert.equal(r.answer, "Needs Review");
  assert.equal(r.quote, null);
});
test("wrong page number is corrected", () => {
  const other = { policy_no: "GG.2", page_no: 9, content: "Something else entirely." };
  assert.equal(check(out, [other, page]).policy_no, "GG.1");
});
test("No carries no quote", () => assert.equal(check({ ...out, answer: "No" }, [page]).quote, null));

test("unspelled lists need a person", () => {
  const yes = check(out, [page]);
  assert.equal(checkList("Include the four listed considerations?", yes).answer, "Needs Review");
  assert.equal(checkList("Group into the listed revenue codes?", yes).answer, "Needs Review");
  assert.equal(checkList("An initial 90-day period?", yes).answer, "Yes");
});

test("questions are split and page footers removed", () => {
  const q = parseQuestions("1. Does it say A? (Reference: x) 2. Does it say Rev. 08/2023 B? (Reference: y)");
  assert.deepEqual(q.map((x) => x.text), ["Does it say A?", "Does it say B?"]);
});

test("guide rules need a real sentence from the page", () => {
  const items = [{ text: "The MCP must respond.", quote }, { text: "Invented.", quote: "The plan must mail a gift card to everyone." }];
  assert.deepEqual(realOnly(items, page.content, 55).map((r) => r.text), ["The MCP must respond."]);
});
test("guide topic comes from the cover", () =>
  assert.equal(guideTopic("1 \nCALAIM \nENHANCED CARE \nMANAGEMENT POLICY \nGUIDE \nUpdated January 2026"), "ENHANCED CARE MANAGEMENT"));
