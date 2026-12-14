// Lecture CSV tolérante (Excel FR « ; » ou « , », guillemets, BOM, fins de ligne Windows).
export function parseCsv(text) {
  const source=String(text??'').replace(/^﻿/,'')
  const firstLine=source.split(/\r?\n/,1)[0]??''
  const separator=(firstLine.match(/;/g)?.length??0)>=(firstLine.match(/,/g)?.length??0)?';':','
  const rows=[]
  let row=[],cell='',quoted=false
  for(let i=0;i<source.length;i++){
    const char=source[i]
    if(quoted){
      if(char==='"'&&source[i+1]==='"'){cell+='"';i++}
      else if(char==='"')quoted=false
      else cell+=char
    } else if(char==='"'&&cell==='')quoted=true
    else if(char===separator){row.push(cell);cell=''}
    else if(char==='\n'||char==='\r'){
      if(char==='\r'&&source[i+1]==='\n')i++
      row.push(cell);rows.push(row);row=[];cell=''
    } else cell+=char
  }
  if(cell!==''||row.length){row.push(cell);rows.push(row)}
  return rows.filter(r=>r.some(value=>value.trim()!==''))
}

const aliases={
  name:['name','nom','article','designation','désignation','libelle','libellé'],
  category:['category','categorie','catégorie','famille'],
  brand:['brand','marque'],
  base_unit:['base_unit','unite','unité','unite_de_stock','unité_de_stock'],
  station:['station','poste'],
  sku:['sku','code','code_interne','reference','référence'],
  supplier_barcode:['supplier_barcode','code_barres','code-barres','codebarre','ean','gtin'],
  min_stock:['min_stock','stock_min','stock_minimum'],
  price_cdf:['price_cdf','prix','prix_cdf','prix_ht_cdf'],
  format:['format','format_de_vente'],
  tax_pct:['tax_pct','tva','tva_pct'],
  description:['description'],
}
const key=value=>String(value).trim().toLowerCase().normalize('NFC').replace(/\s+/g,'_')

/** Transforme un CSV avec en-tête en lignes d'import ; renvoie aussi les colonnes ignorées. */
export function catalogRows(text) {
  const [header=[],...body]=parseCsv(text)
  const mapping=header.map(title=>Object.entries(aliases).find(([,names])=>names.includes(key(title)))?.[0]??null)
  const ignored=header.filter((_,i)=>!mapping[i])
  const rows=body.map(cells=>Object.fromEntries(mapping.map((field,i)=>[field,(cells[i]??'').trim()]).filter(([field])=>field)))
  return {rows,ignored,recognized:mapping.filter(Boolean)}
}

export const catalogTemplate='nom;categorie;marque;unite;poste;code_barres;stock_min;prix_cdf;format;tva\nPrimus 72 cl;Bières;Bralima;bouteille;bar;6001234567890;24;3500;Bouteille;16\n'
