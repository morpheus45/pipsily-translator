import { test, mock, beforeEach } from "node:test";
import assert from "node:assert/strict";

import { byCode } from "../src/languages.ts";
import type { TranslationRequest } from "../src/engines/types.ts";
import type { EngineConfig } from "../src/engines/index.ts";

/**
 * La cascade de moteurs est la pièce la plus facile à casser sans le voir :
 * tant qu'un moteur quelconque répond, l'écran affiche une traduction, et
 * rien ne signale qu'on est tombé deux crans plus bas que prévu.
 */

const fr = byCode("fr");
const en = byCode("en");
const sw = byCode("sw"); // swahili : hors du périmètre de DeepL

let appels: string[] = [];
let mlkitRepond = true;
let geminiRepond: string | null = "Gemini";
let deeplRepond: string | null = "DeepL";
let mymemoryRepond: string | null = "Secours";
/** Play Services en cours de mise à jour : le gestionnaire de modèles lève. */
let gestionnaireCasse = false;

mock.module("expo-mlkit-translation", {
  namedExports: {
    ExpoMlkitTranslationModule: {
      translate: async (texte: string) => {
        appels.push("mlkit");
        if (!mlkitRepond) throw new Error("indisponible");
        return `MLKit(${texte})`;
      },
      hasDownloadedModel: async () => {
        if (gestionnaireCasse) throw new Error("play services indisponible");
        return mlkitRepond;
      },
      getDownloadedModels: async () => [],
      identifyLanguage: async () => null,
    },
  },
});

function reponse(corps: unknown, ok = true, status = 200) {
  return { ok, status, json: async () => corps } as unknown as Response;
}

const fauxFetch = (async (url: string) => {
  const u = String(url);

  if (u.includes("generativelanguage")) {
    appels.push("gemini");
    if (geminiRepond === null) return reponse({}, false, 500);
    return reponse({
      candidates: [{ content: { parts: [{ text: geminiRepond }] }, finishReason: "STOP" }],
    });
  }

  if (u.includes("deepl.com")) {
    appels.push("deepl");
    if (deeplRepond === null) return reponse({}, false, 456);
    return reponse({ translations: [{ text: deeplRepond }] });
  }

  appels.push("mymemory");
  if (mymemoryRepond === null) return reponse({}, false, 500);
  return reponse({ responseStatus: 200, responseData: { translatedText: mymemoryRepond } });
}) as unknown as typeof fetch;

globalThis.fetch = fauxFetch;

const { translate, viderCache, paireHorsLigne, moteurPrevu } = await import(
  "../src/engines/index.ts"
);

const AVEC_CLES: EngineConfig = {
  geminiKey: "cle-gemini",
  geminiModel: "gemini-flash-latest",
  deeplKey: "cle-deepl:fx",
  offlineFirst: false,
};
const SANS_CLE: EngineConfig = {
  geminiKey: null,
  geminiModel: "gemini-flash-latest",
  deeplKey: null,
  offlineFirst: false,
};

let n = 0;
function demande(partiel: Partial<TranslationRequest> = {}): TranslationRequest {
  // Un texte différent à chaque appel : sinon le cache masquerait la cascade.
  return {
    text: `phrase numéro ${++n}`,
    from: fr,
    to: en,
    context: [],
    formality: "auto",
    interim: false,
    ...partiel,
  };
}

beforeEach(() => {
  // Un test peut remplacer fetch pour simuler un cas précis : on le remet
  // en place, sinon les tests suivants héritent de sa version truquée.
  globalThis.fetch = fauxFetch;
  appels = [];
  mlkitRepond = true;
  geminiRepond = "Gemini";
  deeplRepond = "DeepL";
  mymemoryRepond = "Secours";
  gestionnaireCasse = false;
  viderCache();
});

test("un gestionnaire de modèles en panne ne condamne pas le traducteur embarqué", async () => {
  // Le cas réel : Play Services se met à jour, l'interrogation des modèles
  // lève une fois. L'ancien code en déduisait que le module natif était
  // absent et désactivait l'embarqué pour toute la session — l'application
  // devenait inutilisable hors ligne jusqu'au redémarrage.
  gestionnaireCasse = true;
  assert.equal(await paireHorsLigne(fr, en), false, "on ne peut rien affirmer pendant la panne");

  gestionnaireCasse = false;
  const r = await translate(demande(), SANS_CLE);

  assert.equal(r.engine, "mlkit", "l'embarqué doit redevenir utilisable une fois l'incident passé");
});

test("avec une clé, le moteur de qualité passe avant l'embarqué", async () => {
  const r = await translate(demande(), AVEC_CLES);

  assert.equal(r.engine, "gemini");
  assert.deepEqual(appels, ["gemini"], "aucun autre moteur ne doit être sollicité");
});

test("si le meilleur moteur échoue, le suivant prend le relais, dans l'ordre", async () => {
  geminiRepond = null;

  const r = await translate(demande(), AVEC_CLES);

  assert.equal(r.engine, "deepl");
  assert.deepEqual(appels, ["gemini", "deepl"]);
});

test("la cascade descend jusqu'au dernier recours", async () => {
  geminiRepond = null;
  deeplRepond = null;
  mlkitRepond = false;

  const r = await translate(demande(), AVEC_CLES);

  assert.equal(r.engine, "mymemory");
  assert.deepEqual(appels, ["gemini", "deepl", "mlkit", "mymemory"]);
});

test("sans aucune clé, on part directement sur l'embarqué", async () => {
  const r = await translate(demande(), SANS_CLE);

  assert.equal(r.engine, "mlkit");
  assert.deepEqual(appels, ["mlkit"], "ni Gemini ni DeepL ne doivent être appelés sans clé");
});

test("« hors ligne d'abord » inverse la priorité", async () => {
  const r = await translate(demande(), { ...AVEC_CLES, offlineFirst: true });

  assert.equal(r.engine, "mlkit");
  assert.deepEqual(appels, ["mlkit"]);
});

test("pendant la dictée, seul l'embarqué répond", async () => {
  const r = await translate(demande({ interim: true }), AVEC_CLES);

  assert.equal(r.engine, "mlkit");
  assert.ok(!appels.includes("gemini"), "une API payante par mot dicté serait absurde");
  assert.ok(!appels.includes("deepl"));
  assert.ok(!appels.includes("mymemory"));
});

test("une dictée dont l'embarqué ne veut pas ne bascule pas sur le réseau", async () => {
  mlkitRepond = false;

  const r = await translate(demande({ interim: true }), AVEC_CLES);

  assert.equal(r.text, "");
  assert.deepEqual(appels, ["mlkit"]);
});

test("DeepL est ignoré sur une langue qu'il ne couvre pas", async () => {
  geminiRepond = null;

  const r = await translate(demande({ to: sw }), AVEC_CLES);

  assert.ok(!appels.includes("deepl"), "le swahili n'est pas pris en charge par DeepL");
  assert.equal(r.engine, "mlkit");
});

test("le modèle peut encadrer sa réponse : elle est nettoyée", async () => {
  for (const [brut, attendu] of [
    ['"Where is the station?"', "Where is the station?"],
    ["«  Bonjour  »", "Bonjour"],
    ["Traduction : Good morning", "Good morning"],
    ["```\nHello there\n```", "Hello there"],
  ] as const) {
    viderCache();
    geminiRepond = brut;
    const r = await translate(demande(), AVEC_CLES);
    assert.equal(r.text, attendu, `nettoyage de ${JSON.stringify(brut)}`);
  }
});

test("une réponse tronquée par un filtre est refusée, pas lue à voix haute", async () => {
  globalThis.fetch = (async () =>
    reponse({
      candidates: [{ content: { parts: [{ text: "début de phr" }] }, finishReason: "SAFETY" }],
    })) as unknown as typeof fetch;

  const r = await translate(demande(), {
    ...AVEC_CLES,
    deeplKey: null,
  });

  assert.notEqual(r.engine, "gemini");
});

test("le registre fait partie de la clé de cache", async () => {
  // Même phrase, deux registres : deux traductions distinctes attendues.
  const commun = { text: "tu viens ?", from: fr, to: en, context: [], interim: false };

  geminiRepond = "Are you coming?";
  const familier = await translate({ ...commun, formality: "familier" }, AVEC_CLES);

  geminiRepond = "Will you be joining us?";
  const formel = await translate({ ...commun, formality: "formel" }, AVEC_CLES);

  assert.equal(familier.text, "Are you coming?");
  assert.equal(formel.text, "Will you be joining us?", "le cache ne doit pas confondre les registres");
});

test("texte vide et langues identiques ne sollicitent aucun moteur", async () => {
  const vide = await translate(demande({ text: "   " }), AVEC_CLES);
  assert.equal(vide.text, "");

  const memeLangue = await translate(demande({ text: "bonjour", to: fr }), AVEC_CLES);
  assert.equal(memeLangue.text, "bonjour");

  assert.deepEqual(appels, []);
});

test("l'annonce du prochain moteur suit la couverture réelle de DeepL", async () => {
  // Cette prédiction pilote la ligne d'état. Annoncer « soignée » sur une
  // langue que DeepL ne couvre pas promettait une qualité qui n'arriverait
  // jamais, et le mensonge ne se voyait qu'une fois la phrase dite.
  const seulementDeepl: EngineConfig = { ...SANS_CLE, deeplKey: "cle-deepl:fx" };

  assert.equal(moteurPrevu(demande({ to: en }), seulementDeepl), "deepl");
  assert.equal(
    moteurPrevu(demande({ to: sw }), seulementDeepl),
    "mlkit",
    "hors couverture DeepL, c'est l'embarqué qui prendra la phrase",
  );
});
