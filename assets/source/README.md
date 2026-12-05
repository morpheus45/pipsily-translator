# Logo

Le logo est une bulle de parole en relief 3D, contour néon cyan → violet
sur fond bleu nuit (le style de Pipsily et Pipsily Pro), avec deux flèches
blanches opposées : une conversation, deux langues.

Tout est dérivé de `generer-logo.py`, qui calcule la géométrie et écrit les
trois SVG. Rien n'est dessiné à la main : la queue de la bulle, la ligne de
partage et le cadrage sont des valeurs calculées, donc modifiables sans
casser l'équilibre.

## Régénérer

```bash
python3 assets/source/generer-logo.py          # écrit les .svg
cd assets
rsvg-convert -w 1024 -h 1024 source/icon.svg                -o icon.png
rsvg-convert -w 1024 -h 1024 source/adaptive-foreground.svg -o adaptive-icon.png
rsvg-convert -w 1024 -h 1024 source/splash.svg              -o splash-icon.png
rsvg-convert -w  196 -h  196 source/icon.svg                -o favicon.png
```

Puis `npx expo prebuild --platform android --clean` pour que les mipmaps
Android soient refaites.

## Contraintes respectées

- **Lisible à 48 px.** C'est la taille où une icône se joue. Les détails qui
  n'y survivent pas ont été retirés : c'est pourquoi il y a une seule bulle,
  deux flèches épaisses et aucun texte.
- **Zone sûre de l'icône adaptative.** Android peut rogner l'avant-plan en
  cercle ou en squircle ; le dessin tient dans les 66 % centraux.
- `icon.png` est opaque, `adaptive-icon.png` transparent — le fond vient de
  `android.adaptiveIcon.backgroundColor` dans `app.json`.
