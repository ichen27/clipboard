import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { fileName, files } from "../scripts/sample.mjs";

test("the sample in docs/sample/ is what the app writes today", async () => {
  for (const [name, text] of Object.entries(files()))
    assert.equal(await readFile(new URL(`../docs/sample/${name}`, import.meta.url), "utf8"), text, `${name}: run node scripts/sample.mjs`);
});

test("the sample CSV shows the cases a spreadsheet gets wrong", async () => {
  const text = files()[fileName];
  assert.equal(fileName, "fall-retreat-survey-answers-2026-12-07.csv");
  assert.ok(text.startsWith("﻿When,Who,What should we call you?,"));
  assert.ok(text.includes("T-shirt size (removed)\r\n"));
  assert.ok(text.includes(',"No nuts, please.\nI can drive.",M\r\n'));
  assert.ok(text.includes(',"Call it ""the cabin weekend"", not a retreat.",\r\n'));
  assert.ok(text.includes(",Émilie Ångström,Émilie,Sunday,,No,,2,,,'=1+1,\r\n"));
  assert.ok(text.includes(",'+1 315 555 0100 is my number, if plans change,\r\n") || text.includes(',"\'+1 315 555 0100 is my number, if plans change",\r\n'));
  assert.ok(text.includes(",Priya 🎉,,,Yes,4.5,,2026-12-19,,,\r\n"));
});
