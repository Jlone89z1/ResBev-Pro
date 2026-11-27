import {ErrorToast} from './lib/ResBevLayout'
import React,{useEffect,useRef} from 'react'
import {Button,Switch,cdf,usd} from './ui'

export function Payment({total,rate,payment,setPayment,currency,setCurrency,received,setReceived,confirmed,setConfirmed,pending,reachable,error,onClose}) {
  const dialog=useRef(null)
  const mobile=['mpesa','airtel','orange'].includes(payment)
  const cash=payment==='cash'
  const money=currency==='USD'?usd:cdf
  const due=currency==='USD'?Math.round(total/rate*100)/100:Math.round(total*100)/100
  const validAmount=/^\d+(?:[.,]\d{0,2})?$/.test(received)
  const receivedValue=validAmount?Number(received.replace(',','.')):0
  const change=Math.round((receivedValue-due)*100)/100
  function enterKey(key) {
    if(key==='⌫') {
      setReceived(received.slice(0,-1))
      return
    }
    const digits=received||'0'
    const next=key==='.'?digits+'.':digits==='0'?String(Number(key)):digits+key
    if(/^\d{1,12}(?:[.,]\d{0,2})?$/.test(next))setReceived(next)
  }
  useEffect(()=>{
    const node=dialog.current
    const previous=document.activeElement
    node.showModal()
    return()=>{node.close();previous?.focus()}
  },[])
  const select=(method,devise)=>{
    setPayment(method)
    setCurrency(devise)
    setReceived('')
    setConfirmed(false)
  }
  return <dialog ref={dialog} className="counter-payment" aria-labelledby="payment-title" onCancel={e=>{e.preventDefault();if(!pending)onClose()}}>
    <header>
      <h2 id="payment-title">Encaissement {cash?'en espèces '+currency:mobile?'Mobile Money':''}</h2>
      <span>Montant dû</span><strong>{money(due)}</strong>
      {currency==='USD'&&<small>{cdf(total)} · 1 USD = {cdf(rate)}</small>}
    </header>
    <div className="counter-payment-body">
      {pending?<p role="status">Enregistrement à confirmer. Vérifiez la tentative avant de reprendre la vente.</p>:<>
        <div className="tabs">
          <Button type="button" aria-pressed={cash&&currency==='CDF'} onClick={()=>select('cash','CDF')}>Espèces CDF</Button>
          <Button type="button" disabled={!rate||Math.round(total/rate*100)<1} aria-pressed={cash&&currency==='USD'} onClick={()=>select('cash','USD')}>Espèces USD</Button>
          <Button type="button" aria-pressed={mobile} onClick={()=>select('mpesa','CDF')}>Mobile Money</Button>
          <Button type="button" aria-pressed={payment==='card'} onClick={()=>select('card','CDF')}>Carte</Button>
          <Button type="button" aria-pressed={payment==='credit'} onClick={()=>select('credit','CDF')}>Crédit client</Button>
        </div>
        {cash?<div className="counter-payment-grid">
          <div>
            <label>Montant reçu ({currency})<input className="form-control form-control-sm" autoFocus type="text" inputMode="decimal" maxLength={15} value={received} onChange={e=>setReceived(e.target.value)}/></label>
            <div className="counter-shortcuts">{(currency==='USD'?[10,20,50]:[10000,20000,50000]).map(value=><Button key={value} type="button" onClick={()=>setReceived(String(value))}>{money(value)}</Button>)}</div>
            <Button type="button" onClick={()=>setReceived(String(due))}>Montant exact</Button>
            <p className="counter-change" aria-live="polite">{change<0?'Montant manquant':'Monnaie à rendre'}<strong>{money(Math.abs(change))}</strong></p>
          </div>
          <div className="counter-keypad">{['1','2','3','4','5','6','7','8','9',currency==='USD'?'.':'00','0','⌫'].map(key=><Button type="button" key={key} aria-label={key==='⌫'?'Effacer le dernier chiffre':undefined} onClick={()=>enterKey(key)}>{key}</Button>)}</div>
        </div>:<>
          {mobile&&<label>Opérateur<select className="form-control form-control-sm" value={payment} onChange={e=>{setPayment(e.target.value);setConfirmed(false)}}><option value="mpesa">M-Pesa</option><option value="airtel">Airtel Money</option><option value="orange">Orange Money</option></select></label>}
          {payment!=='credit'&&<label>Saisir la référence du paiement<input className="form-control form-control-sm" name="reference" required maxLength={100} onChange={()=>setConfirmed(false)}/></label>}
          {mobile&&<Switch label="J’ai vérifié la réception du paiement" checked={confirmed} onChange={setConfirmed}/>}
        </>}
      </>}
      {error&&<ErrorToast message={error}/>}
      <p className="counter-saving" role="status">Enregistrement en cours…</p>
      <footer>
        {!pending&&<Button type="button" onClick={onClose}>Retour au panier</Button>}
        <Button className="primary counter-primary" type="submit" name="operation" value="checkout" disabled={!reachable||(!pending&&((cash&&(!validAmount||change<0))||(mobile&&!confirmed)))}>
          {pending?'Vérifier l’enregistrement':'Valider l’encaissement'}
        </Button>
      </footer>
    </div>
  </dialog>
}
