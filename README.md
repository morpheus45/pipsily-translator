# Traducteur Vocal

Traduction de conversation en face à face, dans les deux sens, à l'écrit et à
l'oral. Le téléphone se pose entre deux personnes : chacune a sa moitié
d'écran, sa langue et son micro. On parle, c'est transcrit, traduit, puis lu
à voix haute de l'autre côté. La moitié haute est retournée à 180° pour être
lue par la personne d'en face.

C'est le principe du Vasco Translator Q1, sur un téléphone Android, sans
abonnement et sans clé d'API.

## Ce qu'il y a dedans

- **59 langues**, exactement celles que ML Kit sait traduire hors ligne.
- **Fonctionne sans réseau.** Le modèle de chaque langue (~30 Mo) est
  téléchargé une fois, puis conservé. C'est ce qui rend l'application utile
  en voyage, là où le Vasco justifie sa carte SIM intégrée.
- **Zéro coût, zéro clé.** Reconnaissance vocale et synthèse viennent des
  moteurs déjà présents dans Android ; la traduction tourne sur l'appareil.
- **Affichage pendant la parole.** Le texte apparaît au fur et à mesure, et
  sa traduction suit, avant même la fin de la phrase.
- **Repli automatique.** Si la traduction sur l'appareil n'est pas
  disponible, un service réseau sans clé prend le relais. L'application ne
  reste jamais muette, et l'écran indique toujours d'où vient la traduction.

## Construire l'APK

Aucun SDK Android n'est nécessaire : le build se fait sur les serveurs
d'Expo.

```bash
npm install
npx eas login            # compte Expo gratuit
npm run build:apk        # APK installable, profil "preview"
```

EAS renvoie un lien de téléchargement à ouvrir depuis le téléphone.

Pour le Play Store, `npm run build:play` produit un `.aab` à la place.

### En local, si tu préfères

Il faut alors un JDK 17 et le SDK Android (`ANDROID_HOME` défini) :

```bash
npm run android          # compile et installe sur l'appareil branché
```

### Développement au quotidien

L'application utilise des modules natifs, donc Expo Go ne suffit pas. Il faut
un *development build*, une fois :

```bash
npx eas build --profile development --platform android
npm start                # recharge le code à chaud dans ce build
```

## Organisation du code

| Fichier | Rôle |
| --- | --- |
| `App.tsx` | Les deux panneaux, la barre centrale, le bandeau d'erreur |
| `src/useConversation.ts` | La machine à états d'un tour de parole : écouter → transcrire → traduire → dire |
| `src/translation.ts` | Les deux moteurs de traduction et le choix entre eux |
| `src/languages.ts` | Les 59 langues et leurs trois systèmes de codes |
| `src/components/SpeakerPanel.tsx` | Une moitié d'écran |
| `src/components/MicButton.tsx` | Le bouton micro, son halo d'écoute et son anneau de volume |
| `src/components/LanguageSheet.tsx` | Le choix de la langue |
| `tests/` | Les tests de la table de langues et du choix de moteur |

### Trois décisions qui expliquent le reste

**Un seul hook de conversation, à la racine.** Le module de reconnaissance
vocale est un singleton natif. Deux instances du hook recevraient chacune
tous les événements et se marcheraient dessus ; `useConversation` est donc
instancié une seule fois et sait quel côté parle.

**La synthèse est coupée avant d'ouvrir le micro.** Sans cela, le micro
entend la voix de synthèse et transcrit la traduction qu'il vient de lire.

**Le niveau sonore ne passe jamais par un état React.** Il change dix fois
par seconde ; il vit dans une valeur partagée Reanimated, sur le thread UI,
et ne provoque aucun rendu.

### Les codes de langue, le piège principal

Trois systèmes cohabitent et ne se recouvrent pas :

| Usage | Format | Norvégien | Tagalog |
| --- | --- | --- | --- |
| Traduction (ML Kit) | ISO 639-1 | `no` | `tl` |
| Reconnaissance vocale | BCP-47 | `nb-NO` | `fil-PH` |
| Synthèse vocale | BCP-47 | `nb-NO` | `fil-PH` |

`src/languages.ts` porte les trois pour chaque langue. Le champ de
traduction est typé sur l'union exacte du module ML Kit, donc une erreur de
code est détectée à la compilation, pas sur le téléphone.

## Vérifier

```bash
npm run typecheck    # application + tests
npm test             # 14 tests, sans téléphone ni émulateur
npx expo-doctor      # cohérence du projet Expo
```

Les tests portent sur les deux endroits où une erreur serait invisible
jusqu'à l'usage réel :

- **La table des langues** — trois systèmes de codes qui ne se recouvrent
  pas ; une faute ne se verrait qu'au moment où quelqu'un choisit la langue
  concernée.
- **Le choix du moteur de traduction** — tant qu'il y a du réseau, un moteur
  hors ligne défaillant passe inaperçu ; et à l'inverse, appeler le service
  réseau sur les résultats partiels viderait le quota en quelques secondes
  de dictée.

## État de vérification

Vérifié ici :

- TypeScript compile sans erreur, application et tests.
- Les 14 tests passent.
- `npx expo-doctor` : 20 contrôles sur 20.
- Le projet natif Android se génère, et le manifeste contient bien
  `RECORD_AUDIO` ainsi que la déclaration `queries` pour
  `android.speech.RecognitionService` — sans elle, la reconnaissance échoue
  silencieusement sur Android 11 et au-delà.
- Les permissions superflues ajoutées par défaut (stockage externe, fenêtre
  système) sont explicitement retirées.
- Les modules natifs sont bien pris par l'autolinking.

**Pas encore vérifié, parce que cela demande un téléphone :** la qualité
réelle de la reconnaissance, le téléchargement des modèles de langue, et le
ressenti des animations. Une animation se juge sur un build de production,
sur l'appareil le plus lent visé — pas en émulateur.

À essayer en premier sur l'appareil :

1. Une phrase longue avec une hésitation au milieu : le micro ne doit pas
   couper trop tôt (réglé à 1,8 s de silence toléré).
2. Appuyer sur l'autre micro pendant que la voix de synthèse parle : elle
   doit se taire immédiatement, sans se faire transcrire.
3. Mode avion après avoir téléchargé une paire de langues : la traduction
   doit continuer de fonctionner.
4. Une langue sans reconnaissance vocale installée : le message doit être
   clair, pas un code d'erreur.

## Limites connues

- La reconnaissance vocale passe par le moteur Google d'Android. Selon
  l'appareil et la langue, elle peut demander le réseau même quand la
  traduction, elle, fonctionne hors ligne.
- Les modèles de langue se téléchargent sans attendre le Wi-Fi. Environ
  30 Mo par langue, à savoir en itinérance.
- `npm audit` signale des alertes sur `zod`, par l'outillage de
  développement d'Expo (`@expo/cli`). Rien de cela n'entre dans l'APK.
- Pas de traduction par photo ni d'historique : volontairement hors de cette
  première version.
