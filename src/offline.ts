import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import * as Speech from "expo-speech";
import { ExpoSpeechRecognitionModule } from "expo-speech-recognition";

import { matchesLocale, type Language } from "./languages.ts";
import { voixSuperieure } from "./voix.ts";
import {
  dernierMessageMlkit,
  mlkitDisponible,
  paireHorsLigne,
  prechargerPaire,
} from "./engines/index.ts";

/**
 * Fonctionner sans réseau.
 *
 * Trois briques indépendantes doivent être réunies, et c'est la raison
 * d'être de ce module : jusqu'ici l'application en téléchargeait une seule,
 * en silence, et ne disait rien quand ça échouait. Un écran vide sans
 * explication, c'est le pire des cas — l'utilisateur ne peut qu'attendre
 * quelque chose qui ne viendra jamais.
 *
 *  1. La traduction  — modèles ML Kit, ~30 Mo par langue
 *  2. La parole      — pack de reconnaissance d'Android, par locale
 *  3. La voix        — voix de synthèse installée pour la langue
 *
 * Sans la 1, rien n'est traduit. Sans la 2, le micro réclame le réseau
 * même quand la traduction, elle, fonctionnerait. Sans la 3, le texte
 * s'affiche mais rien n'est lu à voix haute.
 */

export type EtatBrique =
  /** Disponible sans réseau. */
  | "pret"
  /** Absent, mais téléchargeable. */
  | "manquant"
  /** Impossible sur cet appareil : inutile de proposer quoi que ce soit. */
  | "indisponible"
  /** Téléchargement en cours. */
  | "encours"
  /** La dernière tentative a échoué. */
  | "echec"
  /** Pas encore vérifié. */
  | "inconnu";

export type CleBrique = "traduction" | "parole" | "voix";

export type Brique = {
  cle: CleBrique;
  titre: string;
  /** Ce que l'on perd si elle manque. Jamais une formule vague. */
  aide: string;
  etat: EtatBrique;
};

export type Offline = {
  /** Traduction ET parole disponibles : la conversation tient sans réseau. */
  pret: boolean;
  briques: Brique[];
  occupe: boolean;
  /**
   * Un téléchargement a été tenté et les modèles manquent toujours.
   *
   * Sans ce drapeau, l'examen qui suit la tentative réécrivait « échec »
   * en « à télécharger » : l'échec disparaissait avant d'être lu, et le
   * bouton paraissait ne rien faire du tout.
   */
  echoue: boolean;
  /** Le message brut de ML Kit sur le dernier échec, s'il y en a un. */
  message: string | null;
  /** Le pack de reconnaissance de cette langue est installé. */
  paroleInstallee: (langue: Language) => boolean;
  /** Lance ce qui manque, et réévalue ensuite. */
  preparer: () => void;
};

const TITRES: Record<CleBrique, { titre: string; aide: string }> = {
  traduction: {
    titre: "Modèles de traduction",
    aide: "Environ 30 Mo par langue. Sans eux, aucune traduction hors réseau.",
  },
  parole: {
    titre: "Reconnaissance vocale",
    aide: "Pack de dictée d'Android. Sans lui, le micro réclame le réseau.",
  },
  voix: {
    titre: "Voix de synthèse",
    aide: "Sans elle, la traduction s'affiche mais n'est pas lue à voix haute.",
  },
};

/** Les locales de dictée déjà installées sur l'appareil. */
async function localesInstallees(): Promise<string[] | null> {
  try {
    const { installedLocales } = await ExpoSpeechRecognitionModule.getSupportedLocales({});
    return installedLocales;
  } catch {
    // Android 12 et antérieurs ne savent pas répondre. On ne prétend pas
    // pour autant que rien n'est installé : l'état reste inconnu.
    return null;
  }
}

async function voixInstallees(): Promise<string[] | null> {
  try {
    const voix = await Speech.getAvailableVoicesAsync();
    return voix.map((v) => v.language);
  } catch {
    return null;
  }
}

export function useOffline(top: Language, bottom: Language): Offline {
  const [traduction, setTraduction] = useState<EtatBrique>("inconnu");
  const [parole, setParole] = useState<EtatBrique>("inconnu");
  const [voix, setVoix] = useState<EtatBrique>("inconnu");
  const [occupe, setOccupe] = useState(false);
  const [echoue, setEchoue] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  /** Une voix de qualité supérieure existe pour les deux langues. */
  const [voixRiche, setVoixRiche] = useState<boolean | null>(null);

  /** Locales de dictée installées, pour `requiresOnDeviceRecognition`. */
  const installees = useRef<string[] | null>(null);

  /** Jeton de paire : jette les résultats qui portent sur l'ancienne. */
  const jeton = useRef(0);
  /** Lisible depuis `examiner`, qui ne doit pas dépendre de l'état React. */
  const echoueRef = useRef(false);

  const examiner = useCallback(async () => {
    const mien = ++jeton.current;
    const garde = () => jeton.current === mien;

    // --- Traduction ---
    if (!mlkitDisponible()) {
      if (garde()) setTraduction("indisponible");
    } else {
      const presente = await paireHorsLigne(top, bottom);
      if (garde()) {
        if (presente === true) {
          setTraduction("pret");
          setEchoue(false);
        } else if (presente === null) {
          // L'inventaire des modèles est inutilisable sur cet appareil.
          // Affirmer « manquant » serait faux : ils sont peut-être là. On
          // ne peut le savoir qu'en traduisant, ce que fait le bouton.
          setTraduction(echoueRef.current ? "echec" : "inconnu");
        } else {
          setTraduction(echoueRef.current ? "echec" : "manquant");
        }
      }
    }

    // --- Parole ---
    const locales = await localesInstallees();
    installees.current = locales;
    if (garde()) {
      if (locales === null) setParole("inconnu");
      else {
        const couverte = (l: Language) => locales.some((loc) => matchesLocale(l, loc));
        setParole(couverte(top) && couverte(bottom) ? "pret" : "manquant");
      }
    }

    // --- Voix ---
    const langues = await voixInstallees();
    const riches = await Promise.all([voixSuperieure(top), voixSuperieure(bottom)]);
    if (garde()) {
      setVoixRiche(riches.every(Boolean));
      if (langues === null) setVoix("inconnu");
      else {
        const couverte = (l: Language) => langues.some((loc) => matchesLocale(l, loc));
        // Une voix ne se télécharge pas depuis l'application : c'est un
        // réglage système. On informe, on ne promet pas de le réparer.
        setVoix(couverte(top) && couverte(bottom) ? "pret" : "indisponible");
      }
    }
  }, [top, bottom]);

  useEffect(() => {
    void examiner();
  }, [examiner]);

  const preparer = useCallback(() => {
    if (occupe) return;
    setOccupe(true);

    const mien = jeton.current;

    (async () => {
      // --- Modèles de traduction ---
      if (mlkitDisponible() && traduction !== "pret") {
        setTraduction("encours");
        // Séquentiel, pas en parallèle : ML Kit range un modèle par langue
        // et deux téléchargements simultanés sur la même paire se gênent.
        const aller = await prechargerPaire(top, bottom);
        const retour = await prechargerPaire(bottom, top);
        const ok = aller && retour;
        echoueRef.current = !ok;
        if (jeton.current === mien) {
          setEchoue(!ok);
          setMessage(ok ? null : dernierMessageMlkit());
          setTraduction(ok ? "pret" : "echec");
        }
      }

      // --- Pack de dictée ---
      // Android 13+ seulement. Sur 13, cela ouvre une boîte de dialogue
      // système et n'émet aucun événement : on ne peut pas attendre un
      // résultat, seulement réexaminer ensuite.
      if (Platform.OS === "android" && parole !== "pret") {
        setParole("encours");
        let demande = false;
        for (const langue of [top, bottom]) {
          try {
            await ExpoSpeechRecognitionModule.androidTriggerOfflineModelDownload({
              locale: langue.stt,
            });
            demande = true;
          } catch {
            /* Android 12 ou moteur sans téléchargement : on passe. */
          }
        }
        if (jeton.current === mien && !demande) setParole("echec");
      }

      if (jeton.current === mien) {
        setOccupe(false);
        await examiner();
      } else {
        setOccupe(false);
      }
    })();
  }, [occupe, traduction, parole, top, bottom, examiner]);

  const paroleInstallee = useCallback((langue: Language) => {
    const locales = installees.current;
    if (locales === null) return false;
    return locales.some((loc) => matchesLocale(langue, loc));
  }, []);

  const briques: Brique[] = [
    { cle: "traduction", ...TITRES.traduction, etat: traduction },
    { cle: "parole", ...TITRES.parole, etat: parole },
    {
      cle: "voix",
      titre: TITRES.voix.titre,
      // Dire laquelle est utilisée. « Robotique » n'est pas un défaut de
      // l'application : c'est la voix de base d'Android, et une meilleure
      // s'installe depuis les réglages du système.
      aide:
        voix !== "pret"
          ? TITRES.voix.aide
          : voixRiche === true
            ? "Voix de qualité supérieure installée pour les deux langues."
            : voixRiche === false
              ? "Seule la voix de base est installée — c'est elle qui sonne mécanique. Réglages Android → Langues → Synthèse vocale → Google → Installer les données vocales."
              : TITRES.voix.aide,
      etat: voix,
    },
  ];

  return {
    // La voix n'entre pas dans le compte : sans elle on lit à l'écran,
    // ce qui reste une conversation utilisable.
    pret: traduction === "pret" && parole === "pret",
    briques,
    occupe,
    echoue,
    message,
    paroleInstallee,
    preparer,
  };
}
