import { useEffect, useState, useSyncExternalStore } from "react";
import {
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";

import { theme } from "../theme.ts";
import {
  dernierEchecClaude,
  dernierEchecDeepl,
  dernierEchecGemini,
  MODELE_CLAUDE_PAR_DEFAUT,
  annulerPack,
  packGemma,
  supprimerPack,
  telechargerPack,
  tailleMemoire,
  viderMemoire,
  type Formality,
} from "../engines/index.ts";
import type { Brique, EtatBrique, Offline } from "../offline.ts";
import type { Settings } from "../settings.ts";

/**
 * Réglages de qualité.
 *
 * L'écran dit franchement ce qui se joue : sans clé, la traduction reste
 * correcte mais plate ; avec une clé, elle devient grammaticale et tient le
 * registre. C'est la seule décision que l'utilisateur a réellement à prendre.
 */

type Props = {
  visible: boolean;
  settings: Settings;
  qualiteActive: boolean;
  offline: Offline;
  onChange: <K extends keyof Settings>(cle: K, valeur: Settings[K]) => void;
  onClose: () => void;
};

/** Un mot par état, et la couleur qui va avec. Pas de jargon. */
const ETATS: Record<EtatBrique, { mot: string; couleur: string }> = {
  pret: { mot: "Prêt", couleur: theme.ok },
  manquant: { mot: "À télécharger", couleur: theme.textDim },
  encours: { mot: "En cours…", couleur: theme.top.accent },
  echec: { mot: "Échec", couleur: theme.danger },
  indisponible: { mot: "Indisponible", couleur: theme.textFaint },
  inconnu: { mot: "Inconnu", couleur: theme.textFaint },
};

const REGISTRES: { valeur: Formality; nom: string; aide: string }[] = [
  { valeur: "auto", nom: "Comme le locuteur", aide: "Le moteur suit le ton employé" },
  { valeur: "formel", nom: "Vouvoiement", aide: "Registre poli, en toutes circonstances" },
  { valeur: "familier", nom: "Tutoiement", aide: "Registre direct, en toutes circonstances" },
];

export function SettingsSheet({
  visible,
  settings,
  qualiteActive,
  offline,
  onChange,
  onClose,
}: Props) {
  const [montrerCles, setMontrerCles] = useState(false);
  // Relu à chaque ouverture : la mémoire grossit pendant qu'on s'en sert,
  // et c'est précisément ce que l'utilisateur doit pouvoir constater.
  const [souvenirs, setSouvenirs] = useState(0);
  // Relu à l'ouverture : si la traduction est retombée sur le secours,
  // c'est ici que l'on doit pouvoir lire pourquoi Gemini n'a pas répondu.
  const [echecGemini, setEchecGemini] = useState<string | null>(null);
  const [echecClaude, setEchecClaude] = useState<string | null>(null);
  const [echecDeepl, setEchecDeepl] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setSouvenirs(tailleMemoire());
      setEchecGemini(dernierEchecGemini());
      setEchecClaude(dernierEchecClaude());
      setEchecDeepl(dernierEchecDeepl());
    }
  }, [visible]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.sheet}>
        <View style={styles.head}>
          <Text style={styles.title}>Qualité de traduction</Text>
          <Pressable
            onPress={onClose}
            hitSlop={14}
            accessibilityRole="button"
            accessibilityLabel="Fermer"
            style={({ pressed }) => [styles.close, pressed && { opacity: 0.6 }]}
          >
            <Text style={styles.closeGlyph}>✕</Text>
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.corps}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.etat, qualiteActive ? styles.etatOk : styles.etatBase]}>
            <Text style={styles.etatTitre}>
              {qualiteActive ? "Traduction soignée active" : "Traduction de base"}
            </Text>
            <Text style={styles.etatTexte}>
              {qualiteActive
                ? "Les phrases sont traduites avec leur contexte : grammaire complète, registre tenu d'une phrase à l'autre, et correction des mots mal entendus."
                : "Sans clé, la traduction vient du modèle embarqué : les mots sont justes, mais la syntaxe reste approximative et le registre varie. Ajoute une clé ci-dessous pour une vraie qualité grammaticale."}
            </Text>
          </View>

          <Section
            titre="Gemini"
            aide="Le plus abouti : il voit les échanges précédents, donc il lève les ambiguïtés et répare les mots mal transcrits. Palier gratuit généreux."
            lien="https://aistudio.google.com/apikey"
            lienTexte="Obtenir une clé gratuite"
          >
            <TextInput
              value={settings.geminiKey}
              onChangeText={(v) => onChange("geminiKey", v)}
              placeholder="Colle ta clé Gemini"
              placeholderTextColor={theme.textFaint}
              style={styles.champ}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry={!montrerCles}
            />
            {echecGemini ? (
              <View style={styles.echec}>
                <Text style={styles.echecTitre}>Dernier appel refusé</Text>
                <Text style={styles.echecBrut} selectable>
                  {echecGemini}
                </Text>
              </View>
            ) : null}
          </Section>

          <Section
            titre="DeepL"
            aide="Réputé pour la fidélité et la syntaxe. 500 000 caractères par mois gratuits, et le contexte n'est pas décompté."
            lien="https://www.deepl.com/pro-api"
            lienTexte="Obtenir une clé gratuite"
          >
            <TextInput
              value={settings.deeplKey}
              onChangeText={(v) => onChange("deeplKey", v)}
              placeholder="Colle ta clé DeepL"
              placeholderTextColor={theme.textFaint}
              style={styles.champ}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry={!montrerCles}
            />
            {echecDeepl ? (
              <View style={styles.echec}>
                <Text style={styles.echecTitre}>Dernier appel refusé</Text>
                <Text style={styles.echecBrut} selectable>
                  {echecDeepl}
                </Text>
              </View>
            ) : null}
          </Section>

          <Section
            titre="Claude"
            aide="Même tenue que Gemini sur les tournures et le registre. Facturé à l'usage, donc placé en renfort : il prend le relais quand les paliers gratuits saturent."
            lien="https://console.anthropic.com/settings/keys"
            lienTexte="Obtenir une clé"
          >
            <TextInput
              value={settings.claudeKey}
              onChangeText={(v) => onChange("claudeKey", v)}
              placeholder="Colle ta clé Claude"
              placeholderTextColor={theme.textFaint}
              style={styles.champ}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry={!montrerCles}
            />
            {echecClaude ? (
              <View style={styles.echec}>
                <Text style={styles.echecTitre}>Dernier appel refusé</Text>
                <Text style={styles.echecBrut} selectable>
                  {echecClaude}
                </Text>
              </View>
            ) : null}
          </Section>

          <Pressable
            onPress={() => setMontrerCles((v) => !v)}
            hitSlop={8}
            style={({ pressed }) => [styles.lienLigne, pressed && { opacity: 0.6 }]}
          >
            <Text style={styles.lien}>
              {montrerCles ? "Masquer les clés" : "Afficher les clés"}
            </Text>
          </Pressable>

          <Text style={styles.note}>
            Les clés sont rangées dans le coffre chiffré d'Android et ne quittent
            l'appareil que vers le service concerné. L'ordre d'essai est Gemini,
            puis DeepL, puis Claude : les deux premiers ont un palier gratuit, le
            troisième est facturé à l'usage et sert de renfort quand ils saturent.
          </Text>

          <Text style={styles.titreGroupe}>Niveau de langue</Text>
          {REGISTRES.map((r) => {
            const choisi = settings.formality === r.valeur;
            return (
              <Pressable
                key={r.valeur}
                onPress={() => onChange("formality", r.valeur)}
                style={({ pressed }) => [
                  styles.option,
                  choisi && styles.optionChoisie,
                  pressed && { opacity: 0.75 },
                ]}
                accessibilityRole="radio"
                accessibilityState={{ selected: choisi }}
              >
                <View style={styles.optionTexte}>
                  <Text style={[styles.optionNom, choisi && { color: theme.top.accent }]}>
                    {r.nom}
                  </Text>
                  <Text style={styles.optionAide}>{r.aide}</Text>
                </View>
                {choisi && <Text style={styles.check}>✓</Text>}
              </Pressable>
            );
          })}

          <Text style={styles.titreGroupe}>Priorité</Text>
          <View style={styles.bascule}>
            <View style={styles.optionTexte}>
              <Text style={styles.optionNom}>Hors ligne d'abord</Text>
              <Text style={styles.optionAide}>
                Traduire sur l'appareil même si une clé est configurée. Plus rapide
                et sans réseau, mais nettement moins soigné.
              </Text>
            </View>
            <Switch
              value={settings.offlineFirst}
              onValueChange={(v) => onChange("offlineFirst", v)}
              trackColor={{ false: theme.border, true: theme.top.accent }}
              thumbColor={theme.text}
            />
          </View>

          <Text style={styles.titreGroupe}>Fonctionner sans réseau</Text>
          <Text style={styles.sectionAide}>
            Trois briques indépendantes. Les deux premières suffisent à tenir une
            conversation sans réseau ; sans la troisième, la traduction s'affiche
            mais n'est pas lue à voix haute.
          </Text>

          {offline.briques.map((brique) => (
            <BriqueLigne key={brique.cle} brique={brique} />
          ))}

          <Pressable
            onPress={offline.preparer}
            disabled={offline.occupe || offline.pret}
            accessibilityRole="button"
            accessibilityState={{ disabled: offline.occupe || offline.pret }}
            style={({ pressed }) => [
              styles.bouton,
              (offline.occupe || offline.pret) && styles.boutonInerte,
              // Un bouton doit répondre à la pression, sinon on doute
              // d'avoir appuyé — surtout avant un téléchargement long.
              pressed && { transform: [{ scale: 0.97 }], opacity: 0.9 },
            ]}
          >
            <Text
              style={[
                styles.boutonTexte,
                (offline.occupe || offline.pret) && styles.boutonTexteInerte,
              ]}
            >
              {offline.pret
                ? "Tout est sur l'appareil"
                : offline.occupe
                  ? "Téléchargement en cours…"
                  : offline.echoue
                    ? "Réessayer le téléchargement"
                    : "Télécharger pour cette paire"}
            </Text>
          </Pressable>

          {offline.echoue ? (
            <View style={styles.alerte}>
              <Text style={styles.alerteTitre}>
                Le téléchargement n'a pas abouti
              </Text>
              <Text style={styles.alerteTexte}>
                Les modèles passent par les services Google Play, et c'est
                souvent là que ça coince. À vérifier, dans cet ordre :
                {"\n\n"}1. Être en Wi-Fi, puis réessayer.
                {"\n"}2. Services Google Play à jour, dans le Play Store.
                {"\n"}3. Retirer les restrictions de données en arrière-plan
                et d'économie de batterie pour Pipsily Translator.
                {"\n\n"}Si rien n'y fait, cet appareil ne saura pas traduire
                hors réseau. L'application reste pleinement utilisable avec une
                clé Gemini, et la mémoire ci-dessous prendra le relais sur les
                phrases déjà rencontrées.
              </Text>
              {offline.message ? (
                <>
                  <Text style={styles.alerteEtiquette}>
                    Message exact rendu par ML Kit
                  </Text>
                  <Text style={styles.alerteBrut} selectable>
                    {offline.message}
                  </Text>
                </>
              ) : null}
            </View>
          ) : (
            <Text style={styles.note}>
              Compte environ 30 Mo par langue de traduction. À faire une fois, en
              Wi-Fi de préférence : ensuite la paire fonctionne en avion.
            </Text>
          )}

          <PackLigne />

          <View style={styles.brique}>
            <View
              style={[
                styles.pastille,
                { backgroundColor: souvenirs > 0 ? theme.ok : theme.textFaint },
              ]}
            />
            <View style={styles.optionTexte}>
              <Text style={styles.optionNom}>Mémoire des traductions</Text>
              <Text style={styles.optionAide}>
                {souvenirs === 0
                  ? "Vide pour l'instant. Chaque phrase traduite en ligne par Gemini, DeepL ou Claude y est gardée, puis ressort telle quelle hors réseau."
                  : `${souvenirs} phrase${souvenirs > 1 ? "s" : ""} soignée${souvenirs > 1 ? "s" : ""}, déjà réutilisable${souvenirs > 1 ? "s" : ""} sans réseau. Plus tu utilises l'application en ligne, meilleur devient son mode hors ligne.`}
              </Text>
              {souvenirs > 0 && (
                <Pressable
                  onPress={() => {
                    void viderMemoire();
                    setSouvenirs(0);
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.lienLigne, pressed && { opacity: 0.6 }]}
                >
                  <Text style={styles.lien}>Tout oublier</Text>
                </Pressable>
              )}
            </View>
          </View>

          <Text style={styles.titreGroupe}>Modèle Gemini</Text>
          <TextInput
            value={settings.geminiModel}
            onChangeText={(v) => onChange("geminiModel", v)}
            placeholder="gemini-flash-latest"
            placeholderTextColor={theme.textFaint}
            style={styles.champ}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Text style={styles.note}>
            À ne changer que si tu sais pourquoi. Par défaut, l'alias suit
            automatiquement le meilleur modèle rapide du moment.
          </Text>

          <Text style={styles.titreGroupe}>Modèle Claude</Text>
          <TextInput
            value={settings.claudeModel}
            onChangeText={(v) => onChange("claudeModel", v)}
            placeholder={MODELE_CLAUDE_PAR_DEFAUT}
            placeholderTextColor={theme.textFaint}
            style={styles.champ}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Text style={styles.note}>À ne changer que si tu sais pourquoi.</Text>
        </ScrollView>
      </View>
    </Modal>
  );
}

/**
 * Une brique et son état.
 *
 * La pastille porte l'information d'un coup d'œil ; le texte dit ce que
 * l'on perd. Les deux sont nécessaires : une pastille seule n'explique
 * rien, un paragraphe seul ne se lit pas.
 */
/**
 * Le pack hors ligne haute qualité : facultatif, lourd, et dit comme tel.
 *
 * Son état vit hors de React : le téléchargement dure de longues minutes
 * et doit survivre à la fermeture de ce panneau.
 */
function PackLigne() {
  const pack = useSyncExternalStore(packGemma.subscribe, packGemma.get);
  const encours = pack.progres !== null;

  return (
    <View style={styles.brique}>
      <View
        style={[
          styles.pastille,
          { backgroundColor: pack.present ? theme.ok : theme.textFaint },
        ]}
      />
      <View style={styles.optionTexte}>
        <Text style={styles.optionNom}>Pack haute qualité (facultatif)</Text>
        <Text style={styles.optionAide}>
          {pack.present
            ? "Installé. Sans réseau, la phrase finale passe par ce modèle : bien plus juste, mais compte quelques secondes par phrase."
            : encours
              ? `Téléchargement : ${Math.round((pack.progres ?? 0) * 100)} %. Garde l'application ouverte.`
              : "Un vrai modèle de traduction sur le téléphone. 2,5 Go à télécharger une fois, en Wi-Fi, application ouverte. Conseillé avec 8 Go de mémoire vive ou plus."}
        </Text>
        {pack.erreur ? (
          <Text style={styles.optionAide} selectable>
            {pack.erreur}
          </Text>
        ) : null}
        <Pressable
          onPress={() =>
            void (pack.present ? supprimerPack() : encours ? annulerPack() : telechargerPack())
          }
          hitSlop={8}
          accessibilityRole="button"
          style={({ pressed }) => [styles.lienLigne, pressed && { opacity: 0.6 }]}
        >
          <Text style={styles.lien}>
            {pack.present ? "Supprimer le pack" : encours ? "Annuler" : "Télécharger le pack"}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function BriqueLigne({ brique }: { brique: Brique }) {
  const etat = ETATS[brique.etat];
  return (
    <View style={styles.brique}>
      <View style={[styles.pastille, { backgroundColor: etat.couleur }]} />
      <View style={styles.optionTexte}>
        <Text style={styles.optionNom}>{brique.titre}</Text>
        <Text style={styles.optionAide}>{brique.aide}</Text>
      </View>
      <Text style={[styles.briqueEtat, { color: etat.couleur }]}>{etat.mot}</Text>
    </View>
  );
}

function Section({
  titre,
  aide,
  lien,
  lienTexte,
  children,
}: {
  titre: string;
  aide: string;
  lien: string;
  lienTexte: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitre}>{titre}</Text>
      <Text style={styles.sectionAide}>{aide}</Text>
      {children}
      <Pressable
        onPress={() => void Linking.openURL(lien)}
        hitSlop={8}
        style={({ pressed }) => [styles.lienLigne, pressed && { opacity: 0.6 }]}
      >
        <Text style={styles.lien}>{lienTexte} ↗</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: theme.bg, paddingTop: 54 },
  head: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    marginBottom: 10,
  },
  title: { color: theme.text, fontSize: 21, fontWeight: "700" },
  close: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.panel,
  },
  closeGlyph: { color: theme.textDim, fontSize: 17 },
  corps: { paddingHorizontal: 18, paddingBottom: 48 },

  etat: { borderRadius: 16, padding: 15, marginBottom: 22, borderWidth: 1 },
  etatBase: { backgroundColor: theme.panel, borderColor: theme.border },
  etatOk: { backgroundColor: "rgba(56, 201, 127, 0.10)", borderColor: theme.ok },
  etatTitre: { color: theme.text, fontSize: 15, fontWeight: "700", marginBottom: 6 },
  etatTexte: { color: theme.textDim, fontSize: 13, lineHeight: 19 },

  section: { marginBottom: 20 },
  sectionTitre: { color: theme.text, fontSize: 16, fontWeight: "600", marginBottom: 4 },
  sectionAide: { color: theme.textFaint, fontSize: 13, lineHeight: 18, marginBottom: 10 },

  champ: {
    backgroundColor: theme.panel,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: theme.text,
    fontSize: 15,
  },
  lienLigne: { marginTop: 8, alignSelf: "flex-start" },
  lien: { color: theme.top.accent, fontSize: 13, fontWeight: "600" },
  note: { color: theme.textFaint, fontSize: 12, lineHeight: 17, marginTop: 10 },

  titreGroupe: {
    color: theme.text,
    fontSize: 16,
    fontWeight: "600",
    marginTop: 26,
    marginBottom: 10,
  },

  brique: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: theme.panel,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    padding: 13,
    marginBottom: 8,
  },
  // Alignée sur la première ligne du titre, pas sur le bloc entier.
  pastille: { width: 8, height: 8, borderRadius: 4, marginTop: 6, marginRight: 11 },
  briqueEtat: { fontSize: 12, fontWeight: "700", marginLeft: 10, marginTop: 1 },

  bouton: {
    backgroundColor: theme.top.accent,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 6,
  },
  boutonInerte: { backgroundColor: theme.panel, borderWidth: 1, borderColor: theme.border },
  boutonTexte: { color: theme.bg, fontSize: 15, fontWeight: "700" },
  // Sur fond sombre, le texte sombre du bouton actif disparaîtrait.
  boutonTexteInerte: { color: theme.textDim },

  alerte: {
    marginTop: 12,
    padding: 14,
    borderRadius: 12,
    backgroundColor: "rgba(242, 85, 90, 0.08)",
    borderWidth: 1,
    borderColor: theme.danger,
  },
  alerteTitre: { color: theme.text, fontSize: 14, fontWeight: "700", marginBottom: 7 },
  alerteTexte: { color: theme.textDim, fontSize: 13, lineHeight: 19 },

  echec: {
    marginTop: 9,
    padding: 11,
    borderRadius: 10,
    backgroundColor: "rgba(242, 85, 90, 0.10)",
    borderWidth: 1,
    borderColor: theme.danger,
  },
  echecTitre: { color: theme.danger, fontSize: 12, fontWeight: "700", marginBottom: 5 },
  echecBrut: {
    color: theme.text,
    fontSize: 12,
    lineHeight: 17,
    fontFamily: Platform.OS === "android" ? "monospace" : "Menlo",
  },
  alerteEtiquette: {
    color: theme.textFaint,
    fontSize: 11,
    fontWeight: "700",
    marginTop: 13,
    marginBottom: 5,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  // Sélectionnable : c'est une information à recopier telle quelle.
  alerteBrut: {
    color: theme.text,
    fontSize: 12,
    lineHeight: 17,
    fontFamily: Platform.OS === "android" ? "monospace" : "Menlo",
    backgroundColor: "rgba(0,0,0,0.30)",
    borderRadius: 8,
    padding: 10,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: theme.panel,
    marginBottom: 8,
  },
  optionChoisie: { borderColor: theme.top.accent, backgroundColor: theme.panelActive },
  optionTexte: { flex: 1 },
  optionNom: { color: theme.text, fontSize: 15, fontWeight: "600" },
  optionAide: { color: theme.textFaint, fontSize: 12, lineHeight: 17, marginTop: 2 },
  check: { color: theme.top.accent, fontSize: 17, fontWeight: "700" },
  bascule: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: theme.panel,
  },
});
