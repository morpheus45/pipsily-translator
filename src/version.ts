/**
 * Une version publiée est-elle plus récente que celle installée ?
 *
 * L'étiquette d'une publication est « v » suivi du numéro de compilation
 * (« v17 »). Tout ce qui n'a pas cette forme est ignoré : mieux vaut ne
 * rien proposer que proposer une mise à jour qui n'en est pas une.
 */
export function plusRecente(etiquette: unknown, installee: number): boolean {
  const n = typeof etiquette === "string" && /^v\d+$/.test(etiquette) ? Number(etiquette.slice(1)) : NaN;
  return n > installee;
}
