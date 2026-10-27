import { deeplEngine } from "./deepl.ts";
import { geminiEngine, MODELE_PAR_DEFAUT } from "./gemini.ts";
import { memoireEngine, memoriser } from "./memoire.ts";
import { mlkitEngine } from "./mlkit.ts";
import { mymemoryEngine } from "./mymemory.ts";
import {
  trivial,
  type Engine,
  type EngineId,
  type TranslationRequest,
  type TranslationResult,
} from "./types.ts";

export * from "./types.ts";
export {
  dernierEchecMlkit,
  dernierMessageMlkit,
  mlkitDisponible,
  modelePresent,
  paireHorsLigne,
  prechargerPaire,
  type EchecMlkit,
} from "./mlkit.ts";
export { supporteDeepl } from "./deepl.ts";
export { dernierEchecGemini } from "./gemini.ts";
export {
  chargerMemoire,
  tailleMemoire,
  viderMemoire,
  type Souvenir,
} from "./memoire.ts";
export { MODELE_PAR_DEFAUT };

/**
 * Choix du moteur, en cascade.
 *
 * On essaie du meilleur au moins bon et on s'arrête au premier qui répond.
 * Un moteur qui échoue ne bloque donc jamais la conversation : il passe la
 * main. Le moteur réellement utilisé est renvoyé avec la traduction, pour
 * que l'écran puisse l'afficher.
 */

export type EngineConfig = {
  geminiKey: string | null;
  geminiModel: string;
  deeplKey: string | null;
  /** Privilégier le fonctionnement sans réseau plutôt que la qualité. */
  offlineFirst: boolean;
};

function chaine(config: EngineConfig): Engine[] {
  const gemini = geminiEngine(config.geminiKey, config.geminiModel || MODELE_PAR_DEFAUT);
  const deepl = deeplEngine(config.deeplKey);

  // Par défaut la qualité prime ; en mode hors ligne d'abord, c'est
  // l'instantanéité et l'absence de réseau qui priment.
  //
  // La mémoire se place juste avant l'embarqué : en ligne, Gemini répond
  // d'abord et tient compte du contexte, ce qu'un souvenir ne sait pas
  // faire. Hors ligne, elle rend une phrase soignée là où l'embarqué
  // n'aurait donné que du mot à mot. En mode hors ligne d'abord elle
  // passe devant l'embarqué, étant à la fois locale et meilleure.
  return config.offlineFirst
    ? [memoireEngine, mlkitEngine, gemini, deepl, mymemoryEngine]
    : [gemini, deepl, memoireEngine, mlkitEngine, mymemoryEngine];
}

/** Pendant la dictée, la même phrase partielle revient plusieurs fois. */
const cache = new Map<string, TranslationResult>();
const CACHE_MAX = 300;

function cleCache(request: TranslationRequest): string {
  // Le registre fait partie de la clé : une même phrase ne se traduit pas
  // pareil en vouvoiement et en tutoiement.
  return [
    request.from.mlkit,
    request.to.mlkit,
    request.formality,
    request.context.length > 0 ? request.context[request.context.length - 1].source : "",
    request.text.trim(),
  ].join("|");
}

export async function translate(
  request: TranslationRequest,
  config: EngineConfig,
): Promise<TranslationResult> {
  const court = trivial(request);
  if (court !== null) return { text: court, engine: "mlkit" };

  const cle = cleCache(request);
  const connu = cache.get(cle);
  if (connu) return connu;

  for (const moteur of chaine(config)) {
    if (!moteur.available(request)) continue;

    // Chaque moteur est isolé. Un moteur est censé renvoyer null quand il
    // échoue, mais rien ne l'y force : sans ce garde, une seule exception
    // — un fetch qui rejette, un module natif absent — faisait échouer
    // toute la cascade, et l'écran restait sur « … » sans un mot
    // d'explication, alors qu'un moteur suivant aurait répondu.
    let texte: string | null = null;
    try {
      texte = await moteur.translate(request);
    } catch {
      continue;
    }
    if (!texte) continue;

    // Garder les bonnes traductions : c'est ce qui nourrit le hors-ligne.
    memoriser(request, texte, moteur.id);

    const resultat: TranslationResult = { text: texte, engine: moteur.id };
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
    cache.set(cle, resultat);
    return resultat;
  }

  return { text: "", engine: "mymemory" };
}

/** Quel moteur traitera cette requête, sans la lancer. Sert à l'affichage. */
export function moteurPrevu(
  request: TranslationRequest,
  config: EngineConfig,
): EngineId | null {
  return chaine(config).find((m) => m.available(request))?.id ?? null;
}

export function viderCache(): void {
  cache.clear();
}
