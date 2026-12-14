import {ErrorToast} from './lib/ResBevLayout'
import React,{useEffect,useState} from 'react'
import {Receipt} from './receipt'
import {Button,DataTable,Form,Grid,Panel,Switch,date,isoDay,num,options,pretty,select,text,usd,cdf,saleMoney} from './ui'
import {CashClose,CashReport,RefundForm} from './cash-tools'

const paymentMethods=[['cash','Espèces'],['card','Carte'],['mpesa','M-Pesa'],['airtel','Airtel Money'],['orange','Orange Money'],['transfer','Virement'],['credit','Crédit client'],['cheque','Chèque'],['gift','Bon cadeau']]
const currencies=[['USD','USD'],['CDF','CDF'],['EUR','EUR']]
export function Cash({data,mutate,request,can,route}) {
  const requestedOrder=new URLSearchParams(route?.split('?')[1]).get('order')
  const [order,setOrder]=useState('')
  useEffect(()=>{
    if(!requestedOrder)return
    setOrder(data.orders.some(row=>String(row.id)===requestedOrder)?requestedOrder:'')
    setLines([])
  },[requestedOrder])
  const [lines,setLines]=useState([])
  const [invoice,setInvoice]=useState(null)
  const [autoPrint,setAutoPrint]=useState(Boolean(Number(data.ticket.auto_print)))
  const [printNow,setPrintNow]=useState(false)
  const [error,setError]=useState('')
  const [report,setReport]=useState(null)
  const [refund,setRefund]=useState(null)
  const session=data.sessions.find(r=>!r.closed_at)
  const selected=data.orders.find(r=>String(r.id)===order)
  const native=selected?.total_cdf!=null
  const total=native?lines.reduce((v,l)=>v+Math.round((l.currency==='USD'?l.amount*Number(selected.cdf_rate):l.amount)*100),0)/100:lines.reduce((v,l)=>v+Math.round(l.amount/(l.currency==='USD'?1:Number(data.rates.find(r=>r.currency===l.currency)?.rate))*100)/100,0)
  useEffect(()=>{
    if(!invoice||!printNow)return
    const timer=setTimeout(()=>{window.print();setPrintNow(false)},100)
    return()=>clearTimeout(timer)
  },[invoice,printNow])
  async function view(id,print=false) {
    try {setInvoice(await request('invoice?id='+id));setPrintNow(print);setError('')}
    catch(e){setError(e.message)}
  }
  return <Grid>
    {session?<CashClose session={session} request={request} mutate={mutate} onReport={setReport}/>
    :<Panel title="Ouverture de caisse">
      <Form key="open" fields={currencies.map(([code])=>num(code.toLowerCase(),'Fond de caisse '+code,0))}
        button="Ouvrir la caisse" submit={d=>mutate('cash',{...d,action:'open'})}/>
    </Panel>}
    {can('reports')&&<Panel title="Taux de change en vigueur">
      <Form fields={[select('currency','Devise',currencies.slice(1)),num('rate','Unités pour 1 USD','',0.000001,0.000001),{...date('day','Applicable à partir du'),value:isoDay()}]}
        button="Enregistrer le taux" submit={d=>mutate('rates',d)}/>
      <p className="small">Le dernier taux applicable reste en vigueur jusqu’à son remplacement.</p>
      <DataTable data={data.rates} columns={['currency','rate','day']}/>
      <details><summary>Historique des taux</summary><DataTable data={data.rate_history??[]} columns={['currency','rate','day']}/></details>
    </Panel>}
    <Panel title="Encaissement mixte" wide>
      {!session?<p className="empty">Ouvrez une caisse pour encaisser.</p>:<>
        <label><span>Commande à encaisser</span><select className="form-control form-control-sm" value={order} onChange={e=>{setOrder(e.target.value);setLines([])}}><option value="">Sélectionner</option>
          {data.orders.map(o=><option key={o.id} value={o.id}>#{o.id} · {saleMoney(o)}</option>)}</select></label>
        {selected&&<>
          <Form key={order} button="Ajouter un règlement" fields={[select('method','Mode de paiement',paymentMethods),...(!native?[{...select('currency','Devise',currencies),value:'USD'}]:[{...select('currency','Devise',[['CDF','CDF'],['USD','USD au taux de la vente']]),value:'CDF'}]),
            num('amount','Montant',native?selected.total_cdf:selected.total),text('reference','Référence de transaction',{optional:true})]}
            submit={d=>{if(!native&&d.currency!=='USD'&&!data.rates.some(r=>r.currency===d.currency))throw new Error('Aucun taux applicable pour '+d.currency);setLines([...lines,d])}}/>
          {!!lines.length&&<><DataTable data={lines.map((l,i)=>({...l,i,method:pretty(l.method)}))} columns={['method','currency','amount','reference']}
            actions={r=><Button onClick={()=>setLines(lines.filter((_,i)=>i!==r.i))}>Retirer</Button>}/>
            <div className="total"><span>Versé / dû</span><strong>{native?cdf(total):usd(total)} / {saleMoney(selected)}</strong></div>
            {native&&lines.some(l=>l.currency==='USD')&&<p className="small">Taux figé de la vente : 1 USD = {cdf(selected.cdf_rate)}.</p>}
            {native&&total>Number(selected.total_cdf)&&<p className="small"><strong>Monnaie à rendre : {cdf(total-Number(selected.total_cdf))}</strong> (en francs, espèces).</p>}
            <Switch label="Imprimer le ticket après encaissement" checked={autoPrint} onChange={setAutoPrint}/>
            <Form fields={[]} button="Encaisser et émettre le ticket" submit={async()=>{await mutate('payments',{order_id:order,lines});setLines([]);setOrder('');await view(order,autoPrint)}}/></>}
        </>}
      </>}
    </Panel>
    <Panel title="Recouvrement des crédits clients" wide>
      {session&&<Form fields={[select('customer_id','Client débiteur',options(data.debtors,r=>r.name+' · '+usd(r.balance))),select('method','Mode de règlement',paymentMethods.filter(([m])=>m!=='credit'&&m!=='gift')),
        {...select('currency','Devise',currencies),value:'CDF'},num('amount','Montant'),text('reference','Référence',{optional:true})]} submit={d=>mutate('credit/settle',d)}/>}
      <DataTable data={data.credit_receipts} columns={['name','currency','amount','base_amount','reference','created_at']}/>
    </Panel>
    <Panel title="Rapport de clôture et caisse" wide><h3>Encaissements par service</h3><DataTable data={data.payment_summary??[]} columns={['session_id','currency','method','amount']}/><h3>Comptage des espèces</h3><DataTable data={data.balances} columns={['session_id','currency','opening','expected','counted','difference']}/></Panel>
    <Panel title="Tickets de caisse" wide><DataTable data={data.invoices.map(r=>({...r,total_sale:saleMoney(r)}))} columns={['number','order_id','total_sale','status','issued_at']} actions={r=><><Button onClick={()=>view(r.order_id)}>Ouvrir / réimprimer</Button>
      {session&&r.status==='paid'&&<Button onClick={()=>setRefund(r)}>Rembourser</Button>}</>}/>
      {refund&&<RefundForm order={refund} can={can} mutate={mutate} onDone={()=>setRefund(null)}/>}</Panel>
    <Panel title="Sessions de caisse" wide><DataTable data={data.sessions.map(r=>({...r,z:r.z_number?'Z-'+r.z_number:'—'}))} columns={['id','business_day','opened_at','closed_at','z','closing_note']}
      actions={r=><Button onClick={async()=>{try{setReport(await request('cash/report?id='+r.id))}catch(e){setError(e.message)}}}>{r.closed_at?'Rapport Z':'Rapport X'}</Button>}/></Panel>
    {report&&<CashReport report={report} onClose={()=>setReport(null)}/>}
    {error&&<ErrorToast message={error}/>}
    {invoice&&<Receipt invoice={invoice} onClose={()=>setInvoice(null)}
      onBill={can('cash')?async d=>{await mutate('invoices/billing',d);setInvoice(await request('invoice?id='+d.order_id))}:null}/>}
  </Grid>
}

