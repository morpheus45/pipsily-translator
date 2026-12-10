import {
  consignes,
  contexte,
  nettoyer,
  PASSAGERS,
  patienter,
  REPRISES,
  registrePour,
} from "./commun.ts";
import { echecReseau, fetchWithTimeout, type Engine, type TranslationRequest } from "./types.ts";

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

/**
 * Modèles essayés quand celui demandé n'existe pas.
 *
 * Les alias de Google changent, et un nom périmé rend un 404 : le moteur
 * était écarté en silence et la cascade descendait d'un cran, sans que
 * rien n'indique qu'il suffisait de corriger un mot. L'application se
 * rabat maintenant toute seule, et retient ce qui a marché.
 */
const REPLIS = ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-2.5-flash", "gemini-flash-latest"] as const;

/**
 * Repli trouvé, et le modèle demandé qui l'avait rendu nécessaire.
 *
 * Les deux vont ensemble : ne retenir que le repli rendait le champ
 * « Modèle Gemini » des réglages inerte pour toute la session, puisque
 * la valeur saisie n'était plus jamais essayée.
 */
let modeleRetenu: string | null = null;
let repliPour: string | null = null;




/** Traduit un code HTTP en une phrase qui dit quoi faire. */
function expliquer(status: number, detail: string): string {
  if (status === 503 || status === 500 || status === 502 || status === 504) {
    return "Gemini est momentanément surchargé. Réessaie dans quelques secondes.";
  }
  if (status === 429) {
    return "Quota Gemini atteint pour le moment. Réessaie plus tard, ou ajoute une clé DeepL en secours.";
  }
  if (status === 401 || status === 403) {
    return "Clé Gemini refusée. Vérifie-la dans les réglages.";
  }
  if (status === 404) {
    return "Modèle Gemini introuvable, et aucun repli n'a répondu.";
  }
  return `HTTP ${status}${detail ? ` — ${detail}` : ""}`.slice(0, 300);
}

export function modeleGeminiRetenu(): string | null {
  return modeleRetenu;
}

let budgetReflexionRefuse = false;

/**
 * Pourquoi le dernier appel n'a rien rendu.
 *
 * Les cinq chemins d'échec renvoyaient tous `null` : réseau, clé refusée,
 * modèle introuvable, quota, réponse filtrée. La cascade passait alors au
 * moteur suivant sans un mot, et l'écran finissait par afficher du
 * secours — « Kids are fine » pour « bonjour comment allez-vous » —
 * comme si de rien n'était.
 */
let dernierEchec: string | null = null;

export function dernierEchecGemini(): string | null {
  return dernierEchec;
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

      // Le repli ne vaut que pour le modèle qui l'a motivé. Dès que le
      // réglage change, la nouvelle valeur reprend la main.
      const vise = repliPour === modele && modeleRetenu ? modeleRetenu : modele;
      let reponse = await appeler(cle, vise, request, !budgetReflexionRefuse);

      // Surcharge passagère : on reprend, brièvement. Sans cela une phrase
      // était perdue pour quelques secondes d'affluence chez Google.
      for (const attente of REPRISES) {
        if (!reponse || !PASSAGERS.has(reponse.status)) break;
        await patienter(attente);
        reponse = await appeler(cle, vise, request, !budgetReflexionRefuse);
      }

      // Un modèle qui ignore `thinkingConfig` rejette la requête : on retente
      // sans, une fois, puis on s'en souvient.
      // Seulement si l'essai sans passe : un 400 a d'autres causes, dont
      // une clé invalide.
      if (reponse && reponse.status === 400 && !budgetReflexionRefuse) {
        reponse = await appeler(cle, vise, request, false);
        budgetReflexionRefuse = reponse?.status !== 400;
      }

      // Modèle inconnu : essayer les replis plutôt que d'abandonner sur un
      // nom périmé. Seul un 404 le justifie — une clé refusée ou un quota
      // épuisé se reproduiraient à l'identique sur tous les modèles.
      if (reponse && reponse.status === 404) {
        for (const repli of REPLIS) {
          if (repli === vise) continue;
          const essai = await appeler(cle, repli, request, !budgetReflexionRefuse);
          if (essai && essai.ok) {
            modeleRetenu = repli;
            repliPour = modele;
            reponse = essai;
            break;
          }
        }
      }

      if (!reponse) {
        dernierEchec = `Pas de réponse de Gemini. ${echecReseau() ?? ""}`.trim();
        return null;
      }

      if (!reponse.ok) {
        // Le corps d'erreur de l'API nomme la cause : clé invalide, modèle
        // inconnu, quota épuisé. C'est l'information qui manquait.
        let detail = "";
        try {
          const corps = (await reponse.json()) as { error?: { message?: string } };
          detail = corps.error?.message ?? "";
        } catch {
          /* Corps illisible : le code HTTP suffira. */
        }
        dernierEchec = expliquer(reponse.status, detail);
        return null;
      }

      try {
        const corps = (await reponse.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
        };

        const candidat = corps.candidates?.[0];
        // Une réponse tronquée donnerait une phrase coupée en plein milieu.
        if (candidat?.finishReason && candidat.finishReason !== "STOP") {
          dernierEchec = `Réponse écartée par le modèle (${candidat.finishReason}).`;
          return null;
        }

        const texte = candidat?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
        const propre = nettoyer(texte);
        if (propre.length === 0) {
          dernierEchec = "Le modèle a répondu sans aucun texte.";
          return null;
        }
        dernierEchec = null;
        return propre;
      } catch (e) {
        dernierEchec = `Réponse illisible : ${e instanceof Error ? e.message : String(e)}`.slice(0, 300);
        return null;
      }
    },
  };
}
