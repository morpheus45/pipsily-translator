import { Linking } from "react-native";
import { File, Paths } from "expo-file-system";
import { startActivityAsync } from "expo-intent-launcher";

import appJson from "../app.json";
import { plusRecente } from "./version.ts";

/**
 * Mise à jour de l'application, hors Play Store.
 *
 * Chaque compilation publie un APK sur GitHub sous l'étiquette « v » +
 * numéro de compilation, et écrit ce même numéro dans app.json. Au
 * lancement, on compare les deux. Android exige de toute façon une
 * confirmation de l'utilisateur pour installer : rien ne se fait dans
 * son dos, et jamais au milieu d'une conversation.
 */

const DEPOT = "morpheus45/pipsily-translator";
const APK = `https://github.com/${DEPOT}/releases/latest/download/PipsilyTranslator.apk`;

/** Une version plus récente est-elle publiée ? Faux au moindre doute. */
export async function miseAJourDisponible(): Promise<boolean> {
  try {
    const reponse = await fetch(`https://api.github.com/repos/${DEPOT}/releases/latest`);
    if (!reponse.ok) return false;
    const { tag_name } = (await reponse.json()) as { tag_name?: unknown };
    return plusRecente(tag_name, appJson.expo.android.versionCode);
  } catch {
    return false;
  }
}

/** Télécharge l'APK et ouvre l'installateur d'Android. */
export async function installerMiseAJour(): Promise<void> {
  try {
    const cible = new File(Paths.cache, "PipsilyTranslator.apk");
    if (cible.exists) cible.delete();
    const apk = await File.downloadFileAsync(APK, cible);
    await startActivityAsync("android.intent.action.VIEW", {
      data: apk.contentUri,
      type: "application/vnd.android.package-archive",
      // FLAG_GRANT_READ_URI_PERMISSION : l'installateur doit pouvoir lire le fichier.
      flags: 1,
    });
  } catch {
    // Secours : le navigateur télécharge, l'utilisateur ouvre le fichier.
    await Linking.openURL(APK);
  }
}
