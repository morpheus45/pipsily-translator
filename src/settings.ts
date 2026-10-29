import { useCallback, useEffect, useMemo, useState } from "react";
import * as SecureStore from "expo-secure-store";

import {
  MODELE_CLAUDE_PAR_DEFAUT,
  MODELE_PAR_DEFAUT,
  type EngineConfig,
  type Formality,
} from "./engines/index.ts";

/**
 * Réglages de l'utilisateur.
 *
 * Les clés d'API sont rangées dans le coffre du système (chiffré par
 * Android), jamais dans un simple fichier de préférences : ce sont des
 * identifiants facturables.
 */

export type Settings = {
  geminiKey: string;
  deeplKey: string;
  geminiModel: string;
  claudeKey: string;
  claudeModel: string;
  /** Privilégier le hors-ligne à la qualité. */
  offlineFirst: boolean;
  formality: Formality;
};

export const REGLAGES_PAR_DEFAUT: Settings = {
  geminiKey: "",
  deeplKey: "",
  geminiModel: MODELE_PAR_DEFAUT,
  claudeKey: "",
  claudeModel: MODELE_CLAUDE_PAR_DEFAUT,
  offlineFirst: false,
  formality: "auto",
};

const CLES: Record<keyof Settings, string> = {
  geminiKey: "pipsily.gemini.key",
  deeplKey: "pipsily.deepl.key",
  geminiModel: "pipsily.gemini.model",
  claudeKey: "pipsily.claude.key",
  claudeModel: "pipsily.claude.model",
  offlineFirst: "pipsily.offlineFirst",
  formality: "pipsily.formality",
};

async function lire(cle: string): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(cle);
  } catch {
    return null;
  }
}

async function ecrire(cle: string, valeur: string): Promise<void> {
  try {
    if (valeur) await SecureStore.setItemAsync(cle, valeur);
    else await SecureStore.deleteItemAsync(cle);
  } catch {
    /* Coffre indisponible : le réglage ne survivra pas au redémarrage,
       mais l'application reste utilisable pour cette session. */
  }
}

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(REGLAGES_PAR_DEFAUT);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let annule = false;

    (async () => {
      const [gemini, deepl, modele, claude, modeleClaude, horsLigne, registre] =
        await Promise.all([
          lire(CLES.geminiKey),
          lire(CLES.deeplKey),
          lire(CLES.geminiModel),
          lire(CLES.claudeKey),
          lire(CLES.claudeModel),
          lire(CLES.offlineFirst),
          lire(CLES.formality),
        ]);

      if (annule) return;

      setSettings({
        geminiKey: gemini ?? "",
        deeplKey: deepl ?? "",
        geminiModel: modele || MODELE_PAR_DEFAUT,
        claudeKey: claude ?? "",
        claudeModel: modeleClaude || MODELE_CLAUDE_PAR_DEFAUT,
        offlineFirst: horsLigne === "1",
        formality: (registre as Formality) || "auto",
      });
      setLoaded(true);
    })();

    return () => {
      annule = true;
    };
  }, []);

  const update = useCallback(<K extends keyof Settings>(cle: K, valeur: Settings[K]) => {
    // L'écran répond tout de suite ; l'écriture dans le coffre suit.
    setSettings((actuels) => ({ ...actuels, [cle]: valeur }));
    const brut = typeof valeur === "boolean" ? (valeur ? "1" : "") : String(valeur);
    void ecrire(CLES[cle], brut);
  }, []);

  const engineConfig = useMemo<EngineConfig>(
    () => ({
      geminiKey: settings.geminiKey.trim() || null,
      geminiModel: settings.geminiModel.trim() || MODELE_PAR_DEFAUT,
      deeplKey: settings.deeplKey.trim() || null,
      claudeKey: settings.claudeKey.trim() || null,
      claudeModel: settings.claudeModel.trim() || MODELE_CLAUDE_PAR_DEFAUT,
      offlineFirst: settings.offlineFirst,
    }),
    [
      settings.geminiKey,
      settings.geminiModel,
      settings.deeplKey,
      settings.claudeKey,
      settings.claudeModel,
      settings.offlineFirst,
    ],
  );

  /** Un moteur de qualité est-il configuré ? */
  const qualiteActive = Boolean(
    engineConfig.geminiKey || engineConfig.deeplKey || engineConfig.claudeKey,
  );

  return { settings, loaded, update, engineConfig, qualiteActive };
}
