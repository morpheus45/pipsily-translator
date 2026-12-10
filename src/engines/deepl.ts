import { fetchWithTimeout, type Engine, type TranslationRequest } from "./types.ts";

/**
 * DeepL, en mode qualité.
 *
 * Deux détails de son API comptent beaucoup ici :
 *  - `context` transmet les échanges précédents SANS être facturé, ce qui
 *    rend le contexte gratuit — exactement ce dont une conversation a besoin ;
 *  - `model_type: quality_optimized` demande le modèle le plus soigné
 *    plutôt que le plus rapide.
 *
 * DeepL ne couvre qu'une trentaine de langues, bien moins que les 59 du
 * traducteur embarqué : hors de cette liste, le moteur se déclare
 * indisponible et laisse la main au suivant.
 */

/** Nos codes vers ceux de DeepL. Les absents ne sont pas pris en charge. */
const CIBLES: Record<string, string> = {
  ar: "AR", bg: "BG", cs: "CS", da: "DA", de: "DE", el: "EL",
  en: "EN-US", es: "ES", et: "ET", fi: "FI", fr: "FR", he: "HE",
  hu: "HU", id: "ID", it: "IT", ja: "JA", ko: "KO", lt: "LT",
  lv: "LV", nl: "NL", no: "NB", pl: "PL", pt: "PT-BR", ro: "RO",
  ru: "RU", sk: "SK", sl: "SL", sv: "SV", th: "TH", tr: "TR",
  uk: "UK", vi: "VI", zh: "ZH",
};

/** La source n'accepte pas les variantes régionales : EN, pas EN-US. */
function source(code: string): string | null {
  const cible = CIBLES[code];
  return cible ? cible.split("-")[0] : null;
}

/** Les clés gratuites se terminent par `:fx` et visent un autre domaine. */
function endpoint(cle: string): string {
  return cle.trim().endsWith(":fx")
    ? "https://api-free.deepl.com/v2/translate"
    : "https://api.deepl.com/v2/translate";
}

/** Pourquoi le dernier appel n'a rien rendu, comme pour Gemini et Claude. */
let dernierEchec: string | null = null;

export function dernierEchecDeepl(): string | null {
  return dernierEchec;
}

function expliquer(status: number): string {
  if (status === 401 || status === 403) return "Clé DeepL refusée. Vérifie-la dans les réglages.";
  if (status === 456) return "Quota DeepL du mois épuisé.";
  if (status === 429) return "Trop de demandes à DeepL. Réessaie dans un instant.";
  return `HTTP ${status}`;
}

export function supporteDeepl(code: string): boolean {
  return code in CIBLES;
}

export function deeplEngine(cle: string | null): Engine {
  return {
    id: "deepl",

    available: (request) =>
      Boolean(cle) &&
      !request.interim &&
      supporteDeepl(request.from.mlkit) &&
      supporteDeepl(request.to.mlkit),

    translate: async (request) => {
      if (!cle) return null;

      const cible = CIBLES[request.to.mlkit];
      const depart = source(request.from.mlkit);
      if (!cible || !depart) return null;

      const corps: Record<string, unknown> = {
        text: [request.text],
        source_lang: depart,
        target_lang: cible,
        // Le modèle soigné plutôt que le plus rapide.
        model_type: "quality_optimized",
        // Le texte sort d'une dictée : la ponctuation d'origine n'est pas fiable.
        split_sentences: "1",
      };

      // Gratuit côté facturation, et c'est ce qui lève les ambiguïtés.
      if (request.context.length > 0) {
        corps.context = request.context.slice(-6).map((l) => l.source).join(" ");
      }

      // DeepL n'accepte le registre que sur certaines langues ; en cas de
      // refus on retentera sans, plus bas.
      if (request.formality === "formel") corps.formality = "prefer_more";
      if (request.formality === "familier") corps.formality = "prefer_less";

      const envoyer = (charge: Record<string, unknown>) =>
        fetchWithTimeout(
          endpoint(cle),
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `DeepL-Auth-Key ${cle.trim()}`,
            },
            body: JSON.stringify(charge),
          },
          12000,
        );

      let reponse = await envoyer(corps);

      // 400 sur une langue qui n'accepte pas le registre : on réessaie sans.
      if (reponse && reponse.status === 400 && "formality" in corps) {
        const { formality, ...sansRegistre } = corps;
        reponse = await envoyer(sansRegistre);
      }

      if (!reponse || !reponse.ok) {
        dernierEchec = reponse ? expliquer(reponse.status) : "Pas de réponse de DeepL.";
        return null;
      }
      dernierEchec = null;

      try {
        const data = (await reponse.json()) as {
          translations?: { text?: string }[];
        };
        const texte = data.translations?.[0]?.text?.trim();
        return texte && texte.length > 0 ? texte : null;
      } catch {
        return null;
      }
    },
  };
}
