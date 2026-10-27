import { useState } from "react";
import {
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";

import { theme } from "../theme.ts";
import type { Formality } from "../engines/index.ts";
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
  onChange: <K extends keyof Settings>(cle: K, valeur: Settings[K]) => void;
  onClose: () => void;
};

const REGISTRES: { valeur: Formality; nom: string; aide: string }[] = [
  { valeur: "auto", nom: "Comme le locuteur", aide: "Le moteur suit le ton employé" },
  { valeur: "formel", nom: "Vouvoiement", aide: "Registre poli, en toutes circonstances" },
  { valeur: "familier", nom: "Tutoiement", aide: "Registre direct, en toutes circonstances" },
];

export function SettingsSheet({ visible, settings, qualiteActive, onChange, onClose }: Props) {
  const [montrerCles, setMontrerCles] = useState(false);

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
            l'appareil que vers le service concerné. Si les deux sont renseignées,
            Gemini est essayé en premier, DeepL ensuite.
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
        </ScrollView>
      </View>
    </Modal>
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
