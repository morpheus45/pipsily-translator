import {
  fetchWithTimeout,
  type Engine,
  type Formality,
  type TranslationRequest,
} from "./types.ts";

/**
 * Traduction par un modèle de langue complet.
 *
 * C'est le moteur qui rend la meilleure syntaxe, pour trois raisons qu'un
 * traducteur classique n'a pas :
 *  - il voit les échanges précédents, donc il sait à quoi « il » renvoie ;
 *  - il sait que le texte sort d'une reconnaissance vocale, donc il répare
 *    la ponctuation absente et les mots manifestement mal entendus ;
 *  - il tient un registre constant d'une phrase à l'autre.
 */

const HOTE = "https://generativelanguage.googleapis.com/v1beta/models";

/** Alias maintenu par Google vers le meilleur modèle rapide du moment. */
export const MODELE_PAR_DEFAUT = "gemini-flash-latest";

let budgetReflexionRefuse = false;

function consignes(request: TranslationRequest, registre: string): string {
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

function registrePour(formality: Formality, request: TranslationRequest): string {
  if (formality === "formel") {
    return "Emploie systématiquement le registre poli et la forme de politesse (vouvoiement ou son équivalent).";
  }
  if (formality === "familier") {
    return "Emploie un registre familier et direct (tutoiement ou son équivalent).";
  }
  return `Garde le registre du locuteur, et reste constant avec les échanges précédents.`;
}

function contexte(request: TranslationRequest): string {
  if (request.context.length === 0) return "";
  const lignes = request.context
    .slice(-6)
    .map((l) => `[${l.lang}] ${l.source}`)
    .join("\n");
  return `Échanges précédents, pour comprendre de quoi il est question (ne les traduis pas) :\n${lignes}\n\n`;
}

/** Le modèle peut, malgré les consignes, encadrer sa réponse. */
function nettoyer(brut: string): string {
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

async function appeler(
  cle: string,
  modele: string,
  request: TranslationRequest,
  avecBudget: boolean,
): Promise<Response | null> {
  const generationConfig: Record<string, unknown> = {
    // Une traduction doit être reproductible, pas créative.
    temperature: 0.2,
    topP: 0.9,
    // De quoi contenir une phrase longue, pas un développement.
    maxOutputTokens: 1024,
    candidateCount: 1,
  };

  // Couper la réflexion : en conversation, une seconde d'attente de plus
  // est plus coûteuse que le gain de qualité sur une phrase courte.
  if (avecBudget) generationConfig.thinkingConfig = { thinkingBudget: 0 };

  return fetchWithTimeout(
    `${HOTE}/${modele}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": cle },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: consignes(request, registrePour(request.formality, request)) }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: `${contexte(request)}Phrase à traduire :\n${request.text}` }],
          },
        ],
        generationConfig,
      }),
    },
    12000,
  );
}

export function geminiEngine(cle: string | null, modele: string): Engine {
  return {
    id: "gemini",

    available: (request) => Boolean(cle) && !request.interim,

    translate: async (request) => {
      if (!cle) return null;

      let reponse = await appeler(cle, modele, request, !budgetReflexionRefuse);

      // Un modèle qui ignore `thinkingConfig` rejette la requête : on retente
      // sans, une fois, puis on s'en souvient.
      if (reponse && reponse.status === 400 && !budgetReflexionRefuse) {
        budgetReflexionRefuse = true;
        reponse = await appeler(cle, modele, request, false);
      }

      if (!reponse || !reponse.ok) return null;

      try {
        const corps = (await reponse.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
        };

        const candidat = corps.candidates?.[0];
        // Une réponse tronquée donnerait une phrase coupée en plein milieu.
        if (candidat?.finishReason && !["STOP", "MAX_TOKENS"].includes(candidat.finishReason)) {
          return null;
        }

        const texte = candidat?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
        const propre = nettoyer(texte);
        return propre.length > 0 ? propre : null;
      } catch {
        return null;
      }
    },
  };
}
