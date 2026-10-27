import { memo } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";

import type { Language } from "../languages.ts";
import { theme, type SideTheme } from "../theme.ts";
import type { Phase, Side, Turn } from "../useConversation.ts";
import { MicButton } from "./MicButton.tsx";
import type { SharedValue } from "react-native-reanimated";

/**
 * La moitié d'écran d'un interlocuteur.
 *
 * Le panneau du haut est retourné de 180°, pour que la personne assise en
 * face lise à l'endroit sans qu'on se passe le téléphone. C'est ce qui
 * transforme l'application en objet posé sur la table.
 *
 * Chaque panneau n'affiche qu'une chose : le texte dans SA langue. Si
 * j'ai parlé, c'est ma transcription ; si l'autre a parlé, c'est sa
 * traduction. Personne ne lit la langue qu'il ne comprend pas.
 */

type Props = {
  side: Side;
  language: Language;
  accent: SideTheme;
  turn: Turn | null;
  phase: Phase;
  active: Side | null;
  volume: SharedValue<number>;
  /** Retourne l'affichage pour l'interlocuteur d'en face. */
  flipped?: boolean;
  onListen: () => void;
  onStop: () => void;
  onReplay: () => void;
  onPickLanguage: () => void;
};

/** Le texte raccourcit l'affichage : une phrase longue doit rester lisible. */
function sizeFor(text: string): number {
  if (text.length > 220) return 17;
  if (text.length > 120) return 21;
  if (text.length > 60) return 25;
  return 30;
}

export const SpeakerPanel = memo(function SpeakerPanel({
  side,
  language,
  accent,
  turn,
  phase,
  active,
  volume,
  flipped = false,
  onListen,
  onStop,
  onReplay,
  onPickLanguage,
}: Props) {
  const reduced = useReducedMotion();

  const listening = active === side;
  const otherBusy = active !== null && active !== side;
  const isMine = turn?.side === side;

  // Ce que CE panneau doit lire, dans sa propre langue.
  const body = turn ? (isMine ? turn.source : turn.target) : "";
  const waiting = turn && !isMine && !turn.target;

  const statusLabel = listening
    ? "À l'écoute…"
    : waiting && phase === "translating"
      ? "Traduction…"
      : phase === "speaking" && !isMine
        ? "Lecture…"
        : otherBusy
          ? "L'autre parle"
          : "";

  return (
    <View
      style={[
        styles.panel,
        listening && { backgroundColor: theme.panelActive, borderColor: accent.accent },
        flipped && styles.flipped,
      ]}
    >
      {/* En-tête : langue de ce côté, choisie par la personne de ce côté. */}
      <View style={styles.header}>
        <Pressable
          onPress={onPickLanguage}
          disabled={active !== null}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={`Changer de langue, actuellement ${language.label}`}
          style={({ pressed }) => [styles.langChip, pressed && styles.langChipPressed]}
        >
          <Text style={styles.flag}>{language.flag}</Text>
          <Text style={[styles.langName, { color: accent.accent }]} numberOfLines={1}>
            {language.native}
          </Text>
          <Text style={styles.chevron}>▾</Text>
        </Pressable>

        {statusLabel !== "" && (
          <Text style={[styles.status, listening && { color: accent.accent }]}>{statusLabel}</Text>
        )}
      </View>

      {/* Corps : le texte à lire. */}
      <ScrollView
        style={styles.bodyScroll}
        contentContainerStyle={styles.bodyContent}
        showsVerticalScrollIndicator={false}
      >
        {body ? (
          <Animated.View
            // La clé ne change qu'au passage en phrase arrêtée : sans cela,
            // le bloc se remonterait à chaque mot pendant la dictée.
            key={`${turn?.side}-${turn?.settled}`}
            entering={reduced ? undefined : FadeIn.duration(150)}
          >
            <Text
              style={[
                styles.body,
                { fontSize: sizeFor(body) },
                !isMine && { color: theme.text, fontWeight: "500" },
                isMine && styles.bodyOwn,
                language.rtl && styles.rtl,
              ]}
              selectable
            >
              {body}
            </Text>
          </Animated.View>
        ) : (
          <Text style={styles.placeholder}>
            {waiting ? "…" : listening ? "Parle, c'est enregistré." : `Appuie sur le micro pour parler ${language.label.toLowerCase()}.`}
          </Text>
        )}
      </ScrollView>

      {/* Pied : micro + réécoute. */}
      <View style={styles.footer}>
        <View style={styles.footerSpacer}>
          {!isMine && turn?.target ? (
            <Pressable
              onPress={onReplay}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Réécouter la traduction"
              style={({ pressed }) => [styles.replay, pressed && styles.replayPressed]}
            >
              <Text style={styles.replayGlyph}>↻</Text>
            </Pressable>
          ) : null}
        </View>

        <MicButton
          listening={listening}
          disabled={otherBusy}
          volume={volume}
          accent={accent}
          label={listening ? "Arrêter d'écouter" : `Parler en ${language.label}`}
          onPress={listening ? onStop : onListen}
        />

        <View style={styles.footerSpacer} />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  panel: {
    flex: 1,
    backgroundColor: theme.panel,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: theme.border,
    padding: 18,
    justifyContent: "space-between",
  },
  flipped: {
    transform: [{ rotate: "180deg" }],
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  langChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingVertical: 7,
    paddingHorizontal: 11,
    borderRadius: 999,
    backgroundColor: theme.bg,
    borderWidth: 1,
    borderColor: theme.border,
    flexShrink: 1,
  },
  langChipPressed: {
    opacity: 0.6,
  },
  flag: { fontSize: 17 },
  langName: { fontSize: 15, fontWeight: "600", flexShrink: 1 },
  chevron: { color: theme.textFaint, fontSize: 11 },
  status: {
    color: theme.textDim,
    fontSize: 12,
    fontVariant: ["tabular-nums"],
  },
  bodyScroll: {
    flexGrow: 0,
    flexShrink: 1,
    marginVertical: 12,
  },
  bodyContent: {
    justifyContent: "center",
    flexGrow: 1,
  },
  body: {
    color: theme.text,
    lineHeight: 34,
  },
  bodyOwn: {
    color: theme.textDim,
    fontWeight: "400",
  },
  rtl: {
    textAlign: "right",
    writingDirection: "rtl",
  },
  placeholder: {
    color: theme.textFaint,
    fontSize: 15,
    lineHeight: 22,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  footerSpacer: {
    width: 52,
    alignItems: "center",
  },
  replay: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.panelActive,
    borderWidth: 1,
    borderColor: theme.border,
  },
  replayPressed: { opacity: 0.6 },
  replayGlyph: { color: theme.textDim, fontSize: 20 },
});
