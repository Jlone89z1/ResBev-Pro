import React from 'react'
import {Button,cdf,pretty,saleMoney,usd} from './ui'

export function Receipt({invoice,onClose}) {
  return <section className={'panel wide invoice receipt '+(invoice.invoice.receipt_profile?.width==='58'?'receipt-narrow':'')}>
      <header className="panel-head"><h2>Ticket {invoice.invoice.site_id}-{invoice.invoice.number}</h2><div className="actions no-print"><Button onClick={()=>window.print()}>Imprimer / PDF</Button><Button onClick={onClose}>Fermer</Button></div></header>
      <p><strong>{invoice.invoice.receipt_profile?.name||invoice.invoice.establishment}</strong><br/>
        {invoice.invoice.receipt_profile?.address&&<>{invoice.invoice.receipt_profile.address}<br/></>}
        {invoice.invoice.receipt_profile?.phone&&<>{invoice.invoice.receipt_profile.phone}<br/></>}{invoice.invoice.issued_at}<br/>Commande #{invoice.invoice.order_id}
        {invoice.invoice.waiter_name&&<><br/>Service {invoice.invoice.waiter_name}</>}</p>
      <table className="ticket-lines"><thead><tr><th>Article</th><th>Qté</th><th>TTC</th></tr></thead><tbody>
        {invoice.lines.map((l,i)=>{
          const isCdf=l.unit_price_cdf!=null
          const unit=isCdf?l.unit_price_cdf:l.unit_price
          const money=isCdf?cdf:usd
          const total=l.line_total
          return <tr key={i}><td>{l.description}<small>{money(unit)} HT · TVA {l.tax_pct}%</small></td><td>{l.quantity}</td><td>{money(total)}</td></tr>
        })}
      </tbody></table>
      <div className="total"><span>Total TTC</span><strong>{saleMoney(invoice.invoice)}</strong></div>
      {invoice.invoice.channel&&<p>{pretty(invoice.invoice.channel)}</p>}
      {invoice.invoice.cdf_rate&&invoice.payments.some(l=>l.currency==='USD')&&<p>Taux appliqué · 1 USD = {cdf(invoice.invoice.cdf_rate)}</p>}
      <ul className="ticket-payments">{invoice.payments.map((l,i)=><li key={i}>{pretty(l.method)} <strong>{l.currency==='CDF'?cdf(l.amount):l.currency+' '+l.amount}</strong>{l.reference&&' · '+l.reference}</li>)}</ul>
      {invoice.invoice.receipt_profile?.footer&&<p>{invoice.invoice.receipt_profile.footer}</p>}
    </section>
}

