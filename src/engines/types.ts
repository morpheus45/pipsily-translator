import type { Language } from "../languages.ts";

/**
 * Les moteurs de traduction, du meilleur au dernier recours.
 *
 * L'ordre n'est pas une préférence de goût : c'est un classement de
 * qualité grammaticale constaté. Un modèle de langue complet rend une
 * phrase naturelle et tient le registre ; le traducteur embarqué rend une
 * suite de mots corrects sans vraie syntaxe.
 */
export type EngineId = "gemini" | "deepl" | "claude" | "memoire" | "gemma" | "mlkit";

export const ENGINE_LABELS: Record<EngineId, string> = {
  gemini: "Gemini",
  deepl: "DeepL",
  claude: "Claude",
  memoire: "Mémoire",
  gemma: "Hors ligne HQ",
  mlkit: "Hors ligne",
};

/**
 * Ce que vaut la traduction produite.
 *
 * C'est l'information qui manquait à l'écran : « Hors ligne » dit d'où
 * vient la phrase, pas si on peut la dire à un inconnu sans rougir. Le cas
 * qui compte est celui où une clé est configurée mais le réseau absent :
 * la phrase part en mot à mot sans que personne ne s'en aperçoive.
 */
export type Qualite = "soignee" | "approximative";

export const ENGINE_QUALITY: Record<EngineId, Qualite> = {
  gemini: "soignee",
  deepl: "soignee",
  claude: "soignee",
  // La mémoire ne contient que du Gemini, du DeepL ou du Claude : sa qualité est
  // celle du moteur qui l'a remplie, pas celle d'un modèle embarqué.
  memoire: "soignee",
  // Un vrai modèle de traduction, mais sans contexte ni registre.
  gemma: "soignee",
  mlkit: "approximative",
};

/** Niveau de langue demandé au moteur. */
export type Formality = "auto" | "formel" | "familier";

/** Un échange déjà traduit, qui sert de contexte aux suivants. */
export type ContextLine = {
  /** Le texte original, dans la langue où il a été dit. */
  source: string;
  /** Code de la langue dans laquelle il a été dit. */
  lang: string;
};

export type TranslationRequest = {
  text: string;
  from: Language;
  to: Language;
  /**
   * Les derniers échanges de la conversation. C'est le principal levier de
   * qualité : sans eux « il est où ? » est intraduisible correctement, et
   * le tutoiement change d'une phrase à l'autre.
   */
  context: ContextLine[];
  formality: Formality;
  /**
   * La personne parle encore. Seuls les moteurs gratuits et instantanés
   * doivent répondre : appeler une API payante à chaque mot dicté est à la
   * fois lent et coûteux.
   */
  interim: boolean;
};

export type TranslationResult = {
  text: string;
  /**
   * Nul quand rien n'a pu traduire.
   *
   * Il y avait autrefois un moteur de dernier recours sans clé, gardé pour
   * ne jamais laisser l'écran vide. Il rendait « Kids are fine » pour
   * « bonjour comment allez-vous » : une phrase confiante et fausse, lue à
   * voix haute à un inconnu. Un écran qui dit franchement qu'il n'a pas pu
   * traduire vaut mieux que cela.
   */
  engine: EngineId | null;
};

export type Engine = {
  id: EngineId;
  /** Utilisable : configuré, et la langue demandée est couverte. */
  available: (request: TranslationRequest) => boolean;
  /** Renvoie null en cas d'échec, pour laisser la main au moteur suivant. */
  translate: (request: TranslationRequest) => Promise<string | null>;
};

/** Coupe une requête qui n'en vaut pas la peine. */
export function trivial(request: TranslationRequest): string | null {
  const text = request.text.trim();
  if (!text) return "";
  if (request.from.mlkit === request.to.mlkit) return text;
  return null;
}

/** Abandonne une requête réseau qui traîne : en conversation, une
 *  traduction qui arrive au bout de dix secondes ne sert plus à rien. */
let dernierEchecReseau: string | null = null;

/** Pourquoi le dernier appel n'a reçu aucune réponse, en clair. */
export function echecReseau(): string | null {
  return dernierEchecReseau;
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  ms: number,
): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const reponse = await fetch(url, { ...init, signal: controller.signal });
    dernierEchecReseau = null;
    return reponse;
  } catch (e) {
    // Délai dépassé et connexion impossible n'appellent pas le même geste.
    dernierEchecReseau = controller.signal.aborted
      ? `Délai de ${Math.round(ms / 1000)} s dépassé : le service n'a pas répondu à temps.`
      : `Connexion impossible : ${e instanceof Error ? e.message : String(e)}`.slice(0, 300);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
