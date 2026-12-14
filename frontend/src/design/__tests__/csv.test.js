import {describe,expect,it} from 'vitest'
import {catalogRows,parseCsv} from '../csv'

describe('parseCsv',()=>{
  it('détecte le point-virgule et gère guillemets, BOM et CRLF',()=>{
    expect(parseCsv('﻿a;b\r\n"x;1";"dit ""bonjour"""\r\n')).toEqual([['a','b'],['x;1','dit "bonjour"']])
  })
  it('accepte la virgule et ignore les lignes vides',()=>{
    expect(parseCsv('a,b\n1,2\n\n')).toEqual([['a','b'],['1','2']])
  })
})

describe('catalogRows',()=>{
  it('associe les en-têtes français et signale les colonnes inconnues',()=>{
    const {rows,ignored}=catalogRows('Nom;Catégorie;Prix;Couleur\nPrimus;Bières;3 500;ambre\n')
    expect(rows).toEqual([{name:'Primus',category:'Bières',price_cdf:'3 500'}])
    expect(ignored).toEqual(['Couleur'])
  })
})
