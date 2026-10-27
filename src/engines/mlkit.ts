import { ExpoMlkitTranslationModule } from "expo-mlkit-translation";
import type { Language } from "../languages.ts";
import type { Engine } from "./types.ts";

/**
 * Traducteur embarqué de Google, sur l'appareil.
 *
 * Seul moteur à fonctionner sans réseau, et le seul assez rapide pour
 * traduire pendant qu'on parle. En contrepartie, c'est un petit modèle
 * phrase à phrase : il rend des mots justes mais une syntaxe approximative
 * et ignore le registre. Il sert de filet, pas de référence.
 */

/** Mis à false si le module natif manque : inutile d'insister. */
let utilisable: boolean | null = null;

export async function traduireHorsLigne(
  text: string,
  from: Language,
  to: Language,
): Promise<string | null> {
  if (utilisable === false) return null;

  try {
    // Le module télécharge le modèle manquant avant de traduire.
    const traduit = await ExpoMlkitTranslationModule.translate(text, from.mlkit, to.mlkit);
    if (typeof traduit !== "string" || traduit.length === 0) return null;
    utilisable = true;
    return traduit;
  } catch {
    // Souvent temporaire : modèle en cours de téléchargement, ou première
    // utilisation sans réseau. On ne condamne pas le moteur pour autant.
    return null;
  }
}

export const mlkitEngine: Engine = {
  id: "mlkit",
  available: () => utilisable !== false,
  translate: (request) => traduireHorsLigne(request.text, request.from, request.to),
};

/** Les deux langues sont-elles déjà téléchargées ? */
export async function paireHorsLigne(from: Language, to: Language): Promise<boolean> {
  if (from.mlkit === to.mlkit) return true;
  try {
    const [a, b] = await Promise.all([
      ExpoMlkitTranslationModule.hasDownloadedModel(from.mlkit),
      ExpoMlkitTranslationModule.hasDownloadedModel(to.mlkit),
    ]);
    return a && b;
  } catch {
    utilisable = false;
    return false;
  }
}

/**
 * Télécharge les modèles de la paire pour que la première phrase réelle
 * n'attende pas. Renvoie vrai si la paire est ensuite utilisable hors ligne.
 */
export async function prechargerPaire(from: Language, to: Language): Promise<boolean> {
  if (from.mlkit === to.mlkit) return true;
  if (await paireHorsLigne(from, to)) return true;
  // Une traduction à vide suffit à déclencher le téléchargement.
  return (await traduireHorsLigne("bonjour", from, to)) !== null;
}
