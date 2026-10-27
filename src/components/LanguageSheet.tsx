import { useMemo, useState } from "react";
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { LANGUAGES, matchesLocale, type Language } from "../languages.ts";
import { theme } from "../theme.ts";

/**
 * Choix de la langue d'un côté.
 *
 * Les 59 langues sont celles que le traducteur hors ligne sait traiter,
 * mais toutes ne sont pas reconnues à la voix sur un appareil donné : on
 * le signale au lieu de laisser l'utilisateur buter sur une erreur.
 *
 * Pas d'animation sur les lignes : c'est une liste virtualisée, et le
 * Modal apporte déjà la transition du système.
 */

type Props = {
  visible: boolean;
  current: Language;
  /** Déjà choisie de l'autre côté : on l'empêche en double. */
  taken: Language;
  /** Locales réellement reconnaissables, renvoyées par le système. */
  recognizable: string[] | null;
  onPick: (language: Language) => void;
  onClose: () => void;
};

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

export function LanguageSheet({
  visible,
  current,
  taken,
  recognizable,
  onPick,
  onClose,
}: Props) {
  const [query, setQuery] = useState("");

  const data = useMemo(() => {
    const needle = normalize(query);
    const matching = needle
      ? LANGUAGES.filter(
          (l) => normalize(l.label).includes(needle) || normalize(l.native).includes(needle),
        )
      : LANGUAGES;

    // Sans recherche, les langues courantes restent en tête.
    if (needle) return matching;
    return [...matching].sort((a, b) => Number(!!b.common) - Number(!!a.common));
  }, [query]);

  const canHear = (language: Language) =>
    recognizable === null || recognizable.some((locale) => matchesLocale(language, locale));

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.sheet}>
        <View style={styles.head}>
          <Text style={styles.title}>Choisir une langue</Text>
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

        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Rechercher…"
          placeholderTextColor={theme.textFaint}
          style={styles.search}
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="while-editing"
        />

        <FlatList
          data={data}
          keyExtractor={(item) => item.mlkit}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={14}
          ListEmptyComponent={<Text style={styles.empty}>Aucune langue ne correspond.</Text>}
          renderItem={({ item }) => {
            const selected = item.mlkit === current.mlkit;
            const unavailable = item.mlkit === taken.mlkit;
            const hearable = canHear(item);

            return (
              <Pressable
                onPress={() => {
                  if (unavailable) return;
                  onPick(item);
                  setQuery("");
                }}
                disabled={unavailable}
                style={({ pressed }) => [
                  styles.row,
                  pressed && !unavailable && styles.rowPressed,
                  unavailable && styles.rowDisabled,
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected, disabled: unavailable }}
              >
                <Text style={styles.rowFlag}>{item.flag}</Text>

                <View style={styles.rowText}>
                  <Text style={[styles.rowLabel, selected && { color: theme.top.accent }]}>
                    {item.label}
                  </Text>
                  <Text style={styles.rowNative}>
                    {item.native}
                    {unavailable ? "  ·  déjà choisie en face" : ""}
                    {!unavailable && !hearable ? "  ·  pas de reconnaissance vocale ici" : ""}
                  </Text>
                </View>

                {selected && <Text style={styles.check}>✓</Text>}
              </Pressable>
            );
          }}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: theme.bg, paddingTop: 54, paddingHorizontal: 18 },
  head: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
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
  search: {
    backgroundColor: theme.panel,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 14,
    paddingHorizontal: 15,
    paddingVertical: 13,
    color: theme.text,
    fontSize: 16,
    marginBottom: 10,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 13,
    paddingHorizontal: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.border,
  },
  rowPressed: { backgroundColor: theme.panel },
  rowDisabled: { opacity: 0.35 },
  rowFlag: { fontSize: 24 },
  rowText: { flex: 1 },
  rowLabel: { color: theme.text, fontSize: 16, fontWeight: "600" },
  rowNative: { color: theme.textFaint, fontSize: 13, marginTop: 2 },
  check: { color: theme.top.accent, fontSize: 17, fontWeight: "700" },
  empty: { color: theme.textFaint, textAlign: "center", marginTop: 34, fontSize: 15 },
});
