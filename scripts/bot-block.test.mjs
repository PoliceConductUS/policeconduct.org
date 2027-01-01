import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BOT_BLOCK_ERROR, isBotBlock } from "../src/lib/client/bot-block.js";

test("the forms API still replies with the text the page treats as a bot block", async () => {
  const api = await readFile(
    new URL(
      "../infrastructure/bootstrap-policeconduct/lambdas/forms-api/index.mjs",
      import.meta.url,
    ),
    "utf8",
  );
  assert.ok(api.includes(`error: ${JSON.stringify(BOT_BLOCK_ERROR)}`));
});

test("only the low-score reply is a bot block", () => {
  assert.equal(isBotBlock(BOT_BLOCK_ERROR), true);
  assert.equal(isBotBlock("Invalid reCAPTCHA token."), false);
  assert.equal(isBotBlock("Failed to verify reCAPTCHA Enterprise."), false);
  assert.equal(isBotBlock(""), false);
});
