import type { Formality, TranslationRequest } from "./types.ts";

/**
 * Ce que l'on demande à un modèle de langue, et comment on nettoie sa
 * réponse.
 *
 * Partagé par tous les moteurs conversationnels : ces consignes sont la
 * voix du produit, pas un détail d'implémentation. Les laisser diverger
 * d'un moteur à l'autre ferait changer le ton de la traduction selon
 * lequel a répondu, sans que personne comprenne pourquoi.
 */

/** Codes qui ne disent rien de la requête, seulement de l'instant. */
export const PASSAGERS = new Set([429, 500, 502, 503, 504]);

/** Attentes successives avant de renoncer. En conversation, on ne peut
 *  pas faire patienter longtemps : deux reprises, puis on rend la main. */
export const REPRISES = [400, 1100];

export function patienter(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export function consignes(request: TranslationRequest, registre: string): string {
  return [
    `Tu traduis une conversation orale en direct, du ${request.from.label} vers le ${request.to.label}.`,
    "",
    "Règles :",
    "- Rends une traduction naturelle et idiomatique, telle qu'un locuteur natif la dirait. Jamais de mot à mot.",
    "- Le texte vient d'une reconnaissance vocale : rétablis silencieusement la ponctuation, et corrige les mots manifestement mal transcrits en te fiant au contexte.",
    "- Respecte la grammaire et la syntaxe de la langue d'arrivée, y compris l'ordre des mots et les accords.",
    `- ${registre}`,
    "- Conserve exactement les noms propres, les nombres, les prix, les dates et les unités.",
    "- Si la phrase est incomplète ou coupée, traduis ce qui est dit sans l'inventer ni la compléter.",
    "",
    "Tu ne réponds pas à la phrase, tu ne la commentes pas, tu n'ajoutes ni guillemets ni explication.",
    "Ta réponse ne contient que la traduction, rien d'autre.",
  ].join("\n");
}

export function registrePour(formality: Formality, request: TranslationRequest): string {
  if (formality === "formel") {
    return "Emploie systématiquement le registre poli et la forme de politesse (vouvoiement ou son équivalent).";
  }
  if (formality === "familier") {
    return "Emploie un registre familier et direct (tutoiement ou son équivalent).";
  }
  return `Garde le registre du locuteur, et reste constant avec les échanges précédents.`;
}

export function contexte(request: TranslationRequest): string {
  if (request.context.length === 0) return "";
  const lignes = request.context
    .slice(-6)
    .map((l) => `[${l.lang}] ${l.source}`)
    .join("\n");
  return `Échanges précédents, pour comprendre de quoi il est question (ne les traduis pas) :\n${lignes}\n\n`;
}

/** Le modèle peut, malgré les consignes, encadrer sa réponse. */
export function nettoyer(brut: string): string {
  let texte = brut.trim();

  // Bloc de code éventuel.
  const bloc = texte.match(/^```(?:\w+)?\s*\n?([\s\S]*?)\n?```$/);
  if (bloc) texte = bloc[1].trim();

  // Guillemets englobant la totalité de la réponse.
  const paires: [string, string][] = [['"', '"'], ["«", "»"], ["“", "”"], ["'", "'"]];
  for (const [ouvrant, fermant] of paires) {
    if (texte.length > 1 && texte.startsWith(ouvrant) && texte.endsWith(fermant)) {
      const interieur = texte.slice(ouvrant.length, -fermant.length);
      if (!interieur.includes(fermant)) texte = interieur.trim();
      break;
    }
  }

  // Préfixe bavard du type « Traduction : ».
  texte = texte.replace(/^(traduction|translation|traducción)\s*:\s*/i, "");

  return texte.trim();
}
