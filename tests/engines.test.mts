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
/** Play Services en cours de mise à jour : le gestionnaire de modèles lève. */
let claudeRepond: string | null = "Claude";
let gestionnaireCasse = false;
/** Modèles que l'API accepte. null = elle les accepte tous. */
let modelesValides: string[] | null = null;
/** Nombre de 503 à rendre avant de répondre normalement. */
let surchargesRestantes = 0;
/** Modèles réellement demandés à l'API, dans l'ordre. */
let modelesAppeles: string[] = [];

/** Le pack hors ligne haute qualité est-il sur le disque ? */
let packSurDisque = false;
/** Ce que le modèle du pack répond. null = il plante. */
let gemmaRepond: string | null = "Gemma";
let invitesGemma: string[] = [];

mock.module("llama.rn", {
  namedExports: {
    initLlama: async () => ({
      completion: async ({ prompt }: { prompt: string }) => {
        appels.push("gemma");
        invitesGemma.push(prompt);
        if (gemmaRepond === null) throw new Error("mémoire insuffisante");
        return { text: ` ${gemmaRepond}\n` };
      },
      stopCompletion: async () => {},
      release: async () => {},
    }),
  },
});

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

// La mémoire écrit sur le disque. On lui en donne un qui n'existe pas :
// ce qui compte ici est son comportement, pas sa persistance.
mock.module("expo-file-system", {
  namedExports: {
    Paths: { document: "/documents" },
    Directory: class {
      constructor(..._args: unknown[]) {}
      create() {}
    },
    File: class {
      exists = false;
      size = 0;
      uri = "file:///documents/pack.gguf";
      constructor(..._args: unknown[]) {
        // Le pack haute qualité : présent ou non selon le test.
        if (String(_args[1]) === "translategemma-4b-it-Q4_K_M.gguf" && packSurDisque) {
          this.exists = true;
          this.size = 2_490_000_000;
        }
      }
      static async downloadFileAsync(_url: string, cible: { size: number }) {
        cible.size = 2_490_000_000;
      }
      async move() {
        packSurDisque = true;
      }
      delete() {}
      create() {
        this.exists = true;
      }
      async text() {
        return "[]";
      }
      async write() {}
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
    modelesAppeles.push(u.match(/models\/([^:]+):/)?.[1] ?? "");
    if (modelesValides) {
      const demande = u.match(/models\/([^:]+):/)?.[1] ?? "";
      if (!modelesValides.includes(demande)) {
        return reponse({ error: { message: `models/${demande} is not found` } }, false, 404);
      }
    }
    if (surchargesRestantes > 0) {
      surchargesRestantes -= 1;
      return reponse(
        { error: { message: "This model is currently experiencing high demand." } },
        false,
        503,
      );
    }
    // 403 : un refus définitif. Ni 500 — que la reprise retenterait, les
    // surcharges ayant leur propre levier — ni 400, qui déclenche la
    // reprise sans budget de réflexion.
    if (geminiRepond === null) return reponse({}, false, 403);
    return reponse({
      candidates: [{ content: { parts: [{ text: geminiRepond }] }, finishReason: "STOP" }],
    });
  }

  if (u.includes("api.anthropic.com")) {
    appels.push("claude");
    if (claudeRepond === null) return reponse({}, false, 403);
    return reponse({ content: [{ type: "text", text: claudeRepond }], stop_reason: "end_turn" });
  }

  if (u.includes("deepl.com")) {
    appels.push("deepl");
    if (deeplRepond === null) return reponse({}, false, 456);
    return reponse({ translations: [{ text: deeplRepond }] });
  }

  // Aucun autre service n'est censé être appelé : la cascade s'arrête à
  // l'embarqué depuis le retrait du moteur de dernier recours.
  appels.push("inattendu");
  return reponse({}, false, 404);
}) as unknown as typeof fetch;

globalThis.fetch = fauxFetch;

const {
  translate,
  viderCache,
  dernierEchecGemini,
  dernierEchecDeepl,
  dernierEchecClaude,
  paireHorsLigne,
  prechargerPaire,
  moteurPrevu,
  chargerMemoire,
  viderMemoire,
} = await import("../src/engines/index.ts");

await chargerMemoire();

const AVEC_CLES: EngineConfig = {
  geminiKey: "cle-gemini",
  geminiModel: "gemini-flash-latest",
  deeplKey: "cle-deepl:fx",
  claudeKey: null,
  claudeModel: "claude-opus-5",
  offlineFirst: false,
};
const SANS_CLE: EngineConfig = {
  geminiKey: null,
  geminiModel: "gemini-flash-latest",
  deeplKey: null,
  claudeKey: null,
  claudeModel: "claude-opus-5",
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

beforeEach(async () => {
  // Sans ce ménage, une phrase mémorisée par un test répondrait à la
  // place du moteur attendu dans le suivant.
  await viderMemoire();
  // Un test peut remplacer fetch pour simuler un cas précis : on le remet
  // en place, sinon les tests suivants héritent de sa version truquée.
  globalThis.fetch = fauxFetch;
  appels = [];
  mlkitRepond = true;
  geminiRepond = "Gemini";
  deeplRepond = "DeepL";
  claudeRepond = "Claude";
  gestionnaireCasse = false;
  modelesValides = null;
  surchargesRestantes = 0;
  modelesAppeles = [];
  viderCache();
});

test("un gestionnaire de modèles en panne ne condamne pas le traducteur embarqué", async () => {
  // Le cas réel : Play Services se met à jour, l'interrogation des modèles
  // lève une fois. L'ancien code en déduisait que le module natif était
  // absent et désactivait l'embarqué pour toute la session — l'application
  // devenait inutilisable hors ligne jusqu'au redémarrage.
  gestionnaireCasse = true;
  assert.equal(
    await paireHorsLigne(fr, en),
    null,
    "l'inventaire étant en panne, la réponse doit être « on ne sait pas », pas « non »",
  );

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

test("quand aucun moteur ne répond, rien n'est inventé", async () => {
  // Il y avait ici un moteur de dernier recours sans clé. Il rendait
  // « Kids are fine » pour « bonjour comment allez-vous » : une phrase
  // confiante et fausse, lue à voix haute à un inconnu. Mieux vaut que
  // l'écran dise franchement qu'il n'a pas pu traduire.
  geminiRepond = null;
  deeplRepond = null;
  mlkitRepond = false;

  const r = await translate(demande(), AVEC_CLES);

  assert.equal(r.text, "", "aucune traduction ne doit sortir");
  assert.equal(r.engine, null);
  assert.deepEqual(appels, ["gemini", "deepl", "mlkit"], "et aucun service de secours");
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
  assert.ok(!appels.includes("inattendu"));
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

test("une traduction soignée nourrit le mode hors ligne", async () => {
  // Le cœur de la promesse : ce que Gemini a bien traduit une fois doit
  // ressortir tel quel quand le réseau disparaît, au lieu de retomber sur
  // le mot à mot de l'embarqué.
  const phrase = demande();

  const enLigne = await translate(phrase, AVEC_CLES);
  assert.equal(enLigne.engine, "gemini");

  viderCache();
  geminiRepond = null;
  deeplRepond = null;

  const horsLigne = await translate({ ...phrase }, AVEC_CLES);

  assert.equal(horsLigne.engine, "memoire", "la mémoire doit passer avant l'embarqué");
  assert.equal(horsLigne.text, "Gemini", "et rendre la phrase soignée d'origine");
});

test("casse et ponctuation finale n'empêchent pas de retrouver une phrase", async () => {
  // Android rend « Pouvez-vous m'aider ? » une fois et « pouvez-vous
  // m'aider » la suivante. Sans normalisation, la mémoire ne servirait
  // presque jamais.
  await translate(demande({ text: "Pouvez-vous m'aider ?" }), AVEC_CLES);

  viderCache();
  geminiRepond = null;
  deeplRepond = null;

  const r = await translate(demande({ text: "pouvez-vous m'aider" }), AVEC_CLES);

  assert.equal(r.engine, "memoire");
});

test("la ponctuation interne reste significative", async () => {
  // « Allons manger, les enfants » et « Allons manger les enfants » ne se
  // traduisent pas de la même façon. Les confondre ferait ressortir, hors
  // réseau, une phrase confiante et fausse — pire qu'un mot à mot avoué.
  await translate(demande({ text: "Allons manger, les enfants" }), AVEC_CLES);

  viderCache();
  geminiRepond = null;
  deeplRepond = null;

  const r = await translate(demande({ text: "Allons manger les enfants" }), AVEC_CLES);

  assert.notEqual(r.engine, "memoire", "deux sens différents ne doivent pas partager un souvenir");
});

test("le mot à mot n'entre jamais en mémoire", async () => {
  // Mémoriser l'embarqué figerait sa médiocrité : la phrase ressortirait
  // approximative pour toujours, même une fois le réseau revenu.
  const phrase = demande();

  const sansCle = await translate(phrase, SANS_CLE);
  assert.equal(sansCle.engine, "mlkit");

  viderCache();
  mlkitRepond = false;

  const ensuite = await translate({ ...phrase }, SANS_CLE);

  assert.equal(ensuite.text, "", "aucun souvenir ne doit exister pour une traduction approximative");
});

test("un nom de modèle périmé ne fait plus tomber Gemini", async () => {
  // Les alias de Google changent. Un nom périmé rend un 404, et le moteur
  // était écarté en silence : la cascade descendait d'un cran sans que
  // rien n'indique qu'il suffisait de corriger un mot.
  modelesValides = ["gemini-2.5-flash"];

  const r = await translate(demande(), { ...AVEC_CLES, geminiModel: "gemini-nexistepas" });

  assert.equal(r.engine, "gemini", "un repli doit prendre le relais");
  assert.equal(r.text, "Gemini");
});

test("une surcharge passagère de Gemini ne fait pas perdre la phrase", async () => {
  // Constaté sur l'appareil : « HTTP 503 — This model is currently
  // experiencing high demand. Spikes in demand are usually temporary. »
  // Le moteur abandonnait au premier refus, alors que le service annonce
  // lui-même que l'incident dure quelques secondes.
  surchargesRestantes = 1;

  const r = await translate(demande(), AVEC_CLES);

  assert.equal(r.engine, "gemini", "la reprise doit aboutir");
  assert.equal(r.text, "Gemini");
});

test("une surcharge qui persiste finit par rendre la main", async () => {
  // Trois refus : l'appel initial et les deux reprises. On ne s'acharne
  // pas — en conversation, mieux vaut rendre la main que faire attendre.
  surchargesRestantes = 99;

  const r = await translate(demande(), { ...AVEC_CLES, deeplKey: null });

  assert.notEqual(r.engine, "gemini");
  assert.equal(appels.filter((a) => a === "gemini").length, 3);
});

test("un inventaire en panne n'empêche plus de préparer le hors-ligne", async () => {
  // Constaté sur l'appareil : hasDownloadedModel lève une
  // NullPointerException à chaque appel, le module natif n'étant pas
  // compatible avec cette version d'Expo. S'y fier revenait à déclarer
  // les modèles absents pour toujours, et plus aucun téléchargement ne
  // pouvait réussir aux yeux de l'application.
  gestionnaireCasse = true;
  mlkitRepond = true;

  assert.equal(
    await prechargerPaire(fr, en),
    true,
    "la traduction sonde fait preuve, à défaut d'inventaire",
  );
});

test("corriger le réglage du modèle reprend la main sur le repli", async () => {
  // Le repli était retenu pour toute la session, sans égard au réglage :
  // le champ « Modèle Gemini » devenait inerte, et une valeur corrigée à
  // la main n'était plus jamais essayée.
  modelesValides = ["gemini-2.5-flash"];
  await translate(demande(), { ...AVEC_CLES, geminiModel: "gemini-perime" });

  modelesAppeles = [];
  modelesValides = ["gemini-2.0-flash"];

  await translate(demande(), { ...AVEC_CLES, geminiModel: "gemini-2.0-flash" });

  assert.equal(
    modelesAppeles[0],
    "gemini-2.0-flash",
    "la valeur saisie doit être essayée en premier, pas le repli d'avant",
  );
});

test("Claude prend le relais quand les paliers gratuits flanchent", async () => {
  // Sa raison d'être : le palier gratuit de Gemini rend des 503 aux
  // heures de pointe, et deux services ne saturent pas en même temps.
  geminiRepond = null;
  deeplRepond = null;

  const r = await translate(demande(), { ...AVEC_CLES, claudeKey: "cle-claude" });

  assert.equal(r.engine, "claude");
  assert.equal(r.text, "Claude");
});

test("Claude reste derrière les moteurs gratuits", async () => {
  // Il est facturé à l'usage : il ne doit pas passer devant Gemini quand
  // celui-ci répond.
  const r = await translate(demande(), { ...AVEC_CLES, claudeKey: "cle-claude" });

  assert.equal(r.engine, "gemini");
  assert.ok(!appels.includes("claude"), "aucun appel facturé tant que le gratuit répond");
});

test("sans réponse, l'écran dit si c'est le délai ou la connexion", async () => {
  globalThis.fetch = (async () => {
    throw new TypeError("Network request failed");
  }) as unknown as typeof fetch;

  await translate(demande(), { ...AVEC_CLES, deeplKey: null, claudeKey: null });

  assert.match(dernierEchecGemini() ?? "", /Connexion impossible : Network request failed/);
});

test("la phrase finale ne reprend pas l'aperçu approximatif de la dictée", async () => {
  // Le dernier aperçu et la phrase finale ont très souvent le même texte.
  // Le cache rendait alors le mot à mot de l'aperçu, sans jamais appeler
  // le moteur soigné : une clé configurée ne servait presque à rien.
  const texte = "bonjour comment allez-vous";
  await translate(demande({ text: texte, interim: true }), AVEC_CLES);

  const r = await translate(demande({ text: texte }), AVEC_CLES);

  assert.equal(r.engine, "gemini");
});

test("un repli passager sur l'embarqué n'est pas resservi une fois le réseau revenu", async () => {
  const texte = "où est la gare";
  geminiRepond = null;
  deeplRepond = null;
  assert.equal((await translate(demande({ text: texte }), AVEC_CLES)).engine, "mlkit");

  geminiRepond = "Gemini";
  assert.equal((await translate(demande({ text: texte }), AVEC_CLES)).engine, "gemini");
});

test("un 400 étranger à la réflexion ne la rallume pas pour toute la session", async () => {
  // Gemini rend 400 pour une clé invalide. L'ancien code en concluait que
  // le modèle refusait `thinkingConfig` et ne le renvoyait plus jamais.
  const corps: string[] = [];
  let refuse = true;
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    corps.push(String(init.body));
    return refuse
      ? reponse({ error: { message: "API key not valid" } }, false, 400)
      : reponse({ candidates: [{ content: { parts: [{ text: "ok" }] }, finishReason: "STOP" }] });
  }) as unknown as typeof fetch;

  const config = { ...AVEC_CLES, deeplKey: null };
  await translate(demande(), config);
  refuse = false;
  corps.length = 0;
  await translate(demande(), config);

  assert.match(corps[0], /thinkingBudget/);
});

test("une réponse Gemini tronquée n'est pas lue à voix haute", async () => {
  globalThis.fetch = (async (url: string) =>
    String(url).includes("generativelanguage")
      ? reponse({ candidates: [{ content: { parts: [{ text: "Hello, how" }] }, finishReason: "MAX_TOKENS" }] })
      : reponse({ translations: [{ text: "DeepL" }] })) as unknown as typeof fetch;

  const r = await translate(demande(), AVEC_CLES);

  assert.equal(r.engine, "deepl");
});

test("une traduction de Claude est gardée pour le hors-ligne", async () => {
  // Claude rend une phrase aussi soignée que Gemini : la jeter privait la
  // mémoire de tout ce qui était traduit pendant une panne des gratuits.
  const phrase = demande({ text: "où puis-je acheter un billet" });
  geminiRepond = null;
  deeplRepond = null;
  await translate(phrase, { ...AVEC_CLES, claudeKey: "cle-claude" });

  const horsLigne = await translate({ ...phrase }, SANS_CLE);

  assert.equal(horsLigne.engine, "memoire");
  assert.equal(horsLigne.text, "Claude");
});

// --- Pack hors ligne haute qualité ----------------------------------------

const { verifierPack, telechargerPack, packGemma } = await import("../src/engines/gemma.ts");

test("sans le pack, rien ne change : l'embarqué traduit", async () => {
  packSurDisque = false;
  verifierPack();

  const r = await translate(demande({ text: "sans pack" }), SANS_CLE);

  assert.equal(r.engine, "mlkit");
  assert.ok(!appels.includes("gemma"));
});

test("le pack téléchargé traduit la phrase finale avant l'embarqué", async () => {
  await telechargerPack();
  assert.equal(packGemma.get().present, true);
  invitesGemma = [];

  const r = await translate(demande({ text: "où est la gare" }), SANS_CLE);

  assert.equal(r.engine, "gemma");
  assert.equal(r.text, "Gemma");
  // La consigne officielle du modèle, au saut de ligne près.
  assert.equal(
    invitesGemma[0],
    "<start_of_turn>user\nYou are a professional French (fr) to English (en) translator. " +
      "Your goal is to accurately convey the meaning and nuances of the original French text " +
      "while adhering to English grammar, vocabulary, and cultural sensitivities.\n" +
      "Produce only the English translation, without any additional explanations or commentary. " +
      "Please translate the following French text into English:\n\n\n" +
      "où est la gare<end_of_turn>\n<start_of_turn>model\n",
  );
});

test("le pack ne traduit jamais pendant la dictée, et passe après les moteurs en ligne", async () => {
  packSurDisque = true;
  verifierPack();

  const apercu = await translate(demande({ text: "aperçu", interim: true }), SANS_CLE);
  assert.equal(apercu.engine, "mlkit");

  const enLigne = await translate(demande({ text: "en ligne" }), AVEC_CLES);
  assert.equal(enLigne.engine, "gemini");
  assert.ok(!appels.includes("gemma"));
});

test("si le pack plante, l'embarqué reprend la phrase", async () => {
  packSurDisque = true;
  verifierPack();
  gemmaRepond = null;

  const r = await translate(demande({ text: "pack en panne" }), SANS_CLE);

  gemmaRepond = "Gemma";
  packSurDisque = false;
  verifierPack();
  assert.equal(r.engine, "mlkit");
});

test("un refus de DeepL est expliqué, comme pour Gemini et Claude", async () => {
  // Une clé DeepL refusée ou un quota épuisé ne laissaient aucune trace :
  // l'écran disait seulement de vérifier le réseau.
  geminiRepond = null;
  deeplRepond = null;

  await translate(demande(), AVEC_CLES);
  assert.match(dernierEchecDeepl() ?? "", /Quota DeepL/);

  deeplRepond = "DeepL";
  await translate(demande(), AVEC_CLES);
  assert.equal(dernierEchecDeepl(), null, "un succès efface l'ancien motif");
});

test("un réseau qui ne répond pas ne fait pas attendre trois délais de suite", async () => {
  // Gemini met 13 s à échouer : DeepL et Claude ne sont plus essayés, on
  // passe droit à l'appareil.
  let horloge = 1_000_000;
  const faux = mock.method(Date, "now", () => horloge);
  globalThis.fetch = (async (url: string) => {
    appels.push(String(url).includes("generativelanguage") ? "gemini" : "autre");
    horloge += 13_000;
    throw new TypeError("Network request failed");
  }) as unknown as typeof fetch;

  try {
    const r = await translate(demande(), { ...AVEC_CLES, claudeKey: "cle-claude" });
    assert.equal(r.engine, "mlkit");
    assert.deepEqual(appels, ["gemini", "mlkit"]);
  } finally {
    faux.mock.restore();
  }
});

test("une réponse de Claude coupée n'est pas prise pour une traduction", async () => {
  globalThis.fetch = (async () =>
    reponse({ content: [{ type: "text", text: "Hello, how" }], stop_reason: "max_tokens" })) as unknown as typeof fetch;

  const r = await translate(demande(), { ...SANS_CLE, claudeKey: "cle-claude" });

  assert.equal(r.engine, "mlkit");
  assert.match(dernierEchecClaude() ?? "", /coupée/);
});
