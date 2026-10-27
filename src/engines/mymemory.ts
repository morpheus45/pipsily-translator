import { fetchWithTimeout, type Engine } from "./types.ts";

/**
 * Dernier recours : un service de traduction sans clé d'API.
 *
 * Qualité moyenne et quota journalier, mais il ne demande aucune
 * configuration. Il n'est là que pour une chose : qu'une personne qui vient
 * d'installer l'application, sans clé et sans modèle téléchargé, obtienne
 * quand même une traduction au lieu d'un écran vide.
 */
export const mymemoryEngine: Engine = {
  id: "mymemory",

  // Jamais pendant la dictée : cinq appels par seconde videraient le quota.
  available: (request) => !request.interim,

  translate: async (request) => {
    const url =
      "https://api.mymemory.translated.net/get" +
      `?q=${encodeURIComponent(request.text)}` +
      `&langpair=${request.from.mlkit}|${request.to.mlkit}`;

    const reponse = await fetchWithTimeout(url, {}, 8000);
    if (!reponse || !reponse.ok) return null;

    try {
      const corps = (await reponse.json()) as {
        responseStatus?: number | string;
        responseData?: { translatedText?: string };
      };

      const texte = corps.responseData?.translatedText;
      if (!texte || Number(corps.responseStatus) !== 200) return null;

      // Ce service renvoie ses erreurs de quota dans le champ de traduction
      // lui-même : sans ce garde-fou, l'application lirait l'avertissement
      // à voix haute.
      if (texte.startsWith("MYMEMORY WARNING")) return null;

      return texte;
    } catch {
      return null;
    }
  },
};
