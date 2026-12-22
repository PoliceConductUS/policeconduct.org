import assert from "node:assert/strict";
import { test } from "node:test";
import { requireTrainingPage } from "./personnel-training.js";

const topics = new Map([["training", { path: "/personnel/a/training/" }]]);

test("passes a person with no courses", () => {
  assert.doesNotThrow(() => requireTrainingPage("p1", [], new Map()));
});

test("passes a person with courses and a training page", () => {
  assert.doesNotThrow(() => requireTrainingPage("p1", [{ id: "c1" }], topics));
});

test("throws for courses with no published training page", () => {
  assert.throws(
    () => requireTrainingPage("p1", [{ id: "c1" }], new Map()),
    /Personnel p1 has courses but no published training page\./,
  );
});
