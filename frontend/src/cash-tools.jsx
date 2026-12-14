import React,{useEffect,useState} from 'react'
import {Button,DataTable,Form,Panel,cdf,num,pretty,select,text,usd} from './ui'

export const denominations={CDF:[20000,10000,5000,1000,500,200,100,50],USD:[100,50,20,10,5,2,1],EUR:[200,100,50,20,10,5]}
const money=(currency,value)=>currency==='CDF'?cdf(value):currency==='USD'?usd(value):value+' '+currency

/** Clôture : comptage des espèces billet par billet, montants déclarés par mode de paiement, justification d'écart. */
export function CashClose({session,request,mutate,onReport}) {
  const [x,setX]=useState(null)
  const [counts,setCounts]=useState({})
  const [declared,setDeclared]=useState({})
  const [note,setNote]=useState('')
  const [busy,setBusy]=useState(false)
  useEffect(()=>{request('cash/report').then(setX).catch(()=>setX(null))},[session.id])
  if(!x) return <Panel title={'Caisse ouverte · #'+session.id}><p>Chargement du rapport X…</p></Panel>
  const counted=currency=>denominations[currency].reduce((t,d)=>t+d*Number(counts[currency]?.[d]||0),0)
  const cashGaps=x.balances.map(b=>({...b,counted:counted(b.currency),difference:Math.round((counted(b.currency)-Number(b.expected))*100)/100}))
  const methodGaps=x.methods.map(m=>{const key=m.method+'|'+m.currency;const value=declared[key]??m.expected;return {...m,key,declared:value,difference:Math.round((Number(value)-Number(m.expected))*100)/100}})
  const gap=[...cashGaps,...methodGaps].some(r=>r.difference!==0)
  async function close(){
    setBusy(true)
    try {
      const payload={action:'close',note,counts:Object.fromEntries(x.balances.map(b=>[b.currency,Object.fromEntries(denominations[b.currency].map(d=>[d,String(Number(counts[b.currency]?.[d]||0))]))])),
        declared:Object.fromEntries(methodGaps.map(m=>[m.key,String(m.declared)]))}
      const out=await mutate('cash',payload)
      onReport(await request('cash/report?id='+out.id))
    } finally {setBusy(false)}
  }
  return <Panel title={'Caisse ouverte · #'+session.id+' · journée du '+x.business_day} wide action={<Button onClick={()=>onReport(x)}>Rapport X</Button>}>
    <p>Comptez les billets de chaque devise. L’écart est calculé par devise et par mode de paiement ; un écart doit être justifié. Après la clôture, la caisse est verrouillée et le rapport Z est numéroté.</p>
    <div className="cash-count">{x.balances.map(b=><fieldset key={b.currency}><legend>{b.currency} · attendu {money(b.currency,b.expected)}</legend>
      {denominations[b.currency].map(d=><label key={d}><span>{d} ×</span><input className="form-control form-control-sm" type="number" min="0" step="1" inputMode="numeric"
        value={counts[b.currency]?.[d]??''} onChange={e=>setCounts({...counts,[b.currency]:{...counts[b.currency],[d]:e.target.value}})}/></label>)}
      <p>Compté : <strong>{money(b.currency,counted(b.currency))}</strong></p></fieldset>)}</div>
    {!!methodGaps.length&&<><h3>Autres modes de paiement</h3>{methodGaps.map(m=><label key={m.key}><span>{pretty(m.method)} · {m.currency} · attendu {money(m.currency,m.expected)}</span>
      <input className="form-control form-control-sm" type="number" step="0.01" value={m.declared} onChange={e=>setDeclared({...declared,[m.key]:e.target.value})}/></label>)}</>}
    <DataTable data={[...cashGaps.map(r=>({...r,method:'cash'})),...methodGaps]} columns={['method','currency','expected','counted','declared','difference']}/>
    <label><span>Justification {gap?'(obligatoire : écart constaté)':'(facultative)'}</span>
      <textarea className="form-control" rows={2} maxLength={255} value={note} onChange={e=>setNote(e.target.value)}/></label>
    <Button className="btn btn-primary primary" disabled={busy||(gap&&note.trim().length<5)} onClick={close}>Clôturer et éditer le Z</Button>
  </Panel>
}

/** Rapport X ou Z imprimable. */
export function CashReport({report,onClose}) {
  return <section className="panel wide invoice receipt cash-report">
    <header className="panel-head"><h2>{report.type==='Z'?'Rapport Z nº '+report.z_number:'Rapport X (provisoire)'}{report.reprint?' · duplicata':''}</h2>
      <div className="actions no-print"><Button onClick={()=>window.print()}>Imprimer / PDF</Button><Button onClick={onClose}>Fermer</Button></div></header>
    <p><strong>{report.establishment}</strong><br/>Session #{report.session_id} · {report.cashier}<br/>Journée commerciale du {report.business_day}<br/>
      Ouverte le {report.opened_at}{report.closed_at&&<> · clôturée le {report.closed_at}</>}<br/>Édité le {report.printed_at}</p>
    <p>Ventes : {report.sales.count} · {usd(report.sales.base)} · Remboursements : {report.refunds.count} · {usd(report.refunds.base)}</p>
    <h3>Espèces</h3><DataTable data={report.balances} columns={['currency','opening','expected','counted','difference']}/>
    {!!report.methods.length&&<><h3>Autres modes</h3><DataTable data={report.methods} columns={['method','currency','expected','declared','difference']}/></>}
    <h3>Détail des règlements</h3><DataTable data={report.payments.map(p=>({...p,kind:{payment:'Encaissement',change:'Monnaie rendue',refund:'Remboursement'}[p.kind]}))} columns={['kind','method','currency','count','amount']}/>
    {!!report.counts.length&&<><h3>Comptage par coupure</h3><DataTable data={report.counts} columns={['currency','denomination','qty','amount']}/></>}
    {report.note&&<p>Justification : {report.note}</p>}
    <p className="signatures">Caissier : ____________ &nbsp; Responsable : ____________</p>
  </section>
}

/** Remboursement d'une vente payée : motif, remise en stock, approbation d'un responsable par code PIN. */
export function RefundForm({order,can,mutate,onDone}) {
  const fields=[text('reason','Motif du remboursement (au moins 5 caractères)'),
    {...select('restock','Remettre les articles en stock',[['1','Oui (articles non consommés)'],['0','Non (produits consommés ou jetés)']]),value:'1'}]
  if(!can('cancel')) fields.push(text('approver_email','E-mail du responsable'),text('approver_pin','Code PIN du responsable',{type:'password',inputMode:'numeric',autoComplete:'off'}))
  return <div className="refund-form"><h3>Rembourser la vente nº {order.number} (commande {order.order_id})</h3>
    <p>La vente reste dans l’historique : un avoir numéroté est émis, les règlements sont rendus depuis votre caisse et les écritures sont contrepassées.</p>
    <Form fields={fields} button="Rembourser et émettre l’avoir" submit={async d=>{await mutate('orders/refund',{...d,id:order.order_id});onDone()}}>
      <Button onClick={onDone}>Fermer</Button></Form></div>
}
