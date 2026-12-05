import { Directory, File, Paths } from "expo-file-system";

import type { Engine, EngineId, TranslationRequest } from "./types.ts";

/**
 * Mémoire de traduction.
 *
 * Tout ce que Gemini, DeepL ou Claude produisent de bon est gardé sur l'appareil.
 * Hors réseau, une phrase déjà rencontrée ressort telle quelle, avec sa
 * grammaire et son registre, au lieu de retomber sur le mot à mot du
 * moteur embarqué. L'application s'améliore donc à l'usage : plus on s'en
 * sert en ligne, moins le mode hors ligne est pauvre.
 *
 * Ce n'est pas un modèle, et il ne faut pas le vendre comme tel : elle ne
 * généralise rien. Une phrase jamais dite ne sera jamais en mémoire. Son
 * intérêt tient à ce qu'une conversation de voyage répète beaucoup —
 * « combien ça coûte », « où sont les toilettes », « je voudrais… ».
 */

const FICHIER = "memoire-traduction.json";
const MAX = 1200;
/** Écriture différée : une phrase traduite ne doit pas attendre le disque. */
const DELAI_ECRITURE = 2000;

export type Souvenir = {
  /** La traduction, telle que le moteur de qualité l'avait rendue. */
  texte: string;
  /** Qui l'a produite. Sert à ne jamais mémoriser du mot à mot. */
  moteur: EngineId;
  /** Dernier usage, en millisecondes. Sert à décider quoi oublier. */
  vu: number;
};

/** Seuls les moteurs grammaticaux méritent d'être gardés. */
const MEMORISABLES: ReadonlySet<EngineId> = new Set<EngineId>(["gemini", "deepl", "claude"]);

let table = new Map<string, Souvenir>();
let chargee = false;
let minuteur: ReturnType<typeof setTimeout> | null = null;

/**
 * Deux façons d'écrire la même phrase doivent se retrouver.
 *
 * La dictée rend « Pouvez-vous m'aider ? » une fois et « pouvez-vous
 * m'aider » la suivante, selon la ponctuation qu'Android a cru entendre.
 * Sans normalisation, la mémoire ne servirait presque jamais.
 *
 * La ponctuation interne, elle, est conservée : « Allons manger, les
 * enfants » et « Allons manger les enfants » ne se traduisent pas de la
 * même façon. Rapprocher ces deux phrases ferait ressortir, hors réseau,
 * une traduction confiante et fausse — pire que du mot à mot avoué.
 */
function normaliser(texte: string): string {
  return texte
    .toLocaleLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[.,;:!?¿¡…]+$/u, "")
    .trim();
}

/**
 * La clé ignore volontairement le contexte.
 *
 * Le cache en mémoire vive, lui, le prend en compte : il sert à ne pas
 * retraduire la phrase en cours de dictée. Ici le but est inverse —
 * retrouver une phrase dite il y a trois jours, dans une autre
 * conversation. Exiger le même contexte ne ferait jamais aucun succès.
 */
function cle(request: TranslationRequest): string {
  return [
    request.from.mlkit,
    request.to.mlkit,
    request.formality,
    normaliser(request.text),
  ].join("|");
}

function fichier(): File {
  return new File(Paths.document, FICHIER);
}

/** Charge la mémoire du disque. Sans effet si c'est déjà fait. */
export async function chargerMemoire(): Promise<void> {
  if (chargee) return;
  chargee = true;

  try {
    const f = fichier();
    if (!f.exists) return;

    const brut = JSON.parse(await f.text()) as unknown;
    if (!Array.isArray(brut)) return;

    for (const entree of brut) {
      if (
        entree &&
        typeof entree.k === "string" &&
        typeof entree.texte === "string" &&
        typeof entree.moteur === "string"
      ) {
        table.set(entree.k, {
          texte: entree.texte,
          moteur: entree.moteur as EngineId,
          vu: typeof entree.vu === "number" ? entree.vu : 0,
        });
      }
    }
  } catch {
    // Fichier illisible ou corrompu : on repart d'une mémoire vide plutôt
    // que d'empêcher l'application de démarrer pour si peu.
    table = new Map();
  }
}

async function ecrire(): Promise<void> {
  try {
    const entrees = [...table.entries()].map(([k, s]) => ({ k, ...s }));
    const f = fichier();
    if (!f.exists) {
      // Le dossier documents existe toujours ; le fichier, non.
      new Directory(Paths.document).create({ intermediates: true, idempotent: true });
      f.create({ overwrite: true });
    }
    await f.write(JSON.stringify(entrees));
  } catch {
    /* Disque plein ou indisponible : la mémoire reste valable pour la
       session en cours, elle ne survivra simplement pas au redémarrage. */
  }
}

function programmerEcriture(): void {
  if (minuteur) clearTimeout(minuteur);
  minuteur = setTimeout(() => {
    minuteur = null;
    void ecrire();
  }, DELAI_ECRITURE);
}

/** Range une traduction de qualité. Ignore tout le reste. */
export function memoriser(
  request: TranslationRequest,
  texte: string,
  moteur: EngineId,
): void {
  if (!MEMORISABLES.has(moteur)) return;
  if (!texte.trim() || !request.text.trim()) return;
  // Une phrase dictée à moitié n'a pas à occuper la mémoire durable.
  if (request.interim) return;

  table.set(cle(request), { texte, moteur, vu: Date.now() });

  if (table.size > MAX) {
    // On oublie les plus anciennement utilisées, pas les plus anciennement
    // apprises : une phrase rare mais régulière vaut mieux qu'une phrase
    // dite une fois le premier jour.
    const parAge = [...table.entries()].sort((a, b) => a[1].vu - b[1].vu);
    for (const [k] of parAge.slice(0, table.size - MAX)) table.delete(k);
  }

  programmerEcriture();
}

export const memoireEngine: Engine = {
  id: "memoire",

  available: (request) => chargee && table.has(cle(request)),

  translate: async (request) => {
    const souvenir = table.get(cle(request));
    if (!souvenir) return null;

    // Réutilisée : elle remonte dans le classement et survivra au ménage.
    souvenir.vu = Date.now();
    programmerEcriture();

    return souvenir.texte;
  },
};

/** Combien de phrases soignées sont réutilisables hors ligne. */
export function tailleMemoire(): number {
  return table.size;
}

/** Oublie tout. Exposé parce qu'une mémoire qu'on ne peut pas vider inquiète. */
export async function viderMemoire(): Promise<void> {
  table = new Map();
  if (minuteur) {
    clearTimeout(minuteur);
    minuteur = null;
  }
  await ecrire();
}
