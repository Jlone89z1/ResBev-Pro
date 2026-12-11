import {describe,expect,it} from 'vitest'
import {parseAmount,formatAmount} from '../money'
import {toBaseQuantity} from '../quantity'

describe('parseAmount',()=>{
  it('arrondit le CDF à l’unité',()=>{
    expect(parseAmount('12 500,5','CDF')).toBe('12501')
    expect(parseAmount('12500.4','CDF')).toBe('12500')
  })
  it('garde 2 décimales en USD sans erreur de flottant',()=>{
    expect(parseAmount('0,1','USD')).toBe('0.10')
    expect(parseAmount('10.005','USD')).toBe('10.01')
    expect(parseAmount('1234567890123.99','USD')).toBe('1234567890123.99')
  })
  it('refuse une saisie invalide',()=>{
    expect(parseAmount('12a','CDF')).toBeNull()
    expect(parseAmount('','CDF')).toBeNull()
    expect(parseAmount('1.2.3','USD')).toBeNull()
  })
  it('gère les négatifs (avoirs)',()=>{
    expect(parseAmount('-15,25','USD')).toBe('-15.25')
  })
  it('formate avec le code devise',()=>{
    expect(formatAmount('2.5','USD')).toContain('2,50')
    expect(formatAmount('2.5','USD')).toContain('USD')
  })
})

describe('toBaseQuantity',()=>{
  it('convertit 10 casiers de 24 en 240 bouteilles',()=>{
    expect(toBaseQuantity(10,24)).toBe(240)
  })
  it('évite les erreurs d’arrondi',()=>{
    expect(toBaseQuantity('0,1',3)).toBe(0.3)
  })
  it('refuse un facteur invalide',()=>{
    expect(toBaseQuantity(2,0)).toBeNull()
    expect(toBaseQuantity('x',24)).toBeNull()
  })
})
