import assert from "node:assert/strict";
import { test } from "node:test";

import { plusRecente } from "../src/version.ts";

test("une publication au numéro supérieur est une mise à jour", () => {
  assert.equal(plusRecente("v18", 17), true);
});

test("la version installée, ou une plus ancienne, n'en est pas une", () => {
  assert.equal(plusRecente("v17", 17), false);
  assert.equal(plusRecente("v9", 17), false);
});

test("une étiquette illisible ne propose rien", () => {
  for (const e of ["", "1.0.0", "v1.2", "latest", undefined, null, 18]) {
    assert.equal(plusRecente(e, 17), false);
  }
});
