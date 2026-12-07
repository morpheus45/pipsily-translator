import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StatusBar, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { ExpoSpeechRecognitionModule } from "expo-speech-recognition";

import appJson from "./app.json";
import { LanguageSheet } from "./src/components/LanguageSheet.tsx";
import { SettingsSheet } from "./src/components/SettingsSheet.tsx";
import { SpeakerPanel } from "./src/components/SpeakerPanel.tsx";
import {
  chargerMemoire,
  ENGINE_LABELS,
  ENGINE_QUALITY,
  moteurPrevu,
} from "./src/engines/index.ts";
import { DEFAULT_BOTTOM, DEFAULT_TOP, type Language } from "./src/languages.ts";
import { installerMiseAJour, miseAJourDisponible } from "./src/miseAJour.ts";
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
  /** Mise à jour publiée : proposée, en cours d'installation, ou rien. */
  const [maj, setMaj] = useState<"non" | "dispo" | "encours">("non");

  useEffect(() => {
    void miseAJourDisponible().then((oui) => oui && setMaj("dispo"));
  }, []);

  const mettreAJour = useCallback(() => {
    setMaj("encours");
    void installerMiseAJour().finally(() => setMaj("dispo"));
  }, []);

  const { settings, update, engineConfig, qualiteActive } = useSettings();

  const languageOf = useMemo(() => ({ top, bottom }), [top, bottom]);
  const offline = useOffline(top, bottom);
  const { phase, active, turn, error, voixInfo, volume, listen, stop, replay, clearError } =
    useConversation(languageOf, engineConfig, settings.formality, offline.paroleInstallee);

  // La mémoire des traductions soignées, relue du disque une fois. Sans
  // ce chargement elle resterait vide à chaque lancement, et le mode hors
  // ligne repartirait du mot à mot à chaque fois.
  useEffect(() => {
    void chargerMemoire();
  }, []);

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

  // Quel moteur prendra la phrase suivante, sans la lancer. Dépend de la
  // paire : DeepL ne couvre pas tout, et l'annoncer « soignée » sur une
  // langue qu'il ignore était faux.
  const prevu = useMemo(
    () =>
      moteurPrevu(
        {
          text: "",
          from: bottom,
          to: top,
          context: [],
          formality: settings.formality,
          interim: false,
        },
        engineConfig,
      ),
    [bottom, top, settings.formality, engineConfig],
  );

  /**
   * Une seule ligne d'état, en bas.
   *
   * Elle dit la qualité, pas seulement la provenance : « Hors ligne »
   * indiquait d'où venait la phrase, jamais si on pouvait la dire à un
   * inconnu sans rougir. Le cas qui compte est la clé configurée mais le
   * réseau coupé — la traduction retombe en mot à mot en silence.
   */
  const etat = useMemo((): { texte: string; couleur: string } => {
    if (offline.occupe) {
      return { texte: "Téléchargement des langues…", couleur: theme.top.accent };
    }

    // Ce qui vient d'être traduit prime : c'est la phrase qu'on va dire.
    if (turn?.engine) {
      const soignee = ENGINE_QUALITY[turn.engine] === "soignee";
      return {
        texte: `${ENGINE_LABELS[turn.engine]} · ${soignee ? "soignée" : "approximative"}`,
        couleur: soignee ? theme.ok : theme.bottom.accent,
      };
    }

    if (prevu === null) {
      return { texte: "Aucun moteur prêt — appuie sur ✦", couleur: theme.danger };
    }

    // L'embarqué se déclare disponible dès que le module natif est là.
    // Sans modèle téléchargé il ne rendra pourtant rien, et seul le
    // secours réseau répondrait : l'annoncer « prêt » serait mentir.
    if (prevu === "mlkit" && !offline.pret) {
      return { texte: "Hors ligne incomplet — appuie sur ✦", couleur: theme.bottom.accent };
    }

    const soignee = ENGINE_QUALITY[prevu] === "soignee";
    return {
      texte: `Prochaine phrase : ${ENGINE_LABELS[prevu]}${soignee ? "" : ", approximative"}`,
      couleur: theme.textFaint,
    };
  }, [offline.occupe, offline.pret, turn?.engine, prevu]);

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

        <Text style={[styles.etat, { color: etat.couleur }]}>
          {etat.texte}
          {`\nv${appJson.expo.android.versionCode}${voixInfo && ` · ${voixInfo}`}`}
        </Text>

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

        {/* Jamais pendant qu'on parle, ni par-dessus une erreur. */}
        {maj !== "non" && error === null && active === null && (
          <View style={styles.errorWrap}>
            <Pressable
              onPress={mettreAJour}
              disabled={maj === "encours"}
              style={[styles.error, { backgroundColor: theme.ok }]}
              accessibilityRole="button"
            >
              <Text style={[styles.errorText, { color: theme.bg }]}>
                {maj === "encours"
                  ? "Téléchargement de la mise à jour…"
                  : "Nouvelle version disponible — appuie pour l'installer"}
              </Text>
              {maj === "dispo" && (
                <Text
                  onPress={() => setMaj("non")}
                  style={[styles.errorClose, { color: theme.bg }]}
                  accessibilityRole="button"
                  accessibilityLabel="Plus tard"
                >
                  ✕
                </Text>
              )}
            </Pressable>
          </View>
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
    textAlign: "center",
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
