import { test, mock, beforeEach } from "node:test";
import assert from "node:assert/strict";

import { byCode } from "../src/languages.ts";

/**
 * Le choix entre les deux moteurs est la logique la plus facile à casser
 * sans s'en apercevoir : tant qu'on a du réseau, un moteur hors ligne
 * défaillant passe inaperçu — et l'inverse épuise le quota du service
 * réseau à chaque mot dicté.
 */

const fr = byCode("fr");
const en = byCode("en");

let mlkitCalls: string[] = [];
let networkCalls: string[] = [];
let mlkitBehaviour: "ok" | "throw" = "ok";
let networkBody: unknown = { responseStatus: 200, responseData: { translatedText: "[reseau]" } };

mock.module("expo-mlkit-translation", {
  namedExports: {
    ExpoMlkitTranslationModule: {
      translate: async (text: string) => {
        mlkitCalls.push(text);
        if (mlkitBehaviour === "throw") throw new Error("modèle indisponible");
        return `[appareil] ${text}`;
      },
      hasDownloadedModel: async () => mlkitBehaviour === "ok",
      getDownloadedModels: async () => [],
      identifyLanguage: async () => null,
    },
  },
});

globalThis.fetch = (async (url: string) => {
  networkCalls.push(String(url));
  return { ok: true, json: async () => networkBody };
}) as unknown as typeof fetch;

const { translate } = await import("../src/translation.ts");

beforeEach(() => {
  mlkitCalls = [];
  networkCalls = [];
  mlkitBehaviour = "ok";
  networkBody = { responseStatus: 200, responseData: { translatedText: "[reseau]" } };
});

test("le moteur de l'appareil est utilisé en premier, sans toucher au réseau", async () => {
  const result = await translate("un chat", fr, en);

  assert.equal(result.engine, "mlkit");
  assert.equal(result.text, "[appareil] un chat");
  assert.deepEqual(networkCalls, [], "le réseau ne doit pas être appelé");
});

test("une phrase déjà traduite ne repasse pas par le moteur", async () => {
  await translate("deux chiens", fr, en);
  assert.equal(mlkitCalls.length, 1);

  const again = await translate("deux chiens", fr, en);
  assert.equal(mlkitCalls.length, 1, "le cache doit répondre");
  assert.equal(again.text, "[appareil] deux chiens");
});

test("si le moteur de l'appareil échoue, le réseau prend le relais", async () => {
  mlkitBehaviour = "throw";

  const result = await translate("trois oiseaux", fr, en);

  assert.equal(result.engine, "network");
  assert.equal(result.text, "[reseau]");
  assert.equal(networkCalls.length, 1);
});

test("un résultat partiel n'appelle JAMAIS le réseau", async () => {
  mlkitBehaviour = "throw";

  const result = await translate("quatre pommes", fr, en, { interim: true });

  assert.equal(result.engine, "none");
  assert.equal(result.text, "");
  assert.deepEqual(networkCalls, [], "dicter viderait le quota en quelques secondes");
});

test("le dépassement de quota du service réseau est traité comme un échec", async () => {
  mlkitBehaviour = "throw";
  // Ce service renvoie ses erreurs dans le champ de traduction lui-même.
  networkBody = {
    responseStatus: 200,
    responseData: { translatedText: "MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS" },
  };

  const result = await translate("cinq poires", fr, en);

  assert.equal(result.engine, "none");
  assert.equal(result.text, "", "l'avertissement ne doit pas être lu à voix haute");
});

test("une réponse réseau en erreur ne produit pas de texte", async () => {
  mlkitBehaviour = "throw";
  networkBody = { responseStatus: 403, responseData: { translatedText: "peu importe" } };

  const result = await translate("six prunes", fr, en);
  assert.equal(result.text, "");
});

test("texte vide et langues identiques court-circuitent les moteurs", async () => {
  const empty = await translate("   ", fr, en);
  assert.equal(empty.text, "");

  const same = await translate("sept cerises", fr, fr);
  assert.equal(same.text, "sept cerises", "rien à traduire, on rend le texte tel quel");

  assert.deepEqual(mlkitCalls, []);
  assert.deepEqual(networkCalls, []);
});
