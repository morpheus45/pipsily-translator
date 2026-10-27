import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StatusBar, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { ExpoSpeechRecognitionModule } from "expo-speech-recognition";

import { LanguageSheet } from "./src/components/LanguageSheet.tsx";
import { SettingsSheet } from "./src/components/SettingsSheet.tsx";
import { SpeakerPanel } from "./src/components/SpeakerPanel.tsx";
import { ENGINE_LABELS } from "./src/engines/index.ts";
import { DEFAULT_BOTTOM, DEFAULT_TOP, type Language } from "./src/languages.ts";
import { useOffline } from "./src/offline.ts";
import { useSettings } from "./src/settings.ts";
import { theme } from "./src/theme.ts";
import { useConversation, type Side } from "./src/useConversation.ts";

/**
 * Pipsily Translator — traduction de conversation en face à face.
 *
 * Le téléphone se pose entre deux personnes. Chacune a sa moitié d'écran,
 * sa langue et son micro ; le haut est retourné pour être lu d'en face.
 * On parle, c'est transcrit, traduit, et lu à voix haute de l'autre côté.
 */
export default function App() {
  const [top, setTop] = useState<Language>(DEFAULT_TOP);
  const [bottom, setBottom] = useState<Language>(DEFAULT_BOTTOM);
  const [sheetFor, setSheetFor] = useState<Side | null>(null);
  const [reglagesOuverts, setReglagesOuverts] = useState(false);
  const [recognizable, setRecognizable] = useState<string[] | null>(null);

  const { settings, update, engineConfig, qualiteActive } = useSettings();

  const languageOf = useMemo(() => ({ top, bottom }), [top, bottom]);
  const offline = useOffline(top, bottom);
  const { phase, active, turn, error, volume, listen, stop, replay, clearError } =
    useConversation(languageOf, engineConfig, settings.formality, offline.paroleInstallee);

  // Quelles langues cet appareil sait réellement écouter. Android 12 et
  // antérieurs renvoient une liste vide : on reste alors silencieux plutôt
  // que de prétendre qu'aucune langue ne marche.
  useEffect(() => {
    let cancelled = false;
    ExpoSpeechRecognitionModule.getSupportedLocales({})
      .then(({ locales }) => {
        if (!cancelled && locales.length > 0) setRecognizable(locales);
      })
      .catch(() => {
        /* Service indisponible : on n'affiche aucun avertissement. */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const swap = useCallback(() => {
    if (active !== null) return;
    setTop(bottom);
    setBottom(top);
  }, [active, top, bottom]);

  const pick = useCallback(
    (language: Language) => {
      if (sheetFor === "top") setTop(language);
      else if (sheetFor === "bottom") setBottom(language);
      setSheetFor(null);
    },
    [sheetFor],
  );

  // Une seule ligne d'état, en bas : d'où vient la traduction. Les moteurs
  // n'ont ni la même qualité ni la même vitesse, et la différence doit se
  // voir sans avoir à la chercher.
  const etat = offline.occupe
    ? "Téléchargement des langues…"
    : turn?.engine
      ? ENGINE_LABELS[turn.engine]
      : qualiteActive
        ? "Traduction soignée"
        : offline.pret
          ? "Prêt hors ligne"
          // Ne rien afficher laissait croire que tout allait bien alors
          // qu'aucun moteur n'était en mesure de répondre.
          : "Aucun moteur prêt — appuie sur ✦";

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" />
      <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
        <SpeakerPanel
          side="top"
          flipped
          language={top}
          accent={theme.top}
          turn={turn}
          phase={phase}
          active={active}
          volume={volume}
          onListen={() => listen("top")}
          onStop={stop}
          onReplay={replay}
          onPickLanguage={() => setSheetFor("top")}
        />

        {/* Barre centrale : la ligne de partage entre les deux personnes. */}
        <View style={styles.middle}>
          <View style={styles.rule} />

          <Pressable
            onPress={() => setReglagesOuverts(true)}
            disabled={active !== null}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Réglages de qualité"
            style={({ pressed }) => [
              styles.bouton,
              qualiteActive && styles.boutonActif,
              pressed && { opacity: 0.6 },
              active !== null && { opacity: 0.3 },
            ]}
          >
            <Text style={[styles.glyphe, qualiteActive && { color: theme.ok }]}>✦</Text>
          </Pressable>

          <Pressable
            onPress={swap}
            disabled={active !== null}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Échanger les deux langues"
            style={({ pressed }) => [
              styles.bouton,
              pressed && { opacity: 0.6 },
              active !== null && { opacity: 0.3 },
            ]}
          >
            <Text style={styles.glyphe}>⇅</Text>
          </Pressable>

          <View style={styles.rule} />
        </View>

        <SpeakerPanel
          side="bottom"
          language={bottom}
          accent={theme.bottom}
          turn={turn}
          phase={phase}
          active={active}
          volume={volume}
          onListen={() => listen("bottom")}
          onStop={stop}
          onReplay={replay}
          onPickLanguage={() => setSheetFor("bottom")}
        />

        {etat !== "" && <Text style={styles.etat}>{etat}</Text>}

        {error !== null && (
          <Animated.View
            entering={FadeIn.duration(150)}
            exiting={FadeOut.duration(150)}
            style={styles.errorWrap}
          >
            <Pressable onPress={clearError} style={styles.error} accessibilityRole="button">
              <Text style={styles.errorText}>{error}</Text>
              <Text style={styles.errorClose}>✕</Text>
            </Pressable>
          </Animated.View>
        )}

        <LanguageSheet
          visible={sheetFor !== null}
          current={sheetFor === "top" ? top : bottom}
          taken={sheetFor === "top" ? bottom : top}
          recognizable={recognizable}
          onPick={pick}
          onClose={() => setSheetFor(null)}
        />

        <SettingsSheet
          visible={reglagesOuverts}
          settings={settings}
          qualiteActive={qualiteActive}
          offline={offline}
          onChange={update}
          onClose={() => setReglagesOuverts(false)}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.bg,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  middle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 4,
  },
  rule: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: theme.border,
  },
  bouton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.panel,
    borderWidth: 1,
    borderColor: theme.border,
  },
  boutonActif: { borderColor: theme.ok },
  glyphe: { color: theme.textDim, fontSize: 19 },
  etat: {
    position: "absolute",
    bottom: 2,
    alignSelf: "center",
    color: theme.textFaint,
    fontSize: 11,
  },
  errorWrap: {
    position: "absolute",
    left: 16,
    right: 16,
    top: "47%",
  },
  error: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: theme.danger,
    borderRadius: 14,
    paddingVertical: 13,
    paddingHorizontal: 16,
  },
  errorText: { color: "#FFFFFF", fontSize: 14, flex: 1, lineHeight: 19 },
  errorClose: { color: "#FFFFFF", fontSize: 15, opacity: 0.85 },
});
