import { useCallback, useEffect, useRef, useState } from "react";
import * as Haptics from "expo-haptics";
import * as Speech from "expo-speech";
import { useSharedValue, type SharedValue } from "react-native-reanimated";
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from "expo-speech-recognition";

import type { Language } from "./languages.ts";
import { choisirVoix, ecarterVoix } from "./voix.ts";
import {
  dernierEchecClaude,
  dernierEchecDeepl,
  dernierEchecGemini,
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
  if (config.geminiKey || config.deeplKey || config.claudeKey) {
    // Le motif exact plutôt qu'« il n'a pas répondu » : une clé refusée,
    // un modèle inconnu et un quota épuisé appellent trois gestes
    // différents, et seul le premier mot de la cause les distingue.
    const gemini = config.geminiKey ? dernierEchecGemini() : null;
    const claude = config.claudeKey ? dernierEchecClaude() : null;
    if (gemini) return `Gemini n'a pas traduit — ${gemini}`;
    if (claude) return `Claude n'a pas traduit — ${claude}`;
    const deepl = config.deeplKey ? dernierEchecDeepl() : null;
    if (deepl) return `DeepL n'a pas traduit — ${deepl}`;
    return "Le service de traduction n'a pas répondu. Vérifie le réseau.";
  }
  if (echec === "modele") {
    return "Modèles hors ligne absents et aucune clé configurée. Appuie sur ✦ pour les télécharger.";
  }
  return "Aucun moteur n'a pu traduire. Appuie sur ✦ pour télécharger les langues ou ajouter une clé.";
}

/**
 * Combien de temps attendre un résultat final après la fermeture du micro,
 * avant de conclure soi-même avec le dernier texte entendu.
 */
const GRACE_FIN = 700;

/**
 * Silence laissé entre la fermeture du micro et la lecture.
 *
 * Android joue un bip et garde la main sur le son tant que la
 * reconnaissance n'est pas refermée : une lecture lancée dans cet
 * intervalle part dans le vide. Elle marchait donc avec un moteur lent,
 * et restait muette dès que la traduction arrivait tout de suite.
 */
const APRES_MICRO = 300;
/** Plafond d'attente de cette fermeture, si l'événement ne vient jamais. */
const ATTENTE_MICRO = 1500;
/** Sans départ de la voix après ce délai, on relance avec celle d'Android. */
const SANS_VOIX = 2500;

const attendre = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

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
  "speech-timeout": "Rien entendu. Reprends plus près du micro.",
};

export type Conversation = {
  phase: Phase;
  /** Le côté dont le micro est ouvert, ou null. */
  active: Side | null;
  turn: Turn | null;
  error: string | null;
  /** Ce que la dernière lecture à voix haute a fait, pour le diagnostic. */
  voixInfo: string;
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
  /** Ce que la dernière lecture a réellement fait : sert au diagnostic. */
  const [voixInfo, setVoixInfo] = useState("");
  const finMicro = useRef(0);
  /**
   * Numéro de la lecture à voix haute en cours. Il change dès qu'on arrête,
   * qu'on reprend le micro ou qu'on relance une lecture : une relance
   * tardive de l'ancienne phrase parlerait sinon par-dessus le micro.
   */
  const lecture = useRef(0);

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
   * Le dernier texte entendu, final ou non.
   *
   * Android referme parfois la reconnaissance sans jamais livrer de
   * résultat final — c'est audible : le bip de fin tombe au milieu de la
   * phrase. Sans ce garde, la phrase était simplement perdue, sans
   * traduction et sans message.
   */
  const dernierTexte = useRef("");
  /** La phrase de ce tour a déjà été conclue : ne pas la traduire deux fois. */
  const conclu = useRef(false);
  /** Délai de grâce après la fermeture du micro, le temps qu'un vrai
   *  résultat final arrive encore. */
  const minuteurFin = useRef<ReturnType<typeof setTimeout> | null>(null);
  /**
   * Les derniers échanges, dans leur langue d'origine.
   *
   * C'est ce qui permet au moteur de savoir à quoi renvoie « il », de ne pas
   * changer de registre en cours de conversation, et de lever les
   * homonymies. Gardé en mémoire seulement : rien n'est écrit sur le disque.
   */
  const history = useRef<ContextLine[]>([]);
  /** Résolue quand le micro du tour en cours s'est refermé. */
  const microFerme = useRef<Promise<void>>(Promise.resolve());
  const fermerMicro = useRef<() => void>(() => {});

  const speak = useCallback(async (text: string, language: Language, origine: string) => {
    if (!text) return;
    const mienne = ++lecture.current;
    const perimee = () => lecture.current !== mienne;

    // Android laisse tomber l'énoncé quand stop() et speak() se suivent
    // immédiatement. D'où une lecture qui partait une fois sur deux.
    try {
      if (await Speech.isSpeakingAsync()) {
        Speech.stop();
        await new Promise((r) => setTimeout(r, 120));
      }
    } catch {
      /* Moteur de synthèse muet sur la question : on tente quand même. */
    }

    // Voix choisie explicitement : sans cela Android en prend une au
    // hasard parmi celles de la langue, et change d'une phrase à l'autre.
    const dire = (voix: string | null, essai = 1) => {
      const lancee = Date.now();
      let debut = 0;
      const noter = (suite: string) =>
        setVoixInfo(`${origine} · ${voix ?? "voix Android"} · ${suite}`);
      // La voix choisie ne parle pas : on l'écarte et on laisse Android
      // prendre la sienne, plutôt que de rester muet.
      const repli = () => {
        clearTimeout(garde);
        if (perimee()) return;
        if (!voix || essai > 1) return setPhase("idle");
        ecarterVoix(voix);
        dire(null, 2);
      };
      // Android accepte parfois la phrase sans jamais la dire, et sans
      // signaler d'erreur. Sans départ au bout du délai, on recommence.
      const garde = setTimeout(() => {
        if (perimee()) return;
        noter("pas démarrée");
        Speech.stop();
        setTimeout(repli, 150);
      }, SANS_VOIX);
      noter("lancée");
      Speech.speak(text, {
        // Le code de langue seul : avec la région (« en-US »), le module
        // Android rejette la valeur et parle dans la langue du téléphone.
        language: language.tts.split("-")[0],
        ...(voix ? { voice: voix } : {}),
        rate: 0.95,
        pitch: 1.0,
        onStart: () => {
          clearTimeout(garde);
          debut = Date.now();
          noter(`départ ${debut - lancee} ms`);
        },
        onDone: () => {
          clearTimeout(garde);
          if (perimee()) return;
          noter(`départ ${debut - lancee} ms, durée ${Date.now() - debut} ms`);
          setPhase("idle");
        },
        // Arrêt volontaire : si c'est le garde qui a coupé, il relance.
        onStopped: () => {
          if (debut && !perimee()) setPhase("idle");
        },
        onError: () => {
          if (perimee()) return;
          noter("erreur");
          repli();
        },
      });
    };

    const voix = await choisirVoix(language);
    if (!perimee()) dire(voix);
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
    dernierTexte.current = heard;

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

    // Certains appareils livrent deux résultats finaux pour un même tour.
    // Sans ce garde, la phrase serait traduite deux fois et surtout lue
    // deux fois à voix haute, par-dessus la première lecture.
    if (conclu.current) return;
    conclure(side, heard, ticket);
  });

  /**
   * Conclure un tour : traduction définitive, puis lecture à voix haute.
   *
   * Appelée par le résultat final quand Android en livre un, et sinon par
   * le délai de grâce qui suit la fermeture du micro.
   */
  function conclure(side: Side, heard: string, ticket: number) {
    if (minuteurFin.current) {
      clearTimeout(minuteurFin.current);
      minuteurFin.current = null;
    }
    conclu.current = true;

    const from = languageOf[side];
    const to = languageOf[side === "top" ? "bottom" : "top"];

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
    ).then(async (result) => {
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

      await Promise.race([microFerme.current, attendre(ATTENTE_MICRO)]);
      await attendre(APRES_MICRO);
      // Quelqu'un a repris la parole pendant l'attente.
      if (turnSeq.current !== ticket) return;
      void speak(result.text, to, `auto, ${Date.now() - finMicro.current} ms après le micro`);
    }).catch(() => {
      // Sans ce filet, une exception laissait le panneau sur « … » pour
      // toujours : pas de traduction, pas de voix, et aucun message.
      if (turnSeq.current !== ticket) return;
      setPhase("idle");
      setError("La traduction s'est interrompue. Réessaie.");
    });
  }

  useSpeechRecognitionEvent("error", (event) => {
    // "aborted" est le résultat normal d'un arrêt volontaire.
    if (event.error === "aborted") return;
    fermerMicro.current();
    setError(ERRORS[event.error] ?? `Erreur de reconnaissance (${event.error}).`);
    setPhase("idle");
    setActive(null);
    activeRef.current = null;
    // Ici le tour est abandonné : plus aucun résultat n'est attendu.
    turnSide.current = null;
    turnSeq.current++;
    volume.set(0);
    if (minuteurFin.current) {
      clearTimeout(minuteurFin.current);
      minuteurFin.current = null;
    }
  });

  useSpeechRecognitionEvent("end", () => {
    // Le micro se ferme, mais `turnSide` reste : le dernier résultat peut
    // encore arriver, et il faut savoir à qui il appartient.
    setActive(null);
    activeRef.current = null;
    volume.set(0);
    finMicro.current = Date.now();
    fermerMicro.current();
    // Ne pas repasser en "idle" ici : la traduction ou la lecture peut être
    // encore en cours alors que le micro est déjà fermé.
    setPhase((current) => (current === "listening" ? "idle" : current));

    // Filet de rattrapage. Sur plusieurs appareils — et c'est audible, le
    // bip de fin tombe au milieu de la phrase — la reconnaissance se
    // referme sans jamais émettre de résultat final. L'application
    // attendait alors un événement qui ne viendrait pas : texte transcrit
    // à l'écran, panneau d'en face vide, aucun message. On laisse d'abord
    // sa chance à un vrai final, puis on conclut avec ce qu'on a entendu.
    if (conclu.current) return;
    const side = turnSide.current;
    const heard = dernierTexte.current.trim();
    if (!side || !heard) return;

    const ticket = turnSeq.current;
    if (minuteurFin.current) clearTimeout(minuteurFin.current);
    minuteurFin.current = setTimeout(() => {
      minuteurFin.current = null;
      if (conclu.current) return;
      if (turnSeq.current !== ticket) return;
      conclure(side, heard, ticket);
    }, GRACE_FIN);
  });

  // --- Actions ----------------------------------------------------------

  const listen = useCallback(
    async (side: Side) => {
      // Couper la voix de synthèse AVANT d'ouvrir le micro, sinon il
      // s'entend parler et transcrit sa propre traduction.
      lecture.current++;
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

      if (minuteurFin.current) {
        clearTimeout(minuteurFin.current);
        minuteurFin.current = null;
      }
      turnSeq.current++;
      interimSent.current = "";
      dernierTexte.current = "";
      conclu.current = false;
      turnSide.current = side;
      activeRef.current = side;
      microFerme.current = new Promise((r) => (fermerMicro.current = r));
      setActive(side);
      setTurn(null);
      setPhase("listening");

      ExpoSpeechRecognitionModule.start({
        lang: from.stt,
        // Uniquement sur demande explicite de hors-ligne d'abord. Forcer
        // la dictée sur l'appareil dès que le pack existe la dégrade sur
        // certaines ROM : la reconnaissance se referme en pleine phrase.
        requiresOnDeviceRecognition: config.offlineFirst && paroleInstallee(from),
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
    [languageOf, paroleInstallee, config.offlineFirst],
  );

  const stop = useCallback(() => {
    if (activeRef.current) {
      // stop() (et non abort()) pour obtenir un dernier résultat final.
      ExpoSpeechRecognitionModule.stop();
    }
    lecture.current++;
    Speech.stop();
    setPhase((current) => (current === "speaking" ? "idle" : current));
  }, []);

  const replay = useCallback(() => {
    if (!turn?.target) return;
    const to = languageOf[turn.side === "top" ? "bottom" : "top"];
    setPhase("speaking");
    void speak(turn.target, to, "relecture");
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
      if (minuteurFin.current) clearTimeout(minuteurFin.current);
      ExpoSpeechRecognitionModule.abort();
      Speech.stop();
    },
    [],
  );

  return { phase, active, turn, error, voixInfo, volume, listen, stop, replay, clearError };
}

