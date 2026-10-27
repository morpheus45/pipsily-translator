import { cubicBezier } from "react-native-reanimated";

/**
 * Thème sombre. Deux accents, un par côté de l'écran : en conversation,
 * chacun doit reconnaître « son » côté d'un coup d'œil, sans lire.
 */
export const theme = {
  bg: "#0B0D12",
  panel: "#13161F",
  panelActive: "#191D28",
  border: "#232834",
  text: "#F2F4F8",
  textDim: "#8E97AA",
  textFaint: "#5A6274",
  danger: "#F2555A",
  ok: "#38C97F",

  top: {
    accent: "#4DA6FF",
    glow: "rgba(77, 166, 255, 0.22)",
  },
  bottom: {
    accent: "#FFB23D",
    glow: "rgba(255, 178, 61, 0.22)",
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
