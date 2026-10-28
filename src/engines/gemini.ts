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

/**
 * Modèles essayés quand celui demandé n'existe pas.
 *
 * Les alias de Google changent, et un nom périmé rend un 404 : le moteur
 * était écarté en silence et la cascade descendait d'un cran, sans que
 * rien n'indique qu'il suffisait de corriger un mot. L'application se
 * rabat maintenant toute seule, et retient ce qui a marché.
 */
const REPLIS = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-flash-latest"] as const;

/**
 * Repli trouvé, et le modèle demandé qui l'avait rendu nécessaire.
 *
 * Les deux vont ensemble : ne retenir que le repli rendait le champ
 * « Modèle Gemini » des réglages inerte pour toute la session, puisque
 * la valeur saisie n'était plus jamais essayée.
 */
let modeleRetenu: string | null = null;
let repliPour: string | null = null;

/**
 * Codes qui ne disent rien de la requête, seulement de l'instant.
 *
 * Le palier gratuit rend un 503 quand ses serveurs sont sous pression,
 * et le dit lui-même : « Spikes in demand are usually temporary. Please
 * try again later. » Abandonner au premier refus faisait donc échouer la
 * traduction pour une surcharge qui dure quelques secondes.
 */
const PASSAGERS = new Set([429, 500, 502, 503, 504]);

/** Attentes successives avant de renoncer. En conversation, on ne peut
 *  pas faire patienter longtemps : deux reprises, puis on rend la main. */
const REPRISES = [400, 1100];

function patienter(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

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
      if (reponse && reponse.status === 400 && !budgetReflexionRefuse) {
        budgetReflexionRefuse = true;
        reponse = await appeler(cle, vise, request, false);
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
        dernierEchec = "Pas de réponse : réseau indisponible ou délai de 12 s dépassé.";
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
        if (candidat?.finishReason && !["STOP", "MAX_TOKENS"].includes(candidat.finishReason)) {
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
