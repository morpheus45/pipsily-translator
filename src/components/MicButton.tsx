import { memo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  css,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";

import { curves, durations, theme, type SideTheme } from "../theme.ts";

/**
 * Bouton micro.
 *
 * Trois choses bougent, et chacune répond à une question que l'utilisateur
 * se pose pendant qu'il parle :
 *  - l'enfoncement       → « mon appui a-t-il été pris en compte ? »
 *  - le halo qui pulse   → « est-ce que ça écoute, là, maintenant ? »
 *  - l'anneau de volume  → « est-ce que ça m'entend, moi ? »
 *
 * Le volume vient d'une valeur partagée et reste sur le thread UI : il
 * change dix fois par seconde et ne doit jamais provoquer de rendu React.
 */

/** Halo d'écoute : une onde qui s'échappe et se dissipe, en boucle. */
const HALO = css.keyframes({
  "0%": { transform: [{ scale: 1 }], opacity: 0.5 },
  "70%": { transform: [{ scale: 1.45 }], opacity: 0 },
  "100%": { transform: [{ scale: 1.45 }], opacity: 0 },
});

const SIZE = 76;

type Props = {
  listening: boolean;
  /** Désactivé pendant que l'autre côté parle ou que la voix lit. */
  disabled?: boolean;
  volume: SharedValue<number>;
  accent: SideTheme;
  label: string;
  onPress: () => void;
};

export const MicButton = memo(function MicButton({
  listening,
  disabled = false,
  volume,
  accent,
  label,
  onPress,
}: Props) {
  const [pressed, setPressed] = useState(false);
  const reduced = useReducedMotion();

  // Le niveau brut arrive par paliers de 100 ms : tel quel, l'anneau
  // saccaderait. Lissé sur le thread UI, sans dépassement.
  const smooth = useDerivedValue(() =>
    withSpring(volume.get(), { duration: 160, dampingRatio: 1 }),
  );

  const ring = useAnimatedStyle(() => {
    const level = listening ? smooth.get() : 0;
    // En mouvement réduit, l'anneau ne grossit plus : seule l'opacité dit
    // que la voix est captée.
    if (reduced) return { opacity: level > 0.05 ? 0.4 : 0, transform: [{ scale: 1.2 }] };
    return {
      transform: [{ scale: 1.08 + level * 0.4 }],
      opacity: level * 0.75,
    };
  });

  return (
    <View style={styles.wrap}>
      {/* Anneau de volume : la preuve que la voix est captée. */}
      <Animated.View
        pointerEvents="none"
        style={[styles.ring, { borderColor: accent.accent }, ring]}
      />

      {/* Halo d'écoute : l'état « le micro est ouvert ». */}
      {listening && !reduced && (
        <Animated.View
          pointerEvents="none"
          style={[styles.halo, animated.halo, { backgroundColor: accent.glow }]}
        />
      )}

      <Pressable
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        onPress={onPress}
        disabled={disabled}
        hitSlop={12}
        pressRetentionOffset={24}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled, busy: listening }}
      >
        <Animated.View
          style={[
            styles.button,
            animated.button,
            listening
              ? { backgroundColor: accent.accent, borderColor: accent.accent }
              : { backgroundColor: theme.panelActive, borderColor: theme.border },
            disabled && styles.buttonDisabled,
            { transform: [{ scale: pressed && !disabled ? 0.97 : 1 }] },
          ]}
        >
          <Text style={[styles.glyph, listening && { color: theme.bg }]}>
            {listening ? "■" : "🎙"}
          </Text>
        </Animated.View>
      </Pressable>
    </View>
  );
});

/** Styles porteurs d'animation : ils doivent passer par `css.create`. */
const animated = css.create({
  halo: {
    animationName: HALO,
    animationDuration: durations.pulse,
    animationIterationCount: "infinite",
    animationTimingFunction: curves.easeOut,
  },
  button: {
    transitionProperty: ["transform", "backgroundColor", "borderColor"],
    transitionDuration: durations.press,
    transitionTimingFunction: curves.easeOut,
  },
});

const styles = StyleSheet.create({
  wrap: {
    width: SIZE,
    height: SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
  button: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonDisabled: {
    opacity: 0.35,
  },
  glyph: {
    fontSize: 26,
    color: theme.text,
    lineHeight: 32,
  },
  halo: {
    position: "absolute",
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
  },
  ring: {
    position: "absolute",
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    borderWidth: 2,
  },
});
