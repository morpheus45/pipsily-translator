import os

OUT = "/home/cedric/Work/traducteur-vocal/assets/source"
os.makedirs(OUT, exist_ok=True)

BLEU_CLAIR, BLEU = "#8FCDFF", "#2C86E3"
AMBRE_CLAIR, AMBRE = "#FFD98F", "#EF9310"
FOND_HAUT, FOND_BAS = "#171D2D", "#080B12"

# Une seule bulle de parole, large, qui remplit le cadre : c'est la forme
# qui survit à 48 px. Les deux langues sont dites par le partage en deux
# couleurs, pas par deux objets séparés qui deviendraient illisibles.
X0, Y0, X1, Y1, R = 120, 150, 904, 752, 210
# Queue trapue et ancrée franchement sur le bord : une queue fine et
# centrée flotte, et disparaît la première quand l'icône rapetisse.
QUEUE = (
    f"L 470,{Y1} "
    f"C 466,846 414,916 300,948 "      # descente vers la pointe, bas-gauche
    f"C 352,872 362,812 358,{Y1} "     # remontée le long du bord
)
BULLE = (
    f"M {X0+R},{Y0} "
    f"L {X1-R},{Y0} "
    f"A {R},{R} 0 0 1 {X1},{Y0+R} "
    f"L {X1},{Y1-R} "
    f"A {R},{R} 0 0 1 {X1-R},{Y1} "
    + QUEUE +
    f"L {X0+R},{Y1} "
    f"A {R},{R} 0 0 1 {X0},{Y1-R} "
    f"L {X0},{Y0+R} "
    f"A {R},{R} 0 0 1 {X0+R},{Y0} Z"
)

# La ligne de partage : une diagonale légèrement incurvée, plus vivante
# qu'un trait droit et qui suit le mouvement de la bulle.
PARTAGE = "M 60,700 C 320,640 560,360 980,180"
SOUS_PARTAGE = PARTAGE + " L 980,1000 L 60,1000 Z"

DEFS = f"""  <defs>
    <linearGradient id="gFond" x1="0" y1="0" x2="0.3" y2="1">
      <stop offset="0" stop-color="{FOND_HAUT}"/><stop offset="1" stop-color="{FOND_BAS}"/>
    </linearGradient>
    <linearGradient id="gBleu" x1="0.1" y1="0" x2="0.7" y2="1">
      <stop offset="0" stop-color="{BLEU_CLAIR}"/><stop offset="1" stop-color="{BLEU}"/>
    </linearGradient>
    <linearGradient id="gAmbre" x1="0.2" y1="0" x2="0.9" y2="1">
      <stop offset="0" stop-color="{AMBRE_CLAIR}"/><stop offset="1" stop-color="{AMBRE}"/>
    </linearGradient>
    <radialGradient id="gHalo" cx="0.45" cy="0.3" r="0.72">
      <stop offset="0" stop-color="#5BB0FF" stop-opacity="0.20"/>
      <stop offset="1" stop-color="#5BB0FF" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="cBulle"><path d="{BULLE}"/></clipPath>
    <clipPath id="cBas"><path d="{SOUS_PARTAGE}"/></clipPath>
  </defs>"""

def dessin(couleur_fond, largeur_trait):
    return f"""    <path d="{BULLE}" fill="url(#gBleu)"/>
    <g clip-path="url(#cBas)">
      <path d="{BULLE}" fill="url(#gAmbre)"/>
    </g>
    <g clip-path="url(#cBulle)">
      <path d="{PARTAGE}" fill="none" stroke="{couleur_fond}" stroke-width="{largeur_trait}"/>
    </g>"""

def cadre(occupation):
    """Le dessin occupe `occupation` du canvas, centré sur son étendue réelle."""
    x0, y0, x1, y1 = X0, Y0, X1, 948          # 948 : la pointe de la queue
    k = 1024 * occupation / max(x1 - x0, y1 - y0)
    return f"translate({512 - k*(x0+x1)/2:.1f},{512 - k*(y0+y1)/2:.1f}) scale({k:.4f})"

open(f"{OUT}/icon.svg", "w", encoding="utf-8").write(
f"""<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
{DEFS}
  <rect width="1024" height="1024" fill="url(#gFond)"/>
  <rect width="1024" height="1024" fill="url(#gHalo)"/>
  <g transform="{cadre(0.78)}">
{dessin(FOND_BAS, 22)}
  </g>
</svg>
""")

open(f"{OUT}/adaptive-foreground.svg", "w", encoding="utf-8").write(
f"""<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
{DEFS}
  <g transform="{cadre(0.55)}">
{dessin(FOND_BAS, 30)}
  </g>
</svg>
""")

open(f"{OUT}/splash.svg", "w", encoding="utf-8").write(
f"""<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
{DEFS}
  <g transform="{cadre(0.48)}">
{dessin(FOND_BAS, 30)}
  </g>
</svg>
""")
print("SVG ecrits")
