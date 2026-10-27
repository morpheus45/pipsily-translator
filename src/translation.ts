import { ExpoMlkitTranslationModule } from "expo-mlkit-translation";
import type { Language } from "./languages";

/**
 * Traduction texte → texte, avec deux moteurs.
 *
 * 1. ML Kit, sur l'appareil : gratuit, sans quota, et surtout sans réseau.
 *    C'est le moteur principal. Le modèle d'une langue (~30 Mo) est
 *    téléchargé à la première utilisation, puis conservé.
 * 2. MyMemory, par le réseau : sans clé d'API, mais avec un quota
 *    journalier et de la latence. Uniquement un filet de sécurité, si le
 *    premier moteur est indisponible — l'application ne doit jamais se
 *    retrouver muette.
 *
 * Le moteur réellement utilisé est renvoyé avec la traduction : l'écran
 * l'affiche, parce que « hors ligne » et « par le réseau » ne donnent pas
 * la même qualité ni la même vitesse, et que l'utilisateur doit le savoir.
 */

export type Engine = "mlkit" | "network" | "none";

export type TranslationResult = {
  text: string;
  engine: Engine;
};

/**
 * Mis à false par `preloadPair` si le module natif est absent du build :
 * inutile de le solliciter à chaque phrase. Un simple échec de traduction
 * ne le désactive pas, lui, car il est souvent temporaire — modèle encore
 * en cours de téléchargement, ou pas de réseau à la toute première
 * utilisation d'une langue.
 */
let mlkitUsable: boolean | null = null;

async function viaMlkit(text: string, from: Language, to: Language): Promise<TranslationResult | null> {
  if (mlkitUsable === false) return null;

  try {
    // Le module télécharge le modèle manquant avant de traduire.
    const translated = await ExpoMlkitTranslationModule.translate(text, from.mlkit, to.mlkit);

    if (typeof translated !== "string" || translated.length === 0) return null;

    mlkitUsable = true;
    return { text: translated, engine: "mlkit" };
  } catch {
    // Échec possible : modèle non téléchargeable (hors réseau à la première
    // utilisation), ou module absent. On laisse le filet réseau jouer.
    return null;
  }
}

async function viaNetwork(text: string, from: Language, to: Language): Promise<TranslationResult | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const url =
      "https://api.mymemory.translated.net/get" +
      `?q=${encodeURIComponent(text)}` +
      `&langpair=${from.mlkit}|${to.mlkit}`;

    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return null;

    const body = (await response.json()) as {
      responseStatus?: number | string;
      responseData?: { translatedText?: string };
    };

    const translated = body.responseData?.translatedText;
    if (!translated || Number(body.responseStatus) !== 200) return null;

    // Ce service renvoie ses erreurs de quota dans le texte traduit lui-même.
    if (translated.startsWith("MYMEMORY WARNING")) return null;

    return { text: translated, engine: "network" };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/** Pendant la dictée, la même phrase partielle revient plusieurs fois de
 *  suite. Inutile de la retraduire. */
const cache = new Map<string, TranslationResult>();
const CACHE_MAX = 200;

export type TranslateOptions = {
  /**
   * Résultat intermédiaire : la personne parle encore. On n'utilise alors
   * que le moteur sur l'appareil — appeler le réseau cinq fois par seconde
   * épuiserait le quota pour une phrase jamais validée.
   */
  interim?: boolean;
};

export async function translate(
  text: string,
  from: Language,
  to: Language,
  options: TranslateOptions = {},
): Promise<TranslationResult> {
  const trimmed = text.trim();
  if (!trimmed) return { text: "", engine: "none" };
  if (from.mlkit === to.mlkit) return { text: trimmed, engine: "none" };

  const key = `${from.mlkit}>${to.mlkit}:${trimmed}`;
  const hit = cache.get(key);
  if (hit) return hit;

  let result = await viaMlkit(trimmed, from, to);

  if (!result && !options.interim) {
    result = await viaNetwork(trimmed, from, to);
  }

  const final: TranslationResult = result ?? { text: "", engine: "none" };

  if (final.text) {
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
    cache.set(key, final);
  }

  return final;
}

/**
 * Télécharge si besoin les modèles de la paire courante, pour que la
 * première phrase réelle ne paie pas l'attente. Renvoie vrai si les deux
 * langues sont désormais disponibles hors ligne.
 */
export async function preloadPair(from: Language, to: Language): Promise<boolean> {
  if (from.mlkit === to.mlkit) return true;

  try {
    const [hasFrom, hasTo] = await Promise.all([
      ExpoMlkitTranslationModule.hasDownloadedModel(from.mlkit),
      ExpoMlkitTranslationModule.hasDownloadedModel(to.mlkit),
    ]);

    if (hasFrom && hasTo) {
      mlkitUsable = true;
      return true;
    }

    // Une traduction à vide suffit à déclencher le téléchargement.
    const warmed = await viaMlkit("bonjour", from, to);
    return warmed !== null;
  } catch {
    mlkitUsable = false;
    return false;
  }
}

/** Les deux langues de la paire sont-elles utilisables sans réseau ? */
export async function isPairOffline(from: Language, to: Language): Promise<boolean> {
  try {
    const [hasFrom, hasTo] = await Promise.all([
      ExpoMlkitTranslationModule.hasDownloadedModel(from.mlkit),
      ExpoMlkitTranslationModule.hasDownloadedModel(to.mlkit),
    ]);
    return hasFrom && hasTo;
  } catch {
    return false;
  }
}
