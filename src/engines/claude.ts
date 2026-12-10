import {
  consignes,
  contexte,
  nettoyer,
  PASSAGERS,
  patienter,
  REPRISES,
  registrePour,
} from "./commun.ts";
import { fetchWithTimeout, type Engine, type TranslationRequest } from "./types.ts";

/**
 * Traduction par Claude, via l'API Messages d'Anthropic.
 *
 * Même rôle que Gemini, et surtout même tenue sur les tournures
 * idiomatiques et le registre. Sa raison d'être ici est la redondance :
 * le palier gratuit de Gemini rend des 503 aux heures de pointe, et deux
 * services ne saturent pas en même temps.
 *
 * Placé après Gemini et DeepL dans la cascade, délibérément : ces deux-là
 * ont un palier gratuit, celui-ci est facturé à l'usage. Il prend donc le
 * relais quand les gratuits flanchent, plutôt que de passer devant eux.
 */

const HOTE = "https://api.anthropic.com/v1/messages";

/** Version de l'API, exigée à chaque appel. */
const VERSION = "2023-06-01";

export const MODELE_CLAUDE_PAR_DEFAUT = "claude-opus-5";

/**
 * Une phrase traduite tient largement dedans, réflexion du modèle
 * comprise : elle est décomptée du même plafond. Trop bas, la phrase
 * serait coupée ; ce plafond ne coûte rien tant qu'il n'est pas atteint.
 */
const MAX_JETONS = 4096;

/**
 * `output_config` n'existe pas sur tous les modèles — Haiku 4.5 le rejette.
 * On retente une fois sans, puis on s'en souvient pour la session.
 */
let effortRefuse = false;

let dernierEchec: string | null = null;

export function dernierEchecClaude(): string | null {
  return dernierEchec;
}

function expliquer(status: number, detail: string): string {
  if (PASSAGERS.has(status) && status !== 429) {
    return "Claude est momentanément indisponible. Réessaie dans quelques secondes.";
  }
  if (status === 429) {
    return "Limite de débit Claude atteinte. Réessaie dans un instant.";
  }
  if (status === 401 || status === 403) {
    return "Clé Claude refusée. Vérifie-la dans les réglages.";
  }
  if (status === 404) {
    return "Modèle Claude introuvable. Vérifie son nom tout en bas des réglages.";
  }
  return `HTTP ${status}${detail ? ` — ${detail}` : ""}`.slice(0, 300);
}

async function appeler(
  cle: string,
  modele: string,
  request: TranslationRequest,
  avecEffort: boolean,
): Promise<Response | null> {
  const corps: Record<string, unknown> = {
    model: modele,
    max_tokens: MAX_JETONS,
    system: consignes(request, registrePour(request.formality, request)),
    messages: [
      {
        role: "user",
        content: `${contexte(request)}Phrase à traduire :\n${request.text}`,
      },
    ],
  };

  // Pas de `temperature` : les modèles récents la rejettent avec un 400.
  // La régularité vient des consignes, pas d'un réglage d'échantillonnage.
  //
  // La réflexion reste active — la couper expose à deux défauts connus,
  // dont des appels d'outil écrits en clair dans la réponse. C'est
  // l'effort qu'on abaisse : traduire une phrase est une tâche simple, et
  // c'est le bon levier pour la latence comme pour le coût.
  if (avecEffort) corps.output_config = { effort: "low" };

  return fetchWithTimeout(
    HOTE,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": cle,
        "anthropic-version": VERSION,
      },
      body: JSON.stringify(corps),
    },
    12000,
  );
}

type ReponseClaude = {
  content?: { type?: string; text?: string }[];
  stop_reason?: string;
  stop_details?: { category?: string | null };
  error?: { message?: string };
};

export function claudeEngine(cle: string | null, modele: string): Engine {
  return {
    id: "claude",

    // Jamais pendant la dictée : un appel facturé par mot dicté serait
    // aussi lent que coûteux.
    available: (request) => Boolean(cle) && !request.interim,

    translate: async (request) => {
      if (!cle) return null;

      let reponse = await appeler(cle, modele, request, !effortRefuse);

      // Modèle qui ignore `output_config` : on retente sans, une seule fois.
      // Retenu seulement si l'essai sans passe : un 400 a d'autres causes.
      if (reponse && reponse.status === 400 && !effortRefuse) {
        reponse = await appeler(cle, modele, request, false);
        effortRefuse = reponse?.status !== 400;
      }

      // Indisponibilité passagère : on reprend brièvement, comme pour Gemini.
      for (const attente of REPRISES) {
        if (!reponse || !PASSAGERS.has(reponse.status)) break;
        await patienter(attente);
        reponse = await appeler(cle, modele, request, !effortRefuse);
      }

      if (!reponse) {
        dernierEchec = "Pas de réponse : réseau indisponible ou délai de 12 s dépassé.";
        return null;
      }

      if (!reponse.ok) {
        let detail = "";
        try {
          const corps = (await reponse.json()) as ReponseClaude;
          detail = corps.error?.message ?? "";
        } catch {
          /* Corps illisible : le code HTTP suffira. */
        }
        dernierEchec = expliquer(reponse.status, detail);
        return null;
      }

      try {
        const corps = (await reponse.json()) as ReponseClaude;

        // Un refus de sécurité arrive en HTTP 200 : sans ce contrôle, on
        // lirait un contenu vide en croyant à une traduction.
        if (corps.stop_reason === "refusal") {
          dernierEchec = "Phrase écartée par Claude. Un autre moteur prend le relais.";
          return null;
        }

        // Plafond atteint : la phrase est coupée, on ne la lit pas à voix haute.
        if (corps.stop_reason === "max_tokens") {
          dernierEchec = "Réponse de Claude coupée avant la fin.";
          return null;
        }

        // La réflexion produit ses propres blocs : seul le texte compte.
        const texte = (corps.content ?? [])
          .filter((b) => b.type === "text")
          .map((b) => b.text ?? "")
          .join("");

        const propre = nettoyer(texte);
        if (propre.length === 0) {
          dernierEchec = "Claude a répondu sans aucun texte.";
          return null;
        }

        dernierEchec = null;
        return propre;
      } catch (e) {
        dernierEchec = `Réponse illisible : ${e instanceof Error ? e.message : String(e)}`.slice(
          0,
          300,
        );
        return null;
      }
    },
  };
}
