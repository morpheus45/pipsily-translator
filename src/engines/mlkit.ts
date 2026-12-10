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

/**
 * Au-delà, on rend la main. Sans réseau et sans modèle, ML Kit attend un
 * téléchargement qui ne vient pas : l'écran restait sur « Traduction… ».
 */
const DELAI = 20000;

export const mlkitEngine: Engine = {
  id: "mlkit",
  available: () => !moduleAbsent,
  translate: (request) => {
    let minuteur: ReturnType<typeof setTimeout> | undefined;
    const tropLong = new Promise<null>((r) => {
      minuteur = setTimeout(() => {
        dernierEchec = "modele";
        r(null);
      }, DELAI);
    });
    return Promise.race([
      traduireHorsLigne(request.text, request.from, request.to),
      tropLong,
    ]).finally(() => clearTimeout(minuteur));
  },
};

/** Le module natif est-il utilisable sur cet appareil ? */
export function mlkitDisponible(): boolean {
  return !moduleAbsent;
}

/** Mot neutre et court, pour éprouver une paire sans rien afficher. */
const SONDE = "bonjour";

/**
 * Ce modèle est-il sur l'appareil ? `null` quand on ne peut pas le savoir.
 *
 * Un échec de l'inventaire n'est pas retenu comme message : appelé juste
 * après une traduction ratée, il écraserait la vraie cause à l'écran.
 */
export async function modelePresent(langue: Language): Promise<boolean | null> {
  if (moduleAbsent) return false;
  try {
    return await ExpoMlkitTranslationModule.hasDownloadedModel(langue.mlkit);
  } catch {
    return null;
  }
}

/**
 * Les deux langues sont-elles disponibles hors ligne ?
 *
 * `null` signifie que l'inventaire est inutilisable sur cet appareil.
 * L'appelant doit alors décider s'il préfère sonder — ce qui déclenche un
 * téléchargement — ou rester dans l'incertitude.
 */
export async function paireHorsLigne(
  from: Language,
  to: Language,
): Promise<boolean | null> {
  if (from.mlkit === to.mlkit) return true;
  const [a, b] = await Promise.all([modelePresent(from), modelePresent(to)]);
  if (a === null || b === null) return null;
  return a && b;
}

/**
 * Télécharge les modèles de la paire, et dit si elle marche ensuite.
 *
 * ML Kit n'expose pas de téléchargement explicite : une traduction à vide
 * déclenche `downloadModelIfNeeded()`, qui ramène les deux modèles.
 *
 * La preuve du succès est cette traduction elle-même, et non l'inventaire.
 * Si le mot sonde revient traduit, c'est que le
 * modèle est là : aucun autre moteur n'intervient ici.
 */
export async function prechargerPaire(from: Language, to: Language): Promise<boolean> {
  if (from.mlkit === to.mlkit) return true;
  if ((await paireHorsLigne(from, to)) === true) return true;

  const sonde = await traduireHorsLigne(SONDE, from, to);
  if (sonde !== null) return true;

  return (await paireHorsLigne(from, to)) === true;
}
