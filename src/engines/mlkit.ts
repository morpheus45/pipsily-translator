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
 *
 * C'est aussi la brique dont dépend tout l'usage hors ligne, d'où le soin
 * mis ici à distinguer les échecs : un modèle absent se télécharge, un
 * module natif manquant ne se répare pas. Les confondre condamnait le
 * moteur pour toute la session dès le premier incident réseau.
 */

/**
 * Le module natif est-il réellement là ?
 *
 * Seule panne définitive : le binaire n'est pas dans l'APK. Tout le reste
 * — modèle absent, réseau coupé, Play Services en cours de mise à jour —
 * est passager et ne doit jamais désactiver le moteur.
 */
const moduleAbsent = typeof ExpoMlkitTranslationModule?.translate !== "function";

/** Pourquoi la dernière tentative a échoué. Sert à l'afficher à l'écran. */
export type EchecMlkit = "module" | "modele" | "inconnu";

let dernierEchec: EchecMlkit | null = null;
/**
 * Le message brut rendu par ML Kit.
 *
 * Il était avalé par le catch, et il ne restait qu'« échec » à afficher —
 * de quoi tourner en rond en suppositions. ML Kit nomme pourtant sa
 * cause : modèle introuvable, réseau, Play Services indisponible.
 */
let dernierMessage: string | null = null;

export function dernierEchecMlkit(): EchecMlkit | null {
  return dernierEchec;
}

export function dernierMessageMlkit(): string | null {
  return dernierMessage;
}

function retenir(e: unknown): void {
  const brut =
    e instanceof Error
      ? `${(e as Error & { code?: string }).code ?? ""} ${e.message}`.trim()
      : String(e);
  dernierMessage = brut.slice(0, 300) || null;
}

export async function traduireHorsLigne(
  text: string,
  from: Language,
  to: Language,
): Promise<string | null> {
  if (moduleAbsent) {
    dernierEchec = "module";
    return null;
  }

  try {
    // Le module appelle downloadModelIfNeeded() : le modèle manquant est
    // téléchargé avant la traduction, ce qui demande le réseau une fois.
    const traduit = await ExpoMlkitTranslationModule.translate(text, from.mlkit, to.mlkit);
    if (typeof traduit !== "string" || traduit.length === 0) {
      dernierEchec = "inconnu";
      dernierMessage = "Le moteur a répondu une chaîne vide.";
      return null;
    }
    dernierEchec = null;
    dernierMessage = null;
    return traduit;
  } catch (e) {
    // Le cas de loin le plus courant : le modèle n'est pas sur l'appareil
    // et le téléchargement n'a pas abouti. Passager, donc on n'invalide
    // surtout pas le moteur.
    dernierEchec = "modele";
    retenir(e);
    return null;
  }
}

export const mlkitEngine: Engine = {
  id: "mlkit",
  available: () => !moduleAbsent,
  translate: (request) => traduireHorsLigne(request.text, request.from, request.to),
};

/** Le module natif est-il utilisable sur cet appareil ? */
export function mlkitDisponible(): boolean {
  return !moduleAbsent;
}

/** Ce modèle de langue est-il déjà sur l'appareil ? */
export async function modelePresent(langue: Language): Promise<boolean> {
  if (moduleAbsent) return false;
  try {
    return await ExpoMlkitTranslationModule.hasDownloadedModel(langue.mlkit);
  } catch (e) {
    retenir(e);
    // Gestionnaire de modèles indisponible : on l'ignore pour cette fois.
    // Le condamner ici rendait l'application inutilisable hors ligne après
    // un simple hoquet de Play Services.
    return false;
  }
}

/** Les deux langues sont-elles déjà téléchargées ? */
export async function paireHorsLigne(from: Language, to: Language): Promise<boolean> {
  if (from.mlkit === to.mlkit) return true;
  const [a, b] = await Promise.all([modelePresent(from), modelePresent(to)]);
  return a && b;
}

/**
 * Télécharge les modèles de la paire.
 *
 * ML Kit n'expose pas de téléchargement explicite : une traduction à vide
 * déclenche `downloadModelIfNeeded()`, qui ramène les deux modèles. On
 * vérifie ensuite réellement leur présence plutôt que de se fier au
 * résultat — un secours réseau aurait pu répondre à la place.
 */
export async function prechargerPaire(from: Language, to: Language): Promise<boolean> {
  if (from.mlkit === to.mlkit) return true;
  if (await paireHorsLigne(from, to)) return true;

  await traduireHorsLigne("bonjour", from, to);
  return paireHorsLigne(from, to);
}
