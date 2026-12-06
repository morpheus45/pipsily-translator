import * as Speech from "expo-speech";

import { matchesLocale, type Language } from "./languages.ts";

/**
 * Choix de la voix de synthèse.
 *
 * L'application laissait Android décider. Deux défauts en découlaient,
 * tous deux constatés sur l'appareil : la voix changeait d'une phrase à
 * l'autre — Android ne garantit aucun ordre entre les voix d'une même
 * langue — et c'était souvent la plus pauvre qui sortait, alors qu'une
 * meilleure était installée.
 *
 * On choisit donc explicitement, une fois par langue, et on s'y tient.
 */

/** Une voix retenue par langue. null = aucune voix dédiée trouvée. */
const retenues = new Map<string, string | null>();

/**
 * Voix qui se sont tues à l'usage.
 *
 * Android liste aussi des voix qui ne peuvent pas parler : données non
 * installées, ou voix « réseau » quand il n'y a pas de réseau. Rien dans
 * le catalogue ne les distingue ; on ne l'apprend qu'à l'échec.
 */
const ecartees = new Set<string>();

/** Cette voix n'a pas parlé : ne plus la choisir, pour aucune langue. */
export function ecarterVoix(identifiant: string): void {
  ecartees.add(identifiant);
  for (const [cle, retenue] of retenues) if (retenue === identifiant) retenues.delete(cle);
}

let toutes: Speech.Voice[] | null = null;

/**
 * Le catalogue des voix, relu tant qu'il n'a rien donné.
 *
 * Le moteur de synthèse d'Android n'est pas toujours prêt au lancement :
 * il répond alors une liste vide, ou lève. Retenir ce vide condamnait le
 * choix de la voix pour toute la session — et Android reprenait sa
 * sélection au hasard, d'où une voix différente à chaque phrase.
 */
async function catalogue(): Promise<Speech.Voice[]> {
  if (toutes && toutes.length > 0) return toutes;
  try {
    const lues = await Speech.getAvailableVoicesAsync();
    toutes = Array.isArray(lues) ? lues : [];
  } catch {
    toutes = [];
  }
  return toutes;
}

/**
 * Note d'une voix pour une langue donnée. Plus c'est haut, mieux c'est.
 *
 * L'exactitude de la locale passe avant la qualité : une voix française
 * de France standard vaut mieux, pour un francophone de France, qu'une
 * voix canadienne même supérieure.
 */
function note(voix: Speech.Voice, langue: Language): number {
  const attendue = langue.tts.toLowerCase();
  const sienne = voix.language.replace(/_/g, "-").toLowerCase();

  let n = 0;
  if (sienne === attendue) n += 10;
  if (voix.quality === Speech.VoiceQuality.Enhanced) n += 4;
  // Une voix « réseau » attend un serveur avant de parler, et se tait
  // hors ligne : celle de l'appareil passe devant, à locale égale.
  if (/network/i.test(voix.identifier)) n -= 5;
  return n;
}

/** L'identifiant de la meilleure voix installée pour cette langue. */
export async function choisirVoix(langue: Language): Promise<string | null> {
  const cle = langue.tts;
  const connue = retenues.get(cle);
  if (connue) return connue;

  const candidates = (await catalogue()).filter(
    (v) => matchesLocale(langue, v.language) && !ecartees.has(v.identifier),
  );

  // Rien trouvé : on ne retient pas cette absence. Le moteur peut très
  // bien répondre au prochain essai, et on laisse Android se débrouiller
  // en attendant plutôt que de figer l'échec.
  if (candidates.length === 0) return null;

  // Tri complet et déterministe : à note égale, l'ordre alphabétique
  // tranche. Sans ce dernier critère, deux voix équivalentes pourraient
  // encore alterner d'un lancement à l'autre.
  const meilleure = [...candidates].sort((a, b) => {
    const ecart = note(b, langue) - note(a, langue);
    return ecart !== 0 ? ecart : a.identifier.localeCompare(b.identifier);
  })[0];

  retenues.set(cle, meilleure.identifier);
  return meilleure.identifier;
}

/** Une voix de qualité supérieure existe-t-elle pour cette langue ? */
export async function voixSuperieure(langue: Language): Promise<boolean> {
  return (await catalogue()).some(
    (v) =>
      matchesLocale(langue, v.language) &&
      v.quality === Speech.VoiceQuality.Enhanced,
  );
}
