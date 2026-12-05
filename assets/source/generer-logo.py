import os

OUT = os.path.dirname(os.path.abspath(__file__))

# Style commun des applis Pipsily : fond bleu nuit, contour néon
# cyan → violet qui brille, symbole blanc au centre.
CYAN, VIOLET = "#3FD6FF", "#8C5BFF"
FOND_HAUT, FOND_BAS = "#141A3A", "#05070F"

# La bulle de parole de l'ancien logo, gardée pour la continuité.
X0, Y0, X1, Y1, R = 120, 150, 904, 752, 210
BULLE = (
    f"M {X0+R},{Y0} L {X1-R},{Y0} A {R},{R} 0 0 1 {X1},{Y0+R} "
    f"L {X1},{Y1-R} A {R},{R} 0 0 1 {X1-R},{Y1} "
    f"L 470,{Y1} C 466,846 414,916 300,948 C 352,872 362,812 358,{Y1} "
    f"L {X0+R},{Y1} A {R},{R} 0 0 1 {X0},{Y1-R} "
    f"L {X0},{Y0+R} A {R},{R} 0 0 1 {X0+R},{Y0} Z"
)
# Deux flèches opposées : une langue part, l'autre revient.
FLECHES = ("M 320,370 L 690,370 M 600,290 L 690,370 L 600,450 "
           "M 704,540 L 334,540 M 424,460 L 334,540 L 424,620")

DEFS = f"""  <defs>
    <linearGradient id="gFond" x1="0" y1="0" x2="0.3" y2="1">
      <stop offset="0" stop-color="{FOND_HAUT}"/><stop offset="1" stop-color="{FOND_BAS}"/>
    </linearGradient>
    <linearGradient id="gNeon" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="{CYAN}"/><stop offset="1" stop-color="{VIOLET}"/>
    </linearGradient>
    <radialGradient id="gHalo" cx="0.5" cy="0.45" r="0.6">
      <stop offset="0" stop-color="{VIOLET}" stop-opacity="0.22"/>
      <stop offset="1" stop-color="{VIOLET}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="gFace" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#26307A"/><stop offset="1" stop-color="#0B1030"/>
    </linearGradient>
    <linearGradient id="gReflet" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.38"/><stop offset="0.45" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="gBlanc" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#BFD8FF"/>
    </linearGradient>
    <radialGradient id="gBombe" cx="0.3" cy="0.2" r="0.95">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.22"/>
      <stop offset="0.55" stop-color="#FFFFFF" stop-opacity="0"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0.55"/>
    </radialGradient>
    <filter id="fFlou" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="22"/>
    </filter>
  </defs>"""

# Relief 3D appuyé : la bulle et les flèches sont « extrudées » par
# couches empilées (tranche épaisse qui s'éclaircit vers le haut),
# avec ombre portée, face bombée et reflet brillant.
EP, EPF = 150, 50                     # épaisseur de la bulle, des flèches
def tranche(d, ep, n, c0, c1, attrs):
    couches = []
    for i in range(n, 0, -1):
        t = i / n
        c = "#" + "".join(f"{round(int(c0[j:j+2],16)*t + int(c1[j:j+2],16)*(1-t)):02X}" for j in (1, 3, 5))
        couches.append(f'    <path d="{d}" {attrs.format(c=c)} transform="translate({ep*t*0.3:.1f},{ep*t:.1f})"/>')
    return "\n".join(couches)

TRAIT = 'fill="none" stroke="{c}" stroke-width="56" stroke-linecap="round" stroke-linejoin="round"'
DESSIN = "\n".join([
    f'    <path d="{BULLE}" fill="#000" opacity="0.7" transform="translate({EP*0.3+20:.0f},{EP+50})" filter="url(#fFlou)"/>',
    tranche(BULLE, EP, 30, "#1A0B45", "#5B34D6", 'fill="{c}" stroke="{c}" stroke-width="40" stroke-linejoin="round"'),
    f'    <path d="{BULLE}" fill="none" stroke="url(#gNeon)" stroke-width="70" filter="url(#fFlou)"/>',
    f'    <path d="{BULLE}" fill="url(#gFace)"/>',
    f'    <path d="{BULLE}" fill="url(#gBombe)"/>',
    f'    <path d="{BULLE}" fill="url(#gReflet)"/>',
    f'    <path d="{BULLE}" fill="none" stroke="url(#gNeon)" stroke-width="40" stroke-linejoin="round"/>',
    f'    <path d="M 300,200 L 724,200" stroke="#FFFFFF" stroke-opacity="0.45" stroke-width="18" stroke-linecap="round"/>',
    f'    <path d="{FLECHES}" fill="none" stroke="#000" stroke-opacity="0.55" stroke-width="60" stroke-linecap="round" stroke-linejoin="round" transform="translate({EPF*0.3+8:.0f},{EPF+20})" filter="url(#fFlou)"/>',
    tranche(FLECHES, EPF, 14, "#3A4A8C", "#9FB4E8", TRAIT),
    f'    <path d="{FLECHES}" fill="none" stroke="#B9E9FF" stroke-width="80" stroke-linecap="round" stroke-linejoin="round" filter="url(#fFlou)" opacity="0.45"/>',
    f'    <path d="{FLECHES}" {TRAIT.format(c="url(#gBlanc)")}/>',
])

def cadre(occupation):
    """Le dessin occupe `occupation` du canvas, centré sur son étendue réelle."""
    x0, y0, x1, y1 = X0, Y0, X1 + EP*0.3, 948 + EP   # pointe de la queue + tranche 3D
    k = 1024 * occupation / max(x1 - x0, y1 - y0)
    return f"translate({512 - k*(x0+x1)/2:.1f},{512 - k*(y0+y1)/2:.1f}) scale({k:.4f})"

def svg(nom, occupation, fond):
    open(f"{OUT}/{nom}", "w", encoding="utf-8").write(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">\n{DEFS}\n'
        + ('  <rect width="1024" height="1024" fill="url(#gFond)"/>\n'
           '  <rect width="1024" height="1024" fill="url(#gHalo)"/>\n' if fond else "")
        + f'  <g transform="{cadre(occupation)}">\n{DESSIN}\n  </g>\n</svg>\n')

svg("icon.svg", 0.70, True)
svg("adaptive-foreground.svg", 0.52, False)
svg("splash.svg", 0.48, False)
print("SVG ecrits")
