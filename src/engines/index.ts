import { claudeEngine, MODELE_CLAUDE_PAR_DEFAUT } from "./claude.ts";
import { deeplEngine } from "./deepl.ts";
import { geminiEngine, MODELE_PAR_DEFAUT } from "./gemini.ts";
import { gemmaEngine } from "./gemma.ts";
import { memoireEngine, memoriser } from "./memoire.ts";
import { mlkitEngine } from "./mlkit.ts";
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
export { dernierEchecDeepl, supporteDeepl } from "./deepl.ts";
export {
  annulerPack,
  packGemma,
  supprimerPack,
  telechargerPack,
  type EtatPack,
} from "./gemma.ts";
export { dernierEchecClaude, MODELE_CLAUDE_PAR_DEFAUT } from "./claude.ts";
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
  claudeKey: string | null;
  claudeModel: string;
  /** Privilégier le fonctionnement sans réseau plutôt que la qualité. */
  offlineFirst: boolean;
};

function chaine(config: EngineConfig): Engine[] {
  const gemini = geminiEngine(config.geminiKey, config.geminiModel || MODELE_PAR_DEFAUT);
  const deepl = deeplEngine(config.deeplKey);
  const claude = claudeEngine(
    config.claudeKey,
    config.claudeModel || MODELE_CLAUDE_PAR_DEFAUT,
  );

  // Par défaut la qualité prime ; en mode hors ligne d'abord, c'est
  // l'instantanéité et l'absence de réseau qui priment.
  //
  // La mémoire se place juste avant l'embarqué : en ligne, Gemini répond
  // d'abord et tient compte du contexte, ce qu'un souvenir ne sait pas
  // faire. Hors ligne, elle rend une phrase soignée là où l'embarqué
  // n'aurait donné que du mot à mot. En mode hors ligne d'abord elle
  // passe devant l'embarqué, étant à la fois locale et meilleure.
  // Claude passe après Gemini et DeepL, délibérément : ces deux-là ont un
  // palier gratuit, lui est facturé à l'usage. Il sert donc de relais
  // quand les gratuits flanchent — ce qui arrive, le palier gratuit de
  // Gemini rendant des 503 aux heures de pointe.
  // Le pack haute qualité passe juste avant l'embarqué : même absence de
  // réseau, bien meilleure phrase. Absent, il se déclare indisponible.
  return config.offlineFirst
    ? [memoireEngine, gemmaEngine, mlkitEngine, gemini, deepl, claude]
    : [gemini, deepl, claude, memoireEngine, gemmaEngine, mlkitEngine];
}

/**
 * Pendant la dictée, la même phrase partielle revient plusieurs fois.
 *
 * Seuls les aperçus passent par ce cache. La phrase finale porte souvent
 * le même texte que le dernier aperçu : la servir d'ici rendait le mot à
 * mot de l'embarqué sans jamais appeler le moteur soigné.
 */
const cache = new Map<string, TranslationResult>();

/**
 * Temps accordé, en tout, aux services en ligne pour une phrase.
 *
 * Chacun a son propre délai de 12 s : sur un réseau qui ne répond pas, les
 * trois à la suite faisaient attendre plus de 30 s avant le hors-ligne.
 * Passé ce temps, on va droit aux moteurs de l'appareil.
 */
const BUDGET_RESEAU = 12000;
const EN_LIGNE: ReadonlySet<EngineId> = new Set<EngineId>(["gemini", "deepl", "claude"]);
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
  const connu = request.interim ? cache.get(cle) : undefined;
  if (connu) return connu;

  // Compté depuis le premier essai en ligne : en « hors ligne d'abord »,
  // le temps passé sur l'appareil ne doit pas priver du réseau.
  let debutReseau = 0;
  for (const moteur of chaine(config)) {
    if (!moteur.available(request)) continue;
    if (EN_LIGNE.has(moteur.id)) {
      debutReseau ||= Date.now();
      if (Date.now() - debutReseau >= BUDGET_RESEAU) continue;
    }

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
    if (request.interim) {
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
      cache.set(cle, resultat);
    }
    return resultat;
  }

  // Aucun moteur n'a pu traduire. L'appelant doit le dire, pas inventer.
  return { text: "", engine: null };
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
