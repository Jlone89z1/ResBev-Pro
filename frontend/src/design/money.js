// Montants : précision par devise, calculs en unités entières (jamais de float cumulé).
export const CURRENCIES = {CDF:{decimals:0,locale:'fr-CD'},USD:{decimals:2,locale:'fr-FR'}}

export function decimalsOf(currency) {
  return CURRENCIES[currency]?.decimals ?? 2
}

// Convertit une saisie utilisateur ("12 500,5", "12500.50") en chaîne décimale normalisée, ou null.
export function parseAmount(input,currency='CDF') {
  if(input===null||input===undefined)return null
  const text=String(input).replace(/[\s  ]/g,'').replace(',','.')
  if(text==='')return null
  if(!/^-?\d+(\.\d+)?$/.test(text))return null
  const decimals=decimalsOf(currency)
  const [whole,fraction='']=text.replace('-','').split('.')
  const negative=text.startsWith('-')
  // Arrondi demi-supérieur sur la chaîne, sans passer par un float.
  const kept=(fraction+'0'.repeat(decimals)).slice(0,decimals)
  const next=fraction.charAt(decimals)
  let units=BigInt((whole||'0')+kept)
  if(next&&Number(next)>=5)units+=1n
  return formatUnits(negative?-units:units,decimals)
}

function formatUnits(units,decimals) {
  const negative=units<0n
  const digits=(negative?-units:units).toString().padStart(decimals+1,'0')
  const whole=digits.slice(0,digits.length-decimals)
  const fraction=decimals?'.'+digits.slice(-decimals):''
  return (negative?'-':'')+whole+fraction
}

export function formatAmount(value,currency='CDF') {
  if(value===null||value===undefined||value==='')return ''
  const decimals=decimalsOf(currency)
  const {locale}=CURRENCIES[currency]??{locale:'fr-FR'}
  return new Intl.NumberFormat(locale,{style:'currency',currency,currencyDisplay:'code',
    minimumFractionDigits:decimals,maximumFractionDigits:decimals}).format(Number(value))
}
