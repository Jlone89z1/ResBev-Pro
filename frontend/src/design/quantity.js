// Conversion d'une quantité saisie dans une unité de vente vers l'unité de base du produit.
// factor = nombre d'unités de base contenues dans l'unité choisie (ex. casier = 24 bouteilles).
export function toBaseQuantity(quantity,factor) {
  const q=Number(String(quantity).replace(',','.'))
  const f=Number(factor)
  if(!Number.isFinite(q)||!Number.isFinite(f)||f<=0)return null
  // Arrondi à 6 décimales pour éviter 0.1*3 = 0.30000000000000004.
  return Math.round(q*f*1e6)/1e6
}
