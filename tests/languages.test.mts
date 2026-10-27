import { test } from "node:test";
import assert from "node:assert/strict";

import {
  LANGUAGES,
  byCode,
  matchesLocale,
  DEFAULT_BOTTOM,
  DEFAULT_TOP,
} from "../src/languages.ts";

/**
 * La table des langues est le point le plus fragile du projet : trois
 * systèmes de codes qui ne se recouvrent pas, et une erreur ne se verrait
 * qu'au moment où quelqu'un choisit la langue concernée, sur l'appareil.
 */

test("la table couvre les 59 langues de ML Kit, sans doublon", () => {
  assert.equal(LANGUAGES.length, 59);

  const codes = LANGUAGES.map((l) => l.mlkit);
  assert.equal(new Set(codes).size, codes.length, "code de traduction en double");

  const locales = LANGUAGES.map((l) => l.stt);
  assert.equal(new Set(locales).size, locales.length, "locale vocale en double");
});

test("aucune entrée incomplète", () => {
  for (const l of LANGUAGES) {
    assert.ok(l.mlkit && l.stt && l.tts && l.label && l.native && l.flag, `incomplète : ${l.mlkit}`);
  }
});

test("les codes qui divergent entre traduction et voix sont corrects", () => {
  // Ce sont les trois cas où une correspondance naïve serait fausse.
  assert.equal(byCode("no").stt, "nb-NO", "norvégien : ML Kit dit no, la voix veut nb-NO");
  assert.equal(byCode("tl").stt, "fil-PH", "tagalog : ML Kit dit tl, la voix veut fil-PH");
  assert.equal(byCode("he").stt, "he-IL", "hébreu");
});

test("les deux langues par défaut sont distinctes", () => {
  assert.equal(DEFAULT_TOP.mlkit, "en");
  assert.equal(DEFAULT_BOTTOM.mlkit, "fr");
  assert.notEqual(DEFAULT_TOP.mlkit, DEFAULT_BOTTOM.mlkit);
});

test("byCode refuse un code inconnu au lieu de renvoyer undefined", () => {
  assert.throws(() => (byCode as (c: string) => unknown)("xx"));
});

test("matchesLocale accepte les formes réellement renvoyées par Android", () => {
  const fr = byCode("fr");

  // Les appareils écrivent la même locale de plusieurs façons.
  assert.ok(matchesLocale(fr, "fr-FR"));
  assert.ok(matchesLocale(fr, "fr_FR"), "forme avec underscore");
  assert.ok(matchesLocale(fr, "FR-FR"), "forme en majuscules");
  assert.ok(matchesLocale(fr, "fr"), "langue seule, sans pays");
  assert.ok(matchesLocale(fr, "fr-CA"), "autre pays, même langue");

  assert.ok(!matchesLocale(fr, "en-US"), "une autre langue ne doit pas correspondre");

  const no = byCode("no");
  assert.ok(matchesLocale(no, "nb-NO"));
  assert.ok(matchesLocale(no, "nb_NO"));
});

test("les langues de droite à gauche sont marquées", () => {
  const rtl = LANGUAGES.filter((l) => l.rtl)
    .map((l) => l.mlkit)
    .sort();
  assert.deepEqual(rtl, ["ar", "fa", "he", "ur"]);
});
