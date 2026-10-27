import { useCallback, useEffect, useRef, useState } from "react";
import * as Haptics from "expo-haptics";
import * as Speech from "expo-speech";
import { useSharedValue, type SharedValue } from "react-native-reanimated";
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from "expo-speech-recognition";

import type { Language } from "./languages.ts";
import {
  dernierEchecMlkit,
  translate,
  type EchecMlkit,
  type ContextLine,
  type EngineConfig,
  type EngineId,
  type Formality,
} from "./engines/index.ts";

/**
 * Un tour de parole, de bout en bout : écouter → transcrire → traduire → dire.
 *
 * Ce hook est instancié UNE SEULE FOIS, à la racine. Le module de
 * reconnaissance est un singleton natif : deux instances du hook recevraient
 * chacune tous les événements et se marcheraient dessus.
 */

/**
 * Pourquoi aucune traduction n'est sortie.
 *
 * L'ancien message unique — « ni clé, ni modèle, ni réseau » — laissait
 * chercher laquelle des trois causes s'appliquait. Chacune appelle une
 * action différente, et l'écran doit nommer la bonne.
 */
function echecTraduction(config: EngineConfig, echec: EchecMlkit | null): string {
  if (echec === "module") {
    return "Le traducteur embarqué est absent de cette version. Ajoute une clé pour traduire.";
  }
  if (config.geminiKey || config.deeplKey) {
    return "Le service de traduction n'a pas répondu. Vérifie le réseau, ou télécharge les modèles hors ligne.";
  }
  if (echec === "modele") {
    return "Modèles hors ligne absents et aucune clé configurée. Appuie sur ✦ pour les télécharger.";
  }
  return "Aucun moteur n'a pu traduire. Appuie sur ✦ pour télécharger les langues ou ajouter une clé.";
}

export type Side = "top" | "bottom";
export type Phase = "idle" | "listening" | "translating" | "speaking";

export type Turn = {
  /** Le côté de l'écran qui a parlé. */
  side: Side;
  /** Ce qui a été entendu, dans la langue du locuteur. */
  source: string;
  /** La traduction, dans la langue de l'interlocuteur. */
  target: string;
  /** Le moteur qui a produit la traduction, null tant qu'il n'y en a pas. */
  engine: EngineId | null;
  /** Faux tant que le locuteur n'a pas fini sa phrase. */
  settled: boolean;
};

const ERRORS: Record<string, string> = {
  "no-speech": "Rien entendu. Reprends plus près du micro.",
  "audio-capture": "Le micro est inaccessible. Une autre application l'utilise peut-être.",
  "not-allowed": "L'accès au micro a été refusé.",
  "service-not-allowed": "La reconnaissance vocale n'est pas disponible sur cet appareil.",
  "language-not-supported": "Cette langue n'est pas reconnue à la voix sur cet appareil.",
  network: "La reconnaissance vocale a besoin du réseau pour cette langue.",
  busy: "La reconnaissance vocale est déjà occupée.",
  client: "La reconnaissance vocale s'est interrompue. Réessaie.",
};

export type Conversation = {
  phase: Phase;
  /** Le côté dont le micro est ouvert, ou null. */
  active: Side | null;
  turn: Turn | null;
  error: string | null;
  /** Niveau sonore 0→1, sur le thread UI. Jamais dans un state React. */
  volume: SharedValue<number>;
  listen: (side: Side) => Promise<void>;
  stop: () => void;
  replay: () => void;
  clearError: () => void;
};

export function useConversation(
  languageOf: Record<Side, Language>,
  config: EngineConfig,
  formality: Formality,
  /** Le pack de dictée de cette langue est-il sur l'appareil ? */
  paroleInstallee: (langue: Language) => boolean,
): Conversation {
  const [phase, setPhase] = useState<Phase>("idle");
  const [active, setActive] = useState<Side | null>(null);
  const [turn, setTurn] = useState<Turn | null>(null);
  const [error, setError] = useState<string | null>(null);

  const volume = useSharedValue(0);

  /** Micro ouvert, pour l'affichage. Remis à zéro dès que le micro se ferme. */
  const activeRef = useRef<Side | null>(null);
  /**
   * Le côté à qui appartient le tour de parole en cours de traitement.
   * Volontairement distinct de `activeRef` : sur un arrêt manuel, Android
   * ferme le micro (`end`) avant de livrer le dernier résultat, et sans ce
   * ref la phrase finale serait purement perdue.
   */
  const turnSide = useRef<Side | null>(null);
  /** Numéro du tour de parole. Change à chaque nouvelle écoute, pour jeter
   *  les traductions du tour précédent encore en vol. */
  const turnSeq = useRef(0);
  /** Dernier texte confié à la traduction partielle. Sert à ne pas le
   *  retraduire, et à reconnaître une réponse devenue obsolète. */
  const interimSent = useRef("");
  /**
   * Les derniers échanges, dans leur langue d'origine.
   *
   * C'est ce qui permet au moteur de savoir à quoi renvoie « il », de ne pas
   * changer de registre en cours de conversation, et de lever les
   * homonymies. Gardé en mémoire seulement : rien n'est écrit sur le disque.
   */
  const history = useRef<ContextLine[]>([]);

  const speak = useCallback((text: string, language: Language) => {
    if (!text) return;
    Speech.stop();
    Speech.speak(text, {
      language: language.tts,
      rate: 0.95,
      onDone: () => setPhase("idle"),
      onStopped: () => setPhase("idle"),
      onError: () => setPhase("idle"),
    });
  }, []);

  // --- Événements de reconnaissance -------------------------------------

  useSpeechRecognitionEvent("start", () => setPhase("listening"));

  useSpeechRecognitionEvent("volumechange", (event) => {
    // La plage native va de -2 à 10 ; en dessous de 0 c'est inaudible.
    const level = Math.max(0, Math.min(1, event.value / 10));
    volume.set(level);
  });

  useSpeechRecognitionEvent("result", (event) => {
    // `turnSide` et non `activeRef` : le micro peut déjà être fermé.
    const side = turnSide.current;
    if (!side) return;

    const heard = event.results[0]?.transcript?.trim() ?? "";
    if (!heard) return;

    const from = languageOf[side];
    const to = languageOf[side === "top" ? "bottom" : "top"];
    const ticket = turnSeq.current;

    if (!event.isFinal) {
      // Afficher tout de suite ce qui est entendu : c'est ce qui donne la
      // sensation de temps réel, avant même d'avoir traduit. La traduction
      // déjà affichée est conservée, sinon elle clignoterait à chaque mot.
      setTurn((current) => ({
        side,
        source: heard,
        target: current && current.side === side && !current.settled ? current.target : "",
        engine: current && current.side === side && !current.settled ? current.engine : null,
        settled: false,
      }));

      // Traduction partielle, uniquement sur l'appareil (cf. translation.ts).
      if (heard !== interimSent.current) {
        interimSent.current = heard;
        translate(
          {
            text: heard,
            from,
            to,
            context: history.current,
            formality,
            interim: true,
          },
          config,
        ).then((result) => {
          // Obsolète si le tour a changé, ou si un texte plus récent est
          // parti depuis : afficher l'ancien ferait reculer l'écran.
          if (turnSeq.current !== ticket) return;
          if (interimSent.current !== heard) return;
          if (!result.text) return;

          setTurn((current) =>
            current && !current.settled
              ? { ...current, target: result.text, engine: result.engine }
              : current,
          );
        }).catch(() => {
          // L'aperçu n'est qu'un confort : son échec ne doit rien
          // interrompre. La phrase complète retentera, et c'est elle qui
          // signalera le problème si elle échoue à son tour.
        });
      }
      return;
    }

    // Phrase terminée : traduction définitive, puis lecture à voix haute.
    interimSent.current = "";
    setPhase("translating");
    setTurn((current) => ({
      side,
      source: heard,
      // Garder la traduction partielle à l'écran pendant le calcul de la
      // version définitive, plutôt que de vider le panneau.
      target: current && current.side === side ? current.target : "",
      engine: current && current.side === side ? current.engine : null,
      settled: true,
    }));

    translate(
      { text: heard, from, to, context: history.current, formality, interim: false },
      config,
    ).then((result) => {
      if (turnSeq.current !== ticket) return;

      if (!result.text) {
        setPhase("idle");
        setError(
          echecTraduction(config, dernierEchecMlkit()),
        );
        return;
      }

      // La phrase rejoint le contexte des suivantes. Six tours suffisent à
      // lever les ambiguïtés sans alourdir chaque requête.
      history.current = [...history.current, { source: heard, lang: from.label }].slice(-6);

      setTurn({ side, source: heard, target: result.text, engine: result.engine, settled: true });

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setPhase("speaking");
      speak(result.text, to);
    }).catch(() => {
      // Sans ce filet, une exception laissait le panneau sur « … » pour
      // toujours : pas de traduction, pas de voix, et aucun message.
      if (turnSeq.current !== ticket) return;
      setPhase("idle");
      setError("La traduction s'est interrompue. Réessaie.");
    });
  });

  useSpeechRecognitionEvent("error", (event) => {
    // "aborted" est le résultat normal d'un arrêt volontaire.
    if (event.error === "aborted") return;
    setError(ERRORS[event.error] ?? `Erreur de reconnaissance (${event.error}).`);
    setPhase("idle");
    setActive(null);
    activeRef.current = null;
    // Ici le tour est abandonné : plus aucun résultat n'est attendu.
    turnSide.current = null;
    turnSeq.current++;
    volume.set(0);
  });

  useSpeechRecognitionEvent("end", () => {
    // Le micro se ferme, mais `turnSide` reste : le dernier résultat peut
    // encore arriver, et il faut savoir à qui il appartient.
    setActive(null);
    activeRef.current = null;
    volume.set(0);
    // Ne pas repasser en "idle" ici : la traduction ou la lecture peut être
    // encore en cours alors que le micro est déjà fermé.
    setPhase((current) => (current === "listening" ? "idle" : current));
  });

  // --- Actions ----------------------------------------------------------

  const listen = useCallback(
    async (side: Side) => {
      // Couper la voix de synthèse AVANT d'ouvrir le micro, sinon il
      // s'entend parler et transcrit sa propre traduction.
      Speech.stop();

      if (activeRef.current) {
        ExpoSpeechRecognitionModule.abort();
      }

      setError(null);

      const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!permission.granted) {
        setError("Sans accès au micro, l'application ne peut pas écouter.");
        return;
      }

      if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
        setError("Aucun moteur de reconnaissance vocale n'est installé sur cet appareil.");
        return;
      }

      const from = languageOf[side];

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

      turnSeq.current++;
      interimSent.current = "";
      turnSide.current = side;
      activeRef.current = side;
      setActive(side);
      setTurn(null);
      setPhase("listening");

      ExpoSpeechRecognitionModule.start({
        lang: from.stt,
        // Le pack est installé : Android dicte sans réseau. Sinon il
        // faudrait le forcer et la reconnaissance échouerait franchement.
        requiresOnDeviceRecognition: paroleInstallee(from),
        interimResults: true,
        continuous: false,
        addsPunctuation: true,
        volumeChangeEventOptions: { enabled: true, intervalMillis: 100 },
        androidIntentOptions: {
          // Laisser le temps d'hésiter sans couper la phrase.
          EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS: 1000,
          EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 1800,
          EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: 1800,
        },
      });
    },
    [languageOf, paroleInstallee],
  );

  const stop = useCallback(() => {
    if (activeRef.current) {
      // stop() (et non abort()) pour obtenir un dernier résultat final.
      ExpoSpeechRecognitionModule.stop();
    }
    Speech.stop();
  }, []);

  const replay = useCallback(() => {
    if (!turn?.target) return;
    const to = languageOf[turn.side === "top" ? "bottom" : "top"];
    setPhase("speaking");
    speak(turn.target, to);
  }, [turn, languageOf, speak]);

  const clearError = useCallback(() => setError(null), []);

  // Changer de paire vide le contexte : les échanges précédents portaient
  // sur d'autres langues et égareraient le moteur.
  const top = languageOf.top;
  const bottom = languageOf.bottom;
  useEffect(() => {
    history.current = [];
  }, [top, bottom]);

  useEffect(
    () => () => {
      ExpoSpeechRecognitionModule.abort();
      Speech.stop();
    },
    [],
  );

  return { phase, active, turn, error, volume, listen, stop, replay, clearError };
}

