import { cubicBezier } from "react-native-reanimated";

/**
 * Thème sombre bleu nuit, accents néon cyan et violet (style Pipsily).
 * Deux accents, un par côté de l'écran : en conversation,
 * chacun doit reconnaître « son » côté d'un coup d'œil, sans lire.
 */
export const theme = {
  bg: "#0A0E1F",
  panel: "#121836",
  panelActive: "#1A2150",
  border: "#2A3266",
  text: "#F2F4F8",
  textDim: "#8F99C2",
  textFaint: "#5A628C",
  danger: "#F2555A",
  ok: "#38C97F",

  top: {
    accent: "#3FD6FF",
    glow: "rgba(63, 214, 255, 0.22)",
  },
  bottom: {
    accent: "#9B6BFF",
    glow: "rgba(155, 107, 255, 0.26)",
  },
} as const;

/**
 * Courbes du référentiel d'animation — jamais approximées à la main.
 * Les ease-out et ease-in-out fournis par défaut sont trop mous ; ce sont
 * les béziers exactes qui donnent le mouvement net attendu.
 */
export const curves = {
  /** Ease-out franc, pour tout ce qui entre ou sort. */
  easeOut: cubicBezier(0.23, 1, 0.32, 1),
  /** Pour ce qui se déplace à l'écran. */
  easeInOut: cubicBezier(0.77, 0, 0.175, 1),
} as const;

export const durations = {
  press: 120,
  reveal: 150,
  pulse: 1400,
} as const;

/** Volontairement large : les deux accents doivent être interchangeables. */
export type SideTheme = { accent: string; glow: string };
