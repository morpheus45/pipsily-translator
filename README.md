# Pipsily Translator

Traduction de conversation en face à face, dans les deux sens, à l'écrit et à
l'oral. Le téléphone se pose entre deux personnes : chacune a sa moitié
d'écran, sa langue et son micro. On parle, c'est transcrit, traduit, puis lu
à voix haute de l'autre côté. La moitié haute est retournée à 180° pour être
lue par la personne d'en face.

C'est le principe du Vasco Translator Q1, sur un téléphone Android.

## La qualité de traduction

C'est le point sur lequel l'application est construite, et il mérite d'être
dit franchement : **il n'existe pas de traduction grammaticalement aboutie
qui soit à la fois gratuite, hors ligne et instantanée.** L'application
range donc cinq moteurs du meilleur au dernier recours, essaie dans
l'ordre, et s'arrête au premier qui répond.

| Moteur | Qualité | Réseau | Ce qu'il apporte |
| --- | --- | --- | --- |
| **Gemini** | la meilleure | oui, clé | Voit les échanges précédents, répare les mots mal entendus, tient le registre |
| **DeepL** | très bonne | oui, clé | Fidélité et syntaxe ; le contexte n'est pas facturé |
| **Claude** | la meilleure | oui, clé | Même tenue que Gemini ; facturé à l'usage, donc en renfort |
| **Mémoire** | celle du moteur qui l'a remplie | non | Ressort hors réseau une phrase déjà bien traduite |
| **ML Kit** | correcte | non | Hors ligne, instantané, 59 langues |

Sans clé, l'application fonctionne : la traduction vient du modèle embarqué,
les mots sont justes, mais la syntaxe reste approximative et le registre
varie d'une phrase à l'autre. **Avec une clé, la différence est nette.**

Il y avait un cinquième moteur, un service réseau sans clé, en dernier
recours « pour ne jamais rester muet ». Il a été retiré après essai sur
l'appareil : il rendait « Kids are fine » pour « bonjour comment
allez-vous ». Une phrase confiante et fausse, lue à voix haute à un
inconnu, fait plus de dégâts qu'un écran qui dit franchement n'avoir pas
pu traduire. **Quand aucun moteur ne répond, l'application le dit et se
tait.**

### Obtenir une clé (gratuit)

Dans l'application : bouton **✦** au centre de l'écran.

- **Gemini** — [aistudio.google.com/apikey](https://aistudio.google.com/apikey). Palier gratuit généreux.
- **DeepL** — [deepl.com/pro-api](https://www.deepl.com/pro-api). 500 000 caractères par mois gratuits.

Une seule suffit. L'ordre d'essai est Gemini, puis DeepL, puis Claude :
les deux premiers ont un palier gratuit, le troisième est facturé à
l'usage et sert de renfort quand ils saturent — le palier gratuit de
Gemini rend des HTTP 503 aux heures de pointe, et deux services ne
saturent pas en même temps. Les clés sont rangées dans le coffre chiffré
d'Android.

- **Claude** — [console.anthropic.com](https://console.anthropic.com/settings/keys).
  Pas de palier gratuit ; compte environ un dixième de centime par phrase.

### Ce qui fait réellement la différence

Trois leviers, dans l'ordre d'importance :

1. **Le contexte.** Les six derniers échanges sont transmis au moteur. Sans
   eux, « il est où ? » est intraduisible correctement, et le tutoiement
   change au milieu de la conversation. C'est le gain le plus important, et
   il ne coûte rien : DeepL ne facture pas le contexte, et pour Gemini
   c'est quelques dizaines de mots.
2. **La réparation de la dictée.** La reconnaissance vocale rend du texte
   sans ponctuation, avec des mots mal entendus. Le moteur est explicitement
   chargé de les corriger avant de traduire, en s'appuyant sur le contexte.
3. **Le registre.** Réglable : suivre le locuteur, vouvoyer, ou tutoyer. Il
   reste constant sur toute la conversation.

Le contexte n'est gardé qu'en mémoire et repart de zéro à chaque changement
de langue. Rien n'est écrit sur le disque.

### L'application s'améliore à l'usage

Chaque phrase que Gemini ou DeepL traduisent bien est gardée sur
l'appareil. Hors réseau, une phrase déjà rencontrée ressort **telle
quelle**, avec sa grammaire et son registre, au lieu de retomber sur le
mot à mot du moteur embarqué. Plus l'application sert en ligne, moins son
mode hors ligne est pauvre.

Il faut dire ce que ce n'est pas : **ce n'est pas un modèle, et ça ne
généralise rien.** Une phrase jamais dite ne sera jamais en mémoire. Son
intérêt tient à ce qu'une conversation de voyage se répète beaucoup —
« combien ça coûte », « où sont les toilettes », « je voudrais… ».

Deux décisions la gouvernent :

- **La casse et la ponctuation finale sont ignorées**, parce qu'Android
  rend « Pouvez-vous m'aider ? » une fois et « pouvez-vous m'aider » la
  suivante. Sans cela la mémoire ne servirait presque jamais.
- **La ponctuation interne, elle, compte.** « Allons manger, les
  enfants » n'est pas « Allons manger les enfants ». Rapprocher les deux
  ferait ressortir hors réseau une phrase confiante et fausse — pire
  qu'un mot à mot avoué.

Le moteur embarqué n'est jamais mémorisé : figer sa médiocrité la ferait
ressortir même une fois le réseau revenu. Le compte des phrases retenues,
et de quoi tout oublier, sont dans les réglages (**✦**).

## Fonctionner sans réseau

Trois briques indépendantes, et c'est le piège : une seule qui manque et la
conversation s'arrête, souvent sans que rien ne l'explique.

| Brique | Ce qui manque sans elle | Se télécharge |
| --- | --- | --- |
| **Modèles de traduction** (ML Kit) | Aucune traduction | Depuis l'application, ~30 Mo par langue |
| **Pack de dictée** (Android) | Le micro réclame le réseau | Depuis l'application, Android 13+ |
| **Voix de synthèse** | Le texte s'affiche mais n'est pas lu | Réglages Android, hors de notre portée |

Le bouton **✦** ouvre la section « Fonctionner sans réseau » : chaque brique
y porte son état, et un bouton télécharge ce qui manque pour la paire
courante. À faire une fois, en Wi-Fi de préférence.

Quand le pack de dictée est présent, la reconnaissance passe explicitement
en mode appareil (`requiresOnDeviceRecognition`) : sans cela Android
continue d'appeler le réseau même lorsque tout est installé localement.

## Ce qu'il y a d'autre

- **59 langues**, celles que ML Kit sait traduire hors ligne.
- **Fonctionne sans réseau** une fois les modèles téléchargés (~30 Mo par
  langue), avec le moteur embarqué. Voir ci-dessous : il y a trois briques
  à réunir, pas une.
- **Affichage pendant la parole.** Le texte apparaît au fur et à mesure, et
  sa traduction suit, avant la fin de la phrase. Seul le moteur embarqué
  travaille à ce moment-là : appeler une API à chaque mot dicté serait lent
  et coûteux.
- L'écran indique toujours quel moteur a produit la traduction affichée.

## Mise à jour

À l'ouverture, l'application compare son numéro de compilation à la
dernière publication GitHub. S'il y en a une plus récente, un bandeau vert
la propose : un appui télécharge l'APK et ouvre l'installateur d'Android,
qui demande confirmation. Deux conditions, sans lesquelles rien ne marche :

- **le dépôt est public** — un téléphone ne télécharge rien d'un dépôt privé ;
- **le secret `KEYSTORE_BASE64` est défini** — Android refuse d'installer
  par-dessus une application signée avec une autre clé.

## Construire l'APK

Aucun SDK Android n'est nécessaire : le build se fait sur les serveurs
d'Expo.

```bash
npm install
npx eas-cli@latest login            # compte Expo gratuit
npm run build:apk        # APK installable, profil "preview"
```

EAS renvoie un lien de téléchargement à ouvrir depuis le téléphone. Pour le
Play Store, `npm run build:play` produit un `.aab`.

### En local, si tu préfères

Il faut un JDK 17 et le SDK Android (`ANDROID_HOME` défini) :

```bash
npm run android
```

### Développement au quotidien

L'application utilise des modules natifs, donc Expo Go ne suffit pas :

```bash
npx eas-cli@latest build --profile development --platform android
npm start
```

## Organisation du code

| Fichier | Rôle |
| --- | --- |
| `App.tsx` | Les deux panneaux, la barre centrale, le bandeau d'erreur |
| `src/useConversation.ts` | Un tour de parole : écouter → transcrire → traduire → dire |
| `src/engines/` | Les cinq moteurs et la cascade entre eux |
| `src/settings.ts` | Clés d'API (coffre chiffré) et préférences |
| `src/offline.ts` | Les trois briques hors ligne : état et téléchargement |
| `src/miseAJour.ts` | Au lancement, propose la dernière version publiée et l'installe |
| `src/engines/memoire.ts` | Mémoire des traductions soignées, sur le disque |
| `src/engines/commun.ts` | Les consignes de traduction, partagées par Gemini et Claude |
| `src/languages.ts` | Les 59 langues et leurs trois systèmes de codes |
| `src/components/` | Panneau, bouton micro, choix de langue, réglages |
| `assets/source/` | Le logo en SVG, et le script qui en dérive les PNG |
| `tests/` | Table de langues et cascade de moteurs |

### Trois décisions qui expliquent le reste

**Un seul hook de conversation, à la racine.** Le module de reconnaissance
vocale est un singleton natif. Deux instances recevraient chacune tous les
événements et se marcheraient dessus.

**La synthèse est coupée avant d'ouvrir le micro.** Sans cela, le micro
entend la voix de synthèse et transcrit la traduction qu'il vient de lire.

**Le niveau sonore ne passe jamais par un état React.** Il change dix fois
par seconde ; il vit dans une valeur partagée Reanimated, sur le thread UI.

**R8 doit garder les constructeurs des composants ML Kit.** ML Kit les crée
par réflexion ; la règle livrée par Firebase ne garde pas `<init>()`, et R8
les supprime. Tout le moteur embarqué rendait alors une
NullPointerException en build de production, jamais en debug. La règle est
dans `app.json` (`expo-build-properties`).

### Les codes de langue, le piège principal

Trois systèmes cohabitent et ne se recouvrent pas :

| Usage | Format | Norvégien | Tagalog |
| --- | --- | --- | --- |
| Traduction (ML Kit) | ISO 639-1 | `no` | `tl` |
| Reconnaissance et synthèse vocales | BCP-47 | `nb-NO` | `fil-PH` |

DeepL en ajoute un quatrième (`NB`, `EN-US`, `PT-BR`…), d'où la table de
correspondance dans `src/engines/deepl.ts`.

Le champ de traduction est typé sur l'union exacte du module ML Kit : une
erreur de code est détectée à la compilation, pas sur le téléphone.

## Le logo

Une bulle de parole partagée en deux couleurs : une conversation, deux
langues. Dessinée en SVG, géométrie calculée, et déclinée en PNG par
`assets/source/` — lisible jusqu'à 48 px, et le masque circulaire d'Android
ne rogne rien d'essentiel.

## Vérifier

```bash
npm run typecheck    # application + tests
npm test             # 46 tests, sans téléphone ni émulateur
npx expo-doctor      # cohérence du projet Expo
```

Les tests portent sur les deux endroits où une erreur serait invisible
jusqu'à l'usage réel :

- **La table des langues** — trois systèmes de codes ; une faute ne se
  verrait qu'au moment où quelqu'un choisit la langue concernée.
- **La cascade de moteurs** — tant qu'un moteur quelconque répond, l'écran
  affiche une traduction et rien ne signale qu'on est tombé deux crans plus
  bas que prévu.
- **La résistance du moteur embarqué** — un incident passager de Play
  Services le désactivait autrefois pour toute la session, ce qui ne se
  voyait qu'une fois hors réseau, au pire moment.
- **La mémoire** — ce qu'elle retient, ce qu'elle refuse de retenir, et
  les deux phrases qu'elle ne doit surtout pas confondre.

## État de vérification

Vérifié ici :

- TypeScript compile sans erreur, application et tests.
- Les 46 tests passent.
- `npx expo-doctor` : 20 contrôles sur 20.
- **Metro bundle l'application entière** (997 modules) : tout le graphe
  d'imports se résout réellement.
- Le projet natif se génère, avec le nom et les icônes attendus, et le
  manifeste contient la déclaration `queries` pour `RecognitionService` —
  sans elle, la reconnaissance échoue silencieusement sur Android 11+.
- Les permissions superflues ajoutées par défaut sont explicitement retirées :
  il ne reste que `RECORD_AUDIO`, `INTERNET`, `VIBRATE` et
  `REQUEST_INSTALL_PACKAGES` (pour la mise à jour).

**Pas encore vérifié, parce que cela demande un téléphone et une clé :** la
qualité réelle des traductions, les réponses des API, le téléchargement des
modèles, et le ressenti des animations — qui se juge sur un build de
production, sur l'appareil le plus lent visé.

À essayer en premier sur l'appareil :

1. Sans clé puis avec une clé, la même phrase un peu tordue (« je lui ai dit
   qu'il fallait qu'on y aille »). La différence doit sauter aux yeux.
2. Deux phrases qui s'enchaînent, la seconde avec un pronom (« il est où ? »).
   Le contexte doit faire son travail.
3. Une phrase longue avec une hésitation au milieu : le micro ne doit pas
   couper trop tôt (1,8 s de silence toléré).
4. Appuyer sur l'autre micro pendant que la voix parle : elle doit se taire
   immédiatement, sans se faire transcrire.
5. Mode avion après téléchargement d'une paire : la traduction doit
   continuer, avec la mention « Hors ligne ».

## Limites connues

- La reconnaissance vocale passe par le moteur Google d'Android. Selon
  l'appareil et la langue, elle peut exiger le réseau même quand la
  traduction, elle, fonctionne hors ligne.
- DeepL ne couvre qu'une trentaine des 59 langues ; au-delà, il est ignoré
  au profit du moteur suivant.
- Les modèles hors ligne se téléchargent sans attendre le Wi-Fi. Environ
  30 Mo par langue, à savoir en itinérance.
- `npm audit` signale des alertes sur `zod`, par l'outillage de
  développement d'Expo. Rien de cela n'entre dans l'APK.
- Le téléchargement du pack de dictée demande Android 13 ou plus. En
  dessous, il faut passer par les réglages de Google.
- Le palier gratuit de Gemini rend des HTTP 503 aux heures de pointe. Le
  moteur reprend deux fois, puis rend la main ; une clé DeepL en second
  couvre ces creux.
- **Hors ligne et traduction soignée s'excluent.** Le moteur embarqué est
  un modèle de 30 Mo : il rend des mots justes, pas une syntaxe. La qualité
  grammaticale demande Gemini ou DeepL, donc le réseau.
- Pas de traduction par photo ni d'historique consultable : hors périmètre
  de cette version.
