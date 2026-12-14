import React,{useEffect,useState} from 'react'
import QRCode from 'qrcode'
import {Button,Form,cdf,pretty,saleMoney,text,usd} from './ui'

/** Adresse publique de vérification imprimée en QR sur le ticket et la facture. */
export const verifyUrl=code=>location.origin+location.pathname+'?verify='+encodeURIComponent(code)

function useQr(code,width) {
  const [qr,setQr]=useState('')
  useEffect(()=>{
    let live=true
    if(code)QRCode.toDataURL(verifyUrl(code),{width,margin:1}).then(url=>{if(live)setQr(url)}).catch(()=>setQr(''))
    return()=>{live=false}
  },[code,width])
  return qr
}

const paymentLabel=l=>l.kind==='change'?'Monnaie rendue':l.kind==='refund'?'Remboursement '+pretty(l.method):pretty(l.method)
const paymentAmount=l=>l.currency==='CDF'?cdf(l.amount):l.currency==='USD'?usd(l.amount):l.currency+' '+l.amount

/** Ticket de caisse 58 ou 80 mm selon le profil d'impression de l'établissement. */
export function Receipt({invoice,onClose,onBill}) {
  const [a4,setA4]=useState(false)
  const info=invoice.invoice
  const narrow=info.receipt_profile?.width==='58'
  const qr=useQr(info.verification_code,narrow?120:150)
  if(a4)return <InvoiceA4 invoice={invoice} onClose={()=>setA4(false)} onBill={onBill}/>
  return <section className={'panel wide invoice receipt '+(narrow?'receipt-narrow':'receipt-wide')}>
      <header className="panel-head"><h2>Ticket {info.display_number||info.site_id+'-'+info.number}</h2><div className="actions no-print">
        <Button onClick={()=>window.print()}>Imprimer / PDF</Button>
        {info.verification_code&&<Button onClick={()=>setA4(true)}>Facture A4</Button>}
        <Button onClick={onClose}>Fermer</Button></div></header>
      {info.order_status==='refunded'&&<p className="doc-stamp">Remboursé{invoice.credit_note&&<> · avoir AV-{info.site_id}-{String(invoice.credit_note.number).padStart(6,'0')}</>}</p>}
      <p><strong>{info.receipt_profile?.name||info.establishment}</strong><br/>
        {info.receipt_profile?.address&&<>{info.receipt_profile.address}<br/></>}
        {info.receipt_profile?.phone&&<>{info.receipt_profile.phone}<br/></>}
        {invoice.company?.nif&&<>NIF {invoice.company.nif}<br/></>}{info.issued_at}<br/>Commande #{info.order_id}
        {info.waiter_name&&<><br/>Service {info.waiter_name}</>}</p>
      <table className="ticket-lines"><thead><tr><th>Article</th><th>Qté</th><th>TTC</th></tr></thead><tbody>
        {invoice.lines.map((l,i)=>{
          const isCdf=l.unit_price_cdf!=null
          const money=isCdf?cdf:usd
          return <tr key={i}><td>{l.description}<small>{money(isCdf?l.unit_price_cdf:l.unit_price)} HT · TVA {l.tax_pct}%</small></td><td>{l.quantity}</td><td>{money(l.line_total)}</td></tr>
        })}
      </tbody></table>
      <div className="total"><span>Total TTC</span><strong>{saleMoney(info)}</strong></div>
      {invoice.breakdown&&invoice.breakdown.tax>0&&<p className="ticket-tax">dont TVA {info.total_cdf!=null?cdf(invoice.breakdown.tax):usd(invoice.breakdown.tax)}</p>}
      {info.channel&&<p>{pretty(info.channel)}</p>}
      {info.cdf_rate&&invoice.payments.some(l=>l.currency==='USD')&&<p>Taux appliqué · 1 USD = {cdf(info.cdf_rate)}</p>}
      <ul className="ticket-payments">{invoice.payments.map((l,i)=><li key={i}>{paymentLabel(l)} <strong>{paymentAmount(l)}</strong>{l.reference&&l.kind==='payment'&&' · '+l.reference}</li>)}</ul>
      {info.receipt_profile?.footer&&<p>{info.receipt_profile.footer}</p>}
      {qr&&<figure className="ticket-qr"><img src={qr} alt="QR de vérification du ticket"/><figcaption>Vérifier : {info.verification_code}</figcaption></figure>}
    </section>
}

const money=(info,value)=>info.total_cdf!=null?cdf(value):usd(value)

/** Facture A4 : mentions légales, client facturé, TVA ventilée par taux, paiements et QR de vérification. */
export function InvoiceA4({invoice,onClose,onBill}) {
  const info=invoice.invoice
  const company=invoice.company||{}
  const qr=useQr(info.verification_code,180)
  const [billing,setBilling]=useState(false)
  const legal=[company.rccm&&'RCCM '+company.rccm,company.id_nat&&'Id. nat. '+company.id_nat,company.nif&&'NIF '+company.nif].filter(Boolean)
  return <section className="panel wide invoice invoice-a4">
    <header className="panel-head no-print"><h2>Facture {info.display_number}</h2><div className="actions">
      <Button onClick={()=>window.print()}>Imprimer / PDF</Button>
      {onBill&&!info.bill_to_name&&info.order_status!=='refunded'&&<Button onClick={()=>setBilling(v=>!v)}>Renseigner le client</Button>}
      <Button onClick={onClose}>Retour au ticket</Button></div></header>
    {billing&&<div className="no-print"><p>Le client ne peut être renseigné qu’une fois : la facture est ensuite figée.</p>
      <Form button="Enregistrer le client" fields={[text('name','Nom ou raison sociale'),text('nif','NIF du client',{optional:true}),text('address','Adresse',{optional:true})]}
        submit={async d=>{await onBill({...d,order_id:info.order_id});setBilling(false)}}/></div>}
    <div className="a4-head">
      <div><strong className="a4-company">{company.legal_name||company.name||info.establishment}</strong>
        {company.address&&<p>{company.address}</p>}
        {(company.phone||company.email)&&<p>{[company.phone,company.email].filter(Boolean).join(' · ')}</p>}
        {legal.length>0&&<p>{legal.join(' · ')}</p>}
        <p>Établissement : {info.establishment}</p></div>
      <div className="a4-title"><h1>Facture</h1><p><strong>{info.display_number}</strong></p><p>Émise le {info.issued_at}</p><p>Commande #{info.order_id}</p>
        {info.order_status==='refunded'&&<p className="doc-stamp">Annulée par avoir AV-{info.site_id}-{String(invoice.credit_note?.number||0).padStart(6,'0')}</p>}</div>
    </div>
    <div className="a4-client"><span>Client</span>
      {info.bill_to_name?<><strong>{info.bill_to_name}</strong>{info.bill_to_nif&&<p>NIF {info.bill_to_nif}</p>}{info.bill_to_address&&<p>{info.bill_to_address}</p>}</>:<p>Client comptoir</p>}</div>
    <table className="a4-lines"><thead><tr><th>Désignation</th><th>Qté</th><th>PU HT</th><th>TVA</th><th>Total TTC</th></tr></thead><tbody>
      {invoice.lines.map((l,i)=><tr key={i}><td>{l.description}</td><td>{l.quantity}</td><td>{money(info,l.unit_price_cdf??l.unit_price)}</td><td>{l.tax_pct} %</td><td>{money(info,l.line_total)}</td></tr>)}
    </tbody></table>
    <div className="a4-foot">
      <table className="a4-tax"><thead><tr><th>Taux</th><th>Base HT</th><th>TVA</th><th>TTC</th></tr></thead><tbody>
        {invoice.breakdown?.rates.map(r=><tr key={r.rate}><td>{r.rate} %</td><td>{money(info,r.net)}</td><td>{money(info,r.tax)}</td><td>{money(info,r.gross)}</td></tr>)}
      </tbody><tfoot><tr><th>Total</th><th>{money(info,invoice.breakdown?.net||0)}</th><th>{money(info,invoice.breakdown?.tax||0)}</th><th>{saleMoney(info)}</th></tr></tfoot></table>
      <div><p><strong>Paiements</strong></p><ul className="ticket-payments">{invoice.payments.map((l,i)=><li key={i}>{paymentLabel(l)} <strong>{paymentAmount(l)}</strong></li>)}</ul>
        {info.cdf_rate&&<p>Taux de la vente · 1 USD = {cdf(info.cdf_rate)}</p>}</div>
    </div>
    {qr&&<figure className="a4-qr"><img src={qr} alt="QR de vérification de la facture"/><figcaption>Authenticité : scannez ce QR ou saisissez le code {info.verification_code}.</figcaption></figure>}
    {info.receipt_profile?.footer&&<p className="a4-note">{info.receipt_profile.footer}</p>}
  </section>
}
