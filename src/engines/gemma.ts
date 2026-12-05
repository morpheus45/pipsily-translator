import { File, Paths } from "expo-file-system";

import type { Engine, TranslationRequest } from "./types.ts";

/**
 * Pack hors ligne haute qualité : TranslateGemma 4B, sur l'appareil.
 *
 * Un vrai modèle de traduction (Google, janvier 2026), là où le traducteur
 * embarqué n'est prévu que pour des phrases « simples » et passe par
 * l'anglais entre deux autres langues. Le prix : 2,5 Go à télécharger une
 * fois, beaucoup de mémoire vive, et plusieurs secondes par phrase. C'est
 * donc un pack facultatif, et l'embarqué reste le filet si celui-ci
 * manque, échoue ou traîne.
 */

/** Quantification Q4_K_M de la communauté (bullerwins), 2,49 Go. */
const SOURCE =
  "https://huggingface.co/bullerwins/translategemma-4b-it-GGUF/resolve/main/translategemma-4b-it-Q4_K_M.gguf";
const FICHIER = "translategemma-4b-it-Q4_K_M.gguf";
/** En dessous, le fichier est tronqué : le charger ferait planter. */
const TAILLE_MIN = 2_300_000_000;
/** Au-delà, la phrase n'est plus utile en conversation : l'embarqué reprend. */
const DELAI = 20000;

/** Le modèle attend le nom anglais de la langue, puis son code. */
const NOMS: Record<string, string> = {
  fr: "French", en: "English", es: "Spanish", de: "German", it: "Italian",
  pt: "Portuguese", ar: "Arabic", zh: "Chinese", ru: "Russian", ja: "Japanese",
  af: "Afrikaans", sq: "Albanian", be: "Belarusian", bn: "Bengali", bg: "Bulgarian",
  ca: "Catalan", ko: "Korean", ht: "Haitian Creole", hr: "Croatian", da: "Danish",
  eo: "Esperanto", et: "Estonian", fi: "Finnish", gl: "Galician", cy: "Welsh",
  ka: "Georgian", el: "Greek", gu: "Gujarati", he: "Hebrew", hi: "Hindi",
  hu: "Hungarian", id: "Indonesian", ga: "Irish", is: "Icelandic", kn: "Kannada",
  lv: "Latvian", lt: "Lithuanian", mk: "Macedonian", ms: "Malay", mt: "Maltese",
  mr: "Marathi", nl: "Dutch", no: "Norwegian", fa: "Persian", pl: "Polish",
  ro: "Romanian", sk: "Slovak", sl: "Slovenian", sv: "Swedish", sw: "Swahili",
  tl: "Tagalog", ta: "Tamil", cs: "Czech", te: "Telugu", th: "Thai",
  tr: "Turkish", uk: "Ukrainian", ur: "Urdu", vi: "Vietnamese",
};

/**
 * La consigne officielle du modèle, au mot et au saut de ligne près.
 *
 * Elle ne laisse pas de place au contexte ni au registre : s'en écarter
 * sort le modèle de ce pour quoi il a été entraîné.
 */
export function invite(request: TranslationRequest): string {
  const [de, vers] = [request.from.mlkit, request.to.mlkit];
  const [a, b] = [NOMS[de], NOMS[vers]];
  return (
    `<start_of_turn>user\nYou are a professional ${a} (${de}) to ${b} (${vers}) translator. ` +
    `Your goal is to accurately convey the meaning and nuances of the original ${a} text ` +
    `while adhering to ${b} grammar, vocabulary, and cultural sensitivities.\n` +
    `Produce only the ${b} translation, without any additional explanations or commentary. ` +
    `Please translate the following ${a} text into ${b}:\n\n\n` +
    `${request.text.trim()}<end_of_turn>\n<start_of_turn>model\n`
  );
}

// --- État du pack, lisible par l'écran des réglages -----------------------

export type EtatPack = {
  present: boolean;
  /** Avancement du téléchargement de 0 à 1, null quand rien ne tourne. */
  progres: number | null;
  /** Pourquoi le dernier téléchargement ou chargement a échoué. */
  erreur: string | null;
};

let etat: EtatPack = { present: false, progres: null, erreur: null };
const abonnes = new Set<() => void>();

function publier(changement: Partial<EtatPack>): void {
  etat = { ...etat, ...changement };
  abonnes.forEach((f) => f());
}

export const packGemma = {
  subscribe: (f: () => void) => {
    abonnes.add(f);
    return () => void abonnes.delete(f);
  },
  get: () => etat,
};

const fichier = (nom = FICHIER) => new File(Paths.document, nom);

/** Le pack est-il entier sur l'appareil ? */
export function verifierPack(): boolean {
  let present = false;
  try {
    const f = fichier();
    present = f.exists && f.size >= TAILLE_MIN;
  } catch {
    /* Disque illisible : on fait comme si le pack manquait. */
  }
  if (present !== etat.present) publier({ present });
  return present;
}
verifierPack();

let annulation: AbortController | null = null;

export async function telechargerPack(): Promise<void> {
  if (etat.progres !== null) return;
  annulation = new AbortController();
  publier({ progres: 0, erreur: null });
  const partiel = fichier(`${FICHIER}.part`);
  try {
    // Sous un nom provisoire : un téléchargement coupé ne doit jamais
    // passer pour un pack complet.
    await File.downloadFileAsync(SOURCE, partiel, {
      idempotent: true,
      signal: annulation.signal,
      onProgress: ({ bytesWritten, totalBytes }) =>
        publier({ progres: totalBytes > 0 ? bytesWritten / totalBytes : 0 }),
    });
    if (partiel.size < TAILLE_MIN) throw new Error("Fichier incomplet.");
    await partiel.move(fichier());
    publier({ progres: null });
  } catch (e) {
    const annule = annulation.signal.aborted;
    try {
      if (partiel.exists) partiel.delete();
    } catch {
      /* Rien à nettoyer. */
    }
    publier({
      progres: null,
      erreur: annule ? null : (e instanceof Error ? e.message : String(e)).slice(0, 300),
    });
  }
  verifierPack();
}

export function annulerPack(): void {
  annulation?.abort();
}

export async function supprimerPack(): Promise<void> {
  const charge = await contexte;
  contexte = null;
  try {
    await charge?.release();
    if (fichier().exists) fichier().delete();
  } catch {
    /* Déjà parti. */
  }
  echecs = 0;
  publier({ erreur: null });
  verifierPack();
}

// --- Le modèle en mémoire -------------------------------------------------

type Contexte = {
  completion: (p: Record<string, unknown>) => Promise<{ text: string }>;
  stopCompletion: () => Promise<void>;
  release: () => Promise<void>;
};

let contexte: Promise<Contexte | null> | null = null;
/** Deux chargements ratés : on n'insiste plus pour cette session. */
let echecs = 0;

function charger(): Promise<Contexte | null> {
  contexte ??= (async () => {
    try {
      // Import tardif : sur un appareil sans le module natif, l'importer
      // au démarrage ferait tomber toute l'application.
      const { initLlama } = await import("llama.rn");
      return (await initLlama({ model: fichier().uri, n_ctx: 1024, n_gpu_layers: 0 })) as Contexte;
    } catch (e) {
      echecs += 1;
      contexte = null;
      publier({
        erreur: `Le pack n'a pas pu être chargé : ${e instanceof Error ? e.message : String(e)}`.slice(0, 300),
      });
      return null;
    }
  })();
  return contexte;
}

export const gemmaEngine: Engine = {
  id: "gemma",

  available: (request) => {
    if (!etat.present || echecs >= 2) return false;
    if (!NOMS[request.from.mlkit] || !NOMS[request.to.mlkit]) return false;
    // Charger 2,5 Go prend plusieurs secondes : on s'y met dès les
    // premiers mots dictés, pour être prêt à la fin de la phrase.
    void charger();
    // Jamais pendant la dictée : trop lent pour un aperçu mot à mot.
    return !request.interim;
  },

  translate: async (request) => {
    const modele = await charger();
    if (!modele) return null;

    let minuteur: ReturnType<typeof setTimeout> | undefined;
    const tropLong = new Promise<null>((r) => {
      minuteur = setTimeout(() => {
        void modele.stopCompletion().catch(() => {});
        r(null);
      }, DELAI);
    });
    try {
      const resultat = await Promise.race([
        modele.completion({
          prompt: invite(request),
          n_predict: 256,
          // Une traduction doit être reproductible, pas créative.
          temperature: 0,
          stop: ["<end_of_turn>"],
        }),
        tropLong,
      ]);
      return resultat?.text.trim() || null;
    } catch {
      return null;
    } finally {
      clearTimeout(minuteur);
    }
  },
};
