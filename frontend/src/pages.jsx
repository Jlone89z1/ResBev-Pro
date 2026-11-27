import {ErrorToast} from './lib/ResBevLayout'
import {notify,requestConfirmation} from './lib/notify'
import React,{useEffect,useRef,useState} from 'react'
import {Payment} from './pos-payment'
import QRCode from 'qrcode'
import {Articles} from './articles'
import {locationKinds} from './operations'
import {DataTable,Field,Form,Grid,Panel,Summary,Switch,date,isoDay,num,options,pretty,save,select,text,usd,cdf,saleMoney,downloadCsv} from './ui'
const stations=[['bar','Bar'],['kitchen','Cuisine']]
const states=[['open','Ouvert'],['progress','En cours'],['closed','Clôturé']]
const operationKinds=[['delivery','Livraison'],['event','Événement / traiteur'],['equipment','Maintenance'],['message','Communication interne'],
  ['returnable','Consignes'],['supplier_invoice','Facture fournisseur'],['supplier_payment','Paiement fournisseur'],
  ['attendance','Pointage'],['waste','Gaspillage'],['open_bottle','Bouteille ouverte'],['review','Avis client']]
const branches=[['table','Sur place'],['counter','Comptoir'],['takeout','À emporter'],['delivery','Livraison']]
const yesNo=[['0','Non'],['1','Oui']]

const views = {
  customers:[text('name','Nom'),text('phone','Téléphone',{optional:true}),num('credit_limit','Plafond crédit USD',0)],
  dining_tables:[text('room','Salle',{value:'Salle principale'}),text('name','Nom de la table'),num('seats','Places',4,1,1)],
  suppliers:[text('name','Nom'),text('contact','Coordonnées',{optional:true}),num('lead_days','Délai (jours)',3,1,1)],
  expenses:[text('label','Libellé'),text('category','Catégorie'),num('amount','Montant USD'),{...date('incurred_on','Date'),value:isoDay()}],
  employees:[text('name','Nom'),text('position','Poste'),text('contract','Contrat')],
  operations:[select('kind','Type',operationKinds),text('label','Libellé'),text('detail','Détails'),select('status','Statut',states),date('due_on','Échéance',true)],
}
function Records({title,table,data,columns,mutate,fields=views[table],sections,wide=false}) {
  const [editing,setEditing]=useState(null)
  return <Panel title={title} wide={wide}>
    <Form key={editing?.id||'new'} fields={fields} sections={sections} initial={editing||{}} button={editing?'Mettre à jour':'Ajouter'}
      submit={async data=>{await save(mutate,table,editing?.id)(data);setEditing(null)}}>
      {editing&&<button className="secondary" type="button" onClick={()=>setEditing(null)}>Annuler la modification</button>}
    </Form>
    <DataTable data={data} columns={columns} actions={row=><button type="button" onClick={()=>setEditing(row)}><i className="fa-solid fa-pen me-1" aria-hidden="true"/>Modifier</button>}/>
  </Panel>
}
function SalesChart({daily}) {
  const [active,setActive]=useState('')
  const latest=daily.at(-1)?.day
  const focus=daily.find(row=>row.day===active) || daily.at(-1)
  const peak=Math.max(1,...daily.map(row=>Number(row.total_cdf)))
  if (!latest) return <p className="empty">Les ventes s’afficheront après le premier encaissement.</p>
  return <>
    <div className="chart-value" aria-live="polite"><strong>{cdf(focus.total_cdf)}</strong><span>{focus.day}</span></div>
    <div className="sales-chart" aria-label="Ventes en CDF par jour">
      {daily.map(row=><button type="button" key={row.day} onClick={()=>setActive(row.day)}
        aria-pressed={focus.day===row.day} aria-label={row.day+' · '+cdf(row.total_cdf)}>
        <span className="plot-track"><span style={{height:Math.max(2,Number(row.total_cdf)/peak*100)+'%'}}/></span>
        <time dateTime={row.day}>{row.day.slice(8)}/{row.day.slice(5,7)}</time>
      </button>)}
    </div>
  </>
}

export function Dashboard({data,can}) {
  const shortcuts=[['pos','Point de vente'],['cash','Caisse'],['stock','Stocks'],['reports','Rapports']]
    .filter(([page])=>can(page))
  return <>
    {shortcuts.length>0&&<div className="dashboard-links" aria-label="Raccourcis">
      {shortcuts.map(([page,label])=><a key={page} href={'#'+page}>{label}<span aria-hidden="true">↗</span></a>)}
    </div>}
    {data.totals&&<>
      <div className="metrics">
        <Summary label="Ventes du jour" value={cdf(data.totals.today_cdf)} caption="Tickets libellés en CDF"/>
        <Summary label="Ventes sur 7 jours" value={cdf(data.totals.week_cdf)} caption="Jour courant inclus"/>
        <Summary label="Ventes du mois" value={cdf(data.totals.month_cdf)} caption="Depuis le début du mois"/>
        <Summary label="Stocks sous le seuil" value={data.alerts.length} caption="Produits par dépôt"/>
      </div>
      <Grid><Panel title="Ventes des 7 derniers jours" wide><SalesChart daily={data.daily}/></Panel>
      <Panel title="Alertes de stock"><DataTable data={data.alerts} columns={['name','warehouse','qty','min_stock']}/></Panel>
      <Panel title="Lots à surveiller · 30 jours"><DataTable data={data.expiring} columns={['name','lot','qty','expires_on']}/></Panel></Grid>
    </>}
  </>
}
export function Catalog({data,mutate,can}) {
  const products=options(data.products)
  const offers=options(data.offers,r=>r.name+' · '+r.label)
  return <Grid>
    <Articles products={data.products} offers={data.offers} stock={data.catalog_stock} mutate={mutate} can={can}/>
    <Records title="Formats et tarifs du site" table="offers" data={data.offers} columns={['name','label','factor','current_price_cdf','tax_pct','active']} mutate={mutate}
      sections={[
        {title:'Conditionnement',fields:[select('product_id','Produit',products),text('label','Nom du format'),num('factor','Unités par format',1,'0.001',0.001)]},
        {title:'Tarification',fields:[num('price_cdf','Prix HT (CDF)','',0.01,0.01),num('tax_pct','TVA (%)',0),{...select('active','Vendu sur le site',yesNo),value:'1'}]},
      ]}/>
    <Panel title="Fiches techniques">
      <Form sections={[
        {title:'Produit préparé',fields:[select('product_id','Plat ou cocktail',products)]},
        {title:'Composition',help:'Saisissez 0 pour retirer cet ingrédient de la recette.',fields:[
          select('ingredient_id','Ingrédient',products),num('qty','Quantité par portion','',0.001)
        ]},
      ]} submit={d=>mutate('recipe',d)}/>
      <DataTable data={data.recipes} columns={['product','ingredient','quantity']}/>
    </Panel>
    <Panel title="Promotions programmées" wide>
      <Form sections={[
        {title:'Offre',fields:[select('offer_id','Format',offers),num('price_cdf','Prix promotionnel HT (CDF)','',0.01,0.01)]},
        {title:'Période',fields:[date('starts_at','Début',false,true),date('ends_at','Fin',false,true)]},
      ]} submit={d=>mutate('promotion',d)}/>
      <DataTable data={data.promotions} columns={['name','label','price_cdf','starts_at','ends_at']}/>
    </Panel>
  </Grid>
}
export function Stock({data,mutate,can}) {
  const [mode,setMode]=useState('receipt')
  const warehouses=options(data.warehouses)
  const productOptions=options(data.products,r=>r.name+' · '+r.base_unit)
  const fieldSet=[select('warehouse_id','Dépôt',warehouses),select('product_id','Produit',productOptions),num('qty',mode==='count'?'Quantité comptée':'Quantité en unité de stock','',0.001),text('reference','Référence / motif')]
  if(mode==='receipt') fieldSet.push(num('cost','Coût par unité USD'),text('lot','N° de lot',{optional:true}),date('expires_on','Péremption',true))
  if(mode==='transfer') fieldSet.push(select('target_id','Dépôt destinataire',warehouses))
  const modes=[['receipt','Entrée'],['loss','Perte'],['transfer','Transfert'],['count','Inventaire'],['return','Retour fournisseur'],['internal','Usage interne']]
  return <Grid>
    <Panel title="Mouvement de stock" wide>
      <div className="tabs">{modes.map(([k,label])=><button type="button" key={k} className={k===mode?'active':''} onClick={()=>setMode(k)}>{label}</button>)}</div>
      <Form key={mode} fields={fieldSet} submit={d=>mutate('stock/movements',{...d,type:mode})}/>
    </Panel>
    <Records title="Dépôts" table="warehouses" fields={[text('name','Nom de l’emplacement'),{...select('kind','Type',locationKinds),value:'depot'}]} data={data.warehouses} columns={['name','kind']} mutate={mutate}/>
    <Panel title="Stocks par dépôt" action={<a href="#product-history">Suivi par produit</a>}><DataTable data={data.levels} columns={['warehouse','name','qty','base_unit','unit_cost']}/></Panel>
    <Panel title="Inventaires à valider" wide><DataTable data={data.counts} columns={['id','warehouse','name','counted','status']}
      actions={can('stock.validate')?r=>r.status==='pending'&&<button onClick={async()=>{const out=await mutate('stock/validate',{id:r.id}); if(out.status==='stale') notify.warning('Le stock a changé. Recomptez le produit.')}}>Valider</button>:null}/></Panel>
    <Panel title="Lots disponibles" wide><DataTable data={data.batches} columns={['warehouse','name','lot','qty','expires_on']}/></Panel>
    <Panel title="Journal des mouvements" wide><DataTable data={data.movements} columns={['created_at','warehouse','name','delta','reason','reference']}/></Panel>
  </Grid>
}
export function Purchase({data,mutate,request,can}) {
  const [receipt,setReceipt]=useState(null)
  const [printError,setPrintError]=useState('')
  async function viewReceipt(id) {
    try {setReceipt(await request('purchase/receipt?id='+id));setPrintError('')}
    catch(e){setPrintError(e.message)}
  }
  const [lines,setLines]=useState([])
  return <Grid>
    <div className="metrics wide">
      <Summary label="Bons en cours" value={data.orders.filter(o=>!['received','cancelled'].includes(o.status)).length} caption="Sur les bons affichés"/>
      <Summary label="Fournisseurs" value={data.suppliers.length} caption="Établissement sélectionné"/>
      <Summary label="Réceptions" value={data.receipts.length} caption="Réceptions récentes"/>
      <Summary label="Bons terminés" value={data.orders.filter(o=>o.status==='received').length} caption="Sur les bons affichés"/>
    </div>
    <Records title="Fournisseurs" table="suppliers" data={data.suppliers} columns={['name','contact','lead_days']} mutate={mutate}/>
    <Panel title="Nouveau bon de commande">
      <Form fields={[select('product_id','Produit',options(data.products,r=>r.name+' · '+r.base_unit)),num('qty','Quantité','',0.001,0.001),num('cost','Coût unitaire USD')]}
       button="Ajouter une ligne" submit={d=>{
        if(lines.some(l=>l.product_id===d.product_id)) throw new Error('Produit déjà dans le bon.')
        setLines([...lines,d])
       }}/>
      {!!lines.length&&<><DataTable data={lines.map(x=>({...x,name:data.products.find(p=>String(p.id)===x.product_id)?.name}))}
        columns={['name','qty','cost']} actions={r=><button onClick={()=>setLines(lines.filter(l=>l.product_id!==r.product_id))}>Retirer</button>}/>
        <Form fields={[select('supplier_id','Fournisseur',options(data.suppliers)),select('warehouse_id','Dépôt',options(data.warehouses))]}
          button="Créer le bon" submit={async d=>{await mutate('purchase',{...d,action:'create',lines});setLines([])}}/></>}
    </Panel>
    <Panel title="Bons de commande" wide><DataTable data={data.orders} columns={['id','supplier','warehouse','status','created_at']}
      actions={can('stock.validate')?r=>r.status==='draft'&&<button onClick={()=>mutate('purchase',{id:r.id,action:'approve'})}>Approuver</button>:null}/></Panel>
    <Panel title="Réception de marchandise" wide>
      <Form fields={[select('line_id','Ligne à réceptionner',options(data.lines,r=>'BC-'+r.purchase_id+' · '+r.name+' · reste '+(r.qty-r.received))),
        num('qty','Quantité reçue','',0.001,0.001),text('lot','Numéro de lot',{optional:true}),date('expires_on','Péremption',true)]}
       submit={async d=>{
         const result=await mutate('purchase',{...d,action:'receive',id:data.lines.find(l=>String(l.id)===d.line_id)?.purchase_id})
         await viewReceipt(result.receipt_id)
       }} button="Réceptionner et préparer le ticket" />
    </Panel>
    <Panel title="Tickets de réception" wide>
      <DataTable data={data.receipts} columns={['id','purchase_id','supplier','name','qty','lot','created_at']}
        actions={r=><button onClick={()=>viewReceipt(r.id)}>Ouvrir / réimprimer</button>}/>
      {printError&&<ErrorToast message={printError}/>}
    </Panel>
    {receipt&&<section className="panel wide invoice receipt">
      <header className="panel-head"><h2>Réception BR-{receipt.id}</h2><div className="actions no-print">
        <button onClick={()=>window.print()}>Imprimer / PDF</button><button onClick={()=>setReceipt(null)}>Fermer</button>
      </div></header>
      <p><strong>{receipt.establishment}</strong><br/>{receipt.created_at}<br/>Bon BC-{receipt.purchase_id}</p>
      <p>Fournisseur {receipt.supplier}<br/>Dépôt {receipt.warehouse}</p>
      <p>{receipt.name} · {receipt.qty} {receipt.base_unit}<br/>Lot {receipt.lot}{receipt.expires_on&&' · Échéance '+receipt.expires_on}</p>
      <p>Coût de réception {usd(receipt.qty*receipt.unit_cost)}</p>
    </section>}
  </Grid>
}

function posCategoryKey(value) {
  const key=String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase()
  return key==='biere'?'bieres':key
}

function PosProductContent({article,price,status,available,expiry}) {
  const icon=article.station==='kitchen'?'utensils':'bottle-water'
  return <>
    <span className="counter-product-icon" aria-hidden="true"><i className={'fa-solid fa-'+icon}/></span>
    <span className="pos-product-identity">
      <small>{posCategoryKey(article.category)==='bieres'?'Bières':article.category}</small>
      <strong>{article.name}</strong>
      <span className="pos-product-format">{article.label||article.sku}</span>
    </span>
    <span className="pos-product-meta">
      {price&&<b>{price}</b>}
      <small className={'pos-stock-pill '+(available?'is-available':'is-unavailable')}>{status}</small>
      {expiry&&<small>Exp. {expiry}</small>}
    </span>
  </>
}

export function POS({data,mutate,can,queue,sendOrder,replay,discard,request,newKey,scannerRequest,posIdentity,route}) {
  const [assignment,setAssignment]=useState(null)
  const [payment,setPayment]=useState('cash')
  const [received,setReceived]=useState('')
  const [currency,setCurrency]=useState('CDF')
  const [confirmed,setConfirmed]=useState(false)
  const pendingKey='resbev.checkout.'+posIdentity
  const [pending,setPending]=useState(()=>Boolean(sessionStorage.getItem(pendingKey)))
  const [paymentOpen,setPaymentOpen]=useState(pending)
  const [paymentError,setPaymentError]=useState('')
  const [reachable,setReachable]=useState(false)
  const [network,setNetwork]=useState(navigator.onLine)
  useEffect(()=>{
    let active=true
    const probe=async()=>{
      setNetwork(navigator.onLine)
      try {await request('pos/health');if(active)setReachable(true)}
      catch {if(active)setReachable(false)}
    }
    probe()
    const timer=setInterval(probe,4000)
    window.addEventListener('online',probe)
    window.addEventListener('offline',probe)
    return()=>{active=false;clearInterval(timer);window.removeEventListener('online',probe);window.removeEventListener('offline',probe)}
  },[request])
  const [autoPrint,setAutoPrint]=useState(Boolean(Number(data.ticket_preferences.auto_print)))
  const [lastTicket,setLastTicket]=useState(null)
  const [ticket,setTicket]=useState(null)
  const [printTicket,setPrintTicket]=useState(false)
  const checkoutKey=useRef(JSON.parse(sessionStorage.getItem(pendingKey)||'null'))
  const searchBox=useRef(null)
  const lastPrinted=useRef(null)
  useEffect(()=>{if(scannerRequest)searchBox.current?.focus()},[scannerRequest])
  useEffect(()=>{
    if(printTicket&&ticket&&lastPrinted.current!==ticket.invoice.order_id){
      lastPrinted.current=ticket.invoice.order_id
      window.print()
      setPrintTicket(false)
    }
  },[ticket,printTicket])
  async function openTicket(id,print=false){
    const invoice=await request('invoice?id='+id)
    if(print) lastPrinted.current=null
    setTicket(invoice)
    setPrintTicket(print)
  }
  const draftKey='resbev.pos.draft.'+posIdentity
  const [savedDraft]=useState(()=>{
    try {return JSON.parse(sessionStorage.getItem(draftKey)||'null')??{}}
    catch {return {}}
  })
  const [cart,setCart]=useState(()=>Array.isArray(savedDraft.lines)?savedDraft.lines:[])
  const [draftError,setDraftError]=useState('')
  const [channel,setChannel]=useState(savedDraft.channel??'counter')
  const [search,setSearch]=useState('')
  const linkedProduct=new URLSearchParams(route.split('?')[1]).get('product')
  const [saleProduct,setSaleProduct]=useState(linkedProduct)
  const [category,setCategory]=useState('')
  const [scanMessage,setScanMessage]=useState('')
  const [view,setView]=useState('grid')
  const [orderStatus,setOrderStatus]=useState('')
  const [orderSearch,setOrderSearch]=useState('')
  const [service,setService]=useState(savedDraft.service??'')
  const [bar,setBar]=useState(savedDraft.bar??'')
  useEffect(()=>{
    try {
      if(cart.length)sessionStorage.setItem(draftKey,JSON.stringify({lines:cart,channel,service,bar}))
      else sessionStorage.removeItem(draftKey)
      setDraftError('')
    } catch {setDraftError('Impossible de garder le panier sur cet appareil.')}
  },[draftKey,cart,channel,service,bar])
  useEffect(()=>{
    setSaleProduct(linkedProduct)
    setSearch('')
    setCategory('')
  },[route,linkedProduct])
  const match=(value,query)=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().includes(query.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim())
  const add=offer=>setCart(prev=>!canAdd(offer,prev)?prev:prev.some(x=>x.id===offer.id)?prev.map(x=>x.id===offer.id?{...x,qty:Math.min(1000,x.qty+1)}:x):[...prev,{...offer,qty:1,note:''}])
  const setLine=(id,change)=>setCart(prev=>prev.map(x=>x.id===id?{...x,...change}:x).filter(x=>x.qty>0))
  const lineTotal=x=>Math.round(x.qty*x.current_price_cdf*(1+x.tax_pct/100)*100)/100
  const total=cart.reduce((n,x)=>n+lineTotal(x),0)
  const bars=data.warehouses.filter(w=>w.kind==='bar')
  const kitchenLocations=data.warehouses.filter(w=>w.kind!=='bar')
  const serviceLocations=kitchenLocations.length?kitchenLocations:data.warehouses
  const prefer=(locations,id)=>locations.find(w=>String(w.id)===String(id))?.id
  const serviceId=prefer(serviceLocations,service)??prefer(serviceLocations,data.defaults.default_service_id)??serviceLocations[0]?.id??''
  const barId=prefer(bars,bar)??prefer(bars,data.defaults.default_bar_id)??(bars.length===1?bars[0].id:'')
  const stock=new Map(data.pos_stock.map(row=>[row.warehouse_id+':'+row.product_id,row]))
  const recipes=new Set(data.recipe_products.map(String))
  const levelFor=o=>stock.get((o.station==='bar'&&bars.length?barId:serviceId)+':'+o.product_id)
  const locationFor=o=>o.station==='bar'&&bars.length?barId:serviceId
  const availableCount=(o,lines=cart)=>{
    const location=locationFor(o)
    if(!location)return 0
    if(recipes.has(String(o.product_id)))return Infinity
    const level=levelFor(o)
    const units=Math.min(Number(level?.qty??0),Number(level?.usable??0))
    const reserved=lines.filter(line=>line.product_id===o.product_id&&locationFor(line)===location)
      .reduce((sum,line)=>sum+line.qty*Number(line.factor),0)
    return Math.max(0,Math.floor((units-reserved)/Number(o.factor)+1e-9))
  }
  const canAdd=(o,lines)=>availableCount(o,lines)>0
  const availability=o=>{
    if(!locationFor(o))return 'Choisir un emplacement'
    if(recipes.has(String(o.product_id)))return 'Selon les ingrédients'
    const count=availableCount(o)
    return count?count+(count===1?' disponible':' disponibles'):'Stock insuffisant'
  }
  const unconfigured=data.unconfigured_products??[]
  const catalogue=[...data.offers,...unconfigured]
  const categories=new Map()
  for(const article of catalogue) {
    const key=posCategoryKey(article.category)
    if(key&&!categories.has(key))categories.set(key,key==='bieres'?'Bières':article.category.trim())
  }
  const categoryOptions=[...categories].sort((a,b)=>a[1].localeCompare(b[1],'fr'))
  const codes=o=>[o.sku,o.supplier_barcode,'RB-'+(o.product_id??o.id)]
  const exact=search.trim()?catalogue.filter(o=>codes(o).some(code=>code&&String(code).toUpperCase()===search.trim().toUpperCase())):[]
  const matchesProduct=o=>(!category||posCategoryKey(o.category)===category)&&[o.name,o.label,o.category,categories.get(posCategoryKey(o.category)),...codes(o)].some(v=>match(v,search))
  const visible=saleProduct?catalogue.filter(o=>String(o.product_id??o.id)===saleProduct):
    exact.length?exact:catalogue.filter(matchesProduct)
  const shown=visible.filter(o=>o.product_id!=null)
  const awaitingFormat=visible.filter(o=>o.product_id==null)
  function submitScan(event) {
    if(event.key!=='Enter')return
    event.preventDefault()
    if(!search.trim()||pending||paymentOpen)return
    const eligible=shown.filter(o=>o.current_price_cdf!=null&&canAdd(o,cart)&&(cart.find(line=>line.id===o.id)?.qty??0)<1000)
    if(eligible.length===1) {
      add(eligible[0])
      setSearch('')
      setCategory('')
      setScanMessage(eligible[0].name+' · '+eligible[0].label+' ajouté au panier.')
      return
    }
    setScanMessage(eligible.length?'Choisissez le produit et son format dans les résultats.':'Aucun format disponible à ajouter.')
  }
  const orders=data.orders.filter(o=>(!orderStatus||o.status===orderStatus)&&[o.id,o.number,o.table_name,o.waiter_name].some(v=>match(v,orderSearch)))
  const fields=[select('customer_id','Client',options(data.customers),true)]
  if(can('waitstaff')) fields.push(select('waiter_id','Serveur / serveuse',options(data.waitstaff,r=>r.code+' · '+r.name),true))
  if(channel==='table') fields.push(select('table_id','Table',options(data.tables,r=>r.room+' · '+r.name+' · '+r.state)))
  if(channel==='delivery') fields.push(text('delivery_note','Adresse et instructions'))
  function clearAttempt() {
    checkoutKey.current=null
    sessionStorage.removeItem(pendingKey)
    setPending(false)
  }
  async function submitSale(d) {
    if(d.operation==='checkout') {
      setPaymentError('')
      try {
        let paid
        if(checkoutKey.current) {
          const {key,body}=checkoutKey.current
          const status=await request('checkout/status?key='+key)
          paid=status.result??await mutate('checkout',body,key)
        } else {
          const order=makeOrder(d)
          const payload={...order,method:payment,currency,expected_total_cdf:total,
            expected_rate:currency==='USD'?Number(data.cdf_rate):undefined,
            received_cdf:currency==='CDF'&&payment==='cash'?Number(received.replace(',','.')):undefined,
            received_usd:currency==='USD'?Number(received.replace(',','.')):undefined,payment_confirmed:confirmed}
          const attempt={key:newKey(),body:payload}
          sessionStorage.setItem(pendingKey,JSON.stringify(attempt))
          checkoutKey.current=attempt
          paid=await mutate('checkout',payload,attempt.key)
        }
        emptyCart()
        clearAttempt()
        setPaymentOpen(false)
        setLastTicket(paid.id)
        setReceived('')
        try {await openTicket(paid.id,autoPrint)}
        catch {notify.warning('Vente enregistrée. Retrouvez le ticket dans les commandes récentes.')}
      } catch(err) {
        if(err.status>=400&&err.status<500&&![401,403,408,429].includes(err.status)) clearAttempt()
        setPending(Boolean(checkoutKey.current))
        setPaymentError(err.message)
        return false
      }
      return
    }
    if(checkoutKey.current) throw new Error('Vérifiez l’encaissement en cours.')
    await sendOrder(makeOrder(d))
    emptyCart()
  }
  function makeOrder(d) {
    if(!serviceId)throw new Error('Choisissez un stock de service.')
    const needsBar=bars.length&&cart.some(o=>o.station==='bar')
    if(needsBar&&!barId)throw new Error('Choisissez un bar de service.')
    return {...d,channel,warehouse_id:serviceId,bar_warehouse_id:needsBar?barId:undefined,
      lines:cart.map(o=>({offer_id:o.id,quantity:o.qty,note:o.note,expected_price_cdf:o.current_price_cdf}))}
  }
  function emptyCart() {
    setCart([])
    try {sessionStorage.removeItem(draftKey)}
    catch {setDraftError('Impossible d’effacer la copie locale du panier.')}
  }
  async function newSale() {
    if(pending)return
    if(cart.length&&!await requestConfirmation('Vider la commande en cours ?'))return
    if(cart.length)notify.success('Panier vidé')
    emptyCart()
    setReceived('')
    setSaleProduct(null)
    setSearch('')
    setCategory('')
    setScanMessage('')
    searchBox.current?.focus()
  }
  useEffect(()=>{
    const shortcut=e=>{if(e.key==='F2'&&!paymentOpen){e.preventDefault();newSale()}}
    window.addEventListener('keydown',shortcut)
    return()=>window.removeEventListener('keydown',shortcut)
  },[pending,cart,paymentOpen])
  return <Grid>
    <div className="counter-service wide"><strong>{data.site_name}</strong><span>Caisse principale</span><span>{data.checkout_ready?'Service ouvert':'Service fermé'}</span><span>{data.operator}</span>
      {data.cdf_rate&&<span>1 USD = {cdf(data.cdf_rate)}</span>}
      <span role="status">{reachable?'Connecté au serveur local':'Serveur local inaccessible'}{!network&&' · Internet indisponible (signal navigateur)'}</span>
    </div>
    <div className="pos-layout counter-layout wide">
    <Panel title="Commande en cours" action={<button type="button" className="counter-new" disabled={pending} onClick={newSale} title="F2"><i className="fa-solid fa-plus" aria-hidden="true"/> Nouvelle vente</button>}>
      <div id="pos-cart" tabIndex={-1}/>
      {!can('waitstaff')&&data.waitstaff[0]&&<p>Service assuré par <strong>{data.waitstaff[0].name}</strong></p>}
      <div className="tabs counter-channels" aria-label="Mode de service">{branches.map(([k,label])=><button key={k} className={k===channel?'active':''} aria-pressed={k===channel} type="button" onClick={()=>setChannel(k)}>{label}</button>)}</div>
      {draftError&&<p role="status">{draftError}</p>}
      {!cart.length&&!pending&&<p>Ajoutez un produit pour commencer</p>}
      {cart.map(o=><div className="cart-line" key={o.id}><div><strong>{o.name}</strong><small>{o.label}</small></div>
        <button aria-label={'Retirer une unité de '+o.name} onClick={()=>setLine(o.id,{qty:o.qty-1})}>−</button><span>{o.qty}</span>
        <button aria-label={'Ajouter une unité de '+o.name} disabled={!canAdd(o,cart)||o.qty>=1000} onClick={()=>setLine(o.id,{qty:o.qty+1})}>+</button>
        <button type="button" onClick={()=>setLine(o.id,{qty:0})} aria-label={'Retirer la ligne '+o.name} title="Retirer la ligne"><i className="fa-solid fa-trash-can" aria-hidden="true"/></button><b>{cdf(lineTotal(o))}</b>
        <input className="form-control form-control-sm" aria-label={'Note pour '+o.name} placeholder="Note de préparation" maxLength={190} value={o.note} onChange={e=>setLine(o.id,{note:e.target.value})}/></div>)}
      <div className="total pos-total"><span>{cart.reduce((n,o)=>n+o.qty,0)} unité(s) · Total TTC</span><strong>{cdf(total)}</strong></div>
      {(!!cart.length||pending)&&<Form fields={pending?[]:fields} button="Envoyer au bar et à la cuisine" submit={submitSale}>
        {can('cash')&&<>
          <Switch label="Imprimer le ticket après encaissement" checked={autoPrint} onChange={setAutoPrint}/>
          {data.checkout_ready||pending?<button className="primary counter-primary" type="button" disabled={!reachable&&!pending} onClick={e=>{if(!pending&&!e.currentTarget.form.reportValidity())return;setPaymentError('');setPaymentOpen(true)}}><i className="fa-solid fa-cash-register" aria-hidden="true"/> {pending?'Vérifier l’encaissement':'Encaisser '+cdf(total)}</button>:
            <p><a href="#cash">Ouvrir une caisse pour encaisser</a></p>}
          {paymentOpen&&<Payment {...{total,rate:data.cdf_rate,payment,setPayment,currency,setCurrency,received,setReceived,confirmed,setConfirmed,pending,reachable,error:paymentError,onClose:()=>setPaymentOpen(false)}}/>}
        </>}
      </Form>}
      {!!cart.length&&<button className="counter-mobile" type="button" onClick={()=>{const cartStart=document.getElementById('pos-cart');cartStart?.focus({preventScroll:true});cartStart?.closest('section')?.scrollIntoView({block:'start'})}}>Voir le panier · {cart.reduce((n,o)=>n+o.qty,0)} articles · {cdf(total)}</button>}
      {lastTicket&&<div className="actions">
        <button type="button" onClick={()=>openTicket(lastTicket).catch(err=>notify.error(err))}>Aperçu du dernier ticket</button>
        <button type="button" onClick={()=>openTicket(lastTicket,true).catch(err=>notify.error(err))}>Réimprimer le dernier ticket</button>
      </div>}
    </Panel>
    <Panel title="Catalogue de vente">
      {saleProduct&&<div className="notice">
        <span>{visible.length?'Vente de '+visible[0].name:'Article indisponible pour ce site'}</span>
        <button type="button" onClick={()=>{location.hash='pos';setSaleProduct(null)}}><i className="fa-solid fa-list me-1" aria-hidden="true"/>Tous les produits</button>
      </div>}
      <div className="counter-catalog-tools">
        <label><span className="visually-hidden">Produit ou code-barres</span><input ref={searchBox} type="search" className="form-control form-control-sm" aria-label="Rechercher un produit" placeholder="Nom, catégorie ou code-barres" value={search} onKeyDown={submitScan} onChange={e=>{setSaleProduct(null);setSearch(e.target.value);setScanMessage('')}}/></label>
        {search&&<button type="button" className="btn btn-outline-secondary" onClick={()=>{setSearch('');setScanMessage('');searchBox.current?.focus()}}><i className="fa-solid fa-xmark me-1" aria-hidden="true"/>Effacer la recherche</button>}
        <div className="counter-scan-feedback" role="status">{scanMessage}</div>
        <details className="counter-locations">
          <summary><i className="fa-solid fa-warehouse" aria-hidden="true"/> Emplacements</summary>
          <div className="fields">
            <label>Stock de service<select className="form-control form-control-sm" name="warehouse_id" value={serviceId} onChange={e=>setService(e.target.value)}>{serviceLocations.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
            {!!bars.length&&<label>Bar de service<select className="form-control form-control-sm" name="bar_warehouse_id" value={barId} onChange={e=>setBar(e.target.value)}><option value="">Sélectionner</option>{bars.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>}
          </div>
        </details>
      </div>
      <nav aria-label="Catégories du catalogue" className="tabs counter-categories">
        {[['','Toutes'],...categoryOptions].map(([key,label])=><button type="button" key={key} aria-pressed={!saleProduct&&category===key} onClick={()=>{setSaleProduct(null);setCategory(key)}}>{label}</button>)}
      </nav>
      <div className="pos-catalog-toolbar">
        <small>{shown.length} {shown.length===1?'format de vente':'formats de vente'}</small>
        <div className="btn-group btn-group-sm" role="group" aria-label="Présentation des articles">
          <button type="button" className="btn btn-outline-secondary" aria-pressed={view==='grid'} onClick={()=>setView('grid')}><i className="fa-solid fa-table-cells-large me-1" aria-hidden="true"/>Grille</button>
          <button type="button" className="btn btn-outline-secondary" aria-pressed={view==='list'} onClick={()=>setView('list')}><i className="fa-solid fa-list me-1" aria-hidden="true"/>Liste</button>
        </div>
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={()=>searchBox.current?.focus()}><i className="fa-solid fa-barcode me-1" aria-hidden="true"/>Scanner</button>
      </div>
      {!!shown.length&&<div className={'products pos-product-grid '+(view==='list'?'products-list':'')}>{shown.map(o=>{
        const available=canAdd(o,cart)&&o.current_price_cdf!=null
        return <button type="button" className="product pos-product" key={o.id} disabled={!available||pending} onClick={()=>add(o)}>
          <PosProductContent article={o} price={o.current_price_cdf==null?'Prix indisponible':cdf(o.current_price_cdf*(1+o.tax_pct/100))}
            available={available} status={availability(o)} expiry={!recipes.has(String(o.product_id))&&levelFor(o)?.next_expiry}/>
        </button>
      })}</div>}
      {!!awaitingFormat.length&&<details className="pos-unconfigured" open={!shown.length||Boolean(search)||Boolean(saleProduct)}>
        <summary>Articles à configurer <span className="badge">{awaitingFormat.length}</span></summary>
        <p>Ajoutez un format de vente actif et son tarif CDF pour cet établissement.</p>
        {can('catalog')&&<p><a href="#catalog">Ouvrir le catalogue produits</a></p>}
        <div className={'products pos-product-grid '+(view==='list'?'products-list':'')}>{awaitingFormat.map(o=>
          <article className="product pos-product pos-product-setup" key={o.id}>
            <PosProductContent article={o} status="Format et tarif à configurer"/>
          </article>)}</div>
      </details>}
      {!visible.length&&<p className="empty">{catalogue.length?'Aucun produit ne correspond à la recherche.':'Aucun article actif dans le catalogue.'}</p>}
    </Panel>
    </div>
    {ticket&&<Receipt invoice={ticket} onClose={()=>setTicket(null)}/>}
    {!!queue.length&&<Panel title="Commandes à synchroniser" wide>
      {queue.map(entry=><div className="queue" key={entry.key}><span>{entry.data.lines.length} ligne(s) · {pretty(entry.data.channel)} {entry.error&&' · '+entry.error}</span>
        <button onClick={()=>replay(entry)}>Réessayer</button><button onClick={async()=>{if(await requestConfirmation('Retirer cette commande de la file locale ? En cas de réponse serveur perdue, vérifiez la liste des commandes.')){discard(entry);notify.success('Commande retirée de la file locale')}}}>Retirer</button></div>)}
    </Panel>}
    <Panel title="Commandes récentes" wide>
      <div className="fields pos-filters">
        <label>N° de commande, table ou serveur<input className="form-control form-control-sm" type="search" value={orderSearch} onChange={e=>setOrderSearch(e.target.value)}/></label>
        <label>Statut<select className="form-control form-control-sm" value={orderStatus} onChange={e=>setOrderStatus(e.target.value)}><option value="">Tous</option>
          {[['open','Ouverte'],['paid','Payée'],['cancelled','Annulée']].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      </div>
      <DataTable data={orders.map(o=>({...o,total_sale:saleMoney(o)}))} columns={['id','created_at','channel','table_name','waiter_name','total_sale','status','number']}
      actions={r=>r.status==='open'&&<>
        {can('waitstaff')&&<button onClick={()=>setAssignment(r)}>Affecter</button>}
        {can('cancel')&&<button onClick={()=>{const reason=window.prompt('Motif de l’annulation');if(reason?.trim())mutate('orders/cancel',{id:r.id,reason})}}>Annuler</button>}
      </>}/></Panel>
    {assignment&&<Panel title={'Affecter la commande #'+assignment.id} wide>
      <Form key={assignment.id} fields={[select('waiter_id','Serveur / serveuse',options(data.waitstaff,r=>r.code+' · '+r.name),true),text('reason','Motif')]}
        initial={{waiter_id:assignment.waiter_id}} submit={async d=>{
          await mutate('orders/waitstaff',{...d,id:assignment.id});setAssignment(null)
        }}>
        <button type="button" className="secondary" onClick={()=>setAssignment(null)}>Fermer</button>
      </Form>
    </Panel>}
    <Records title="Salles et tables" table="dining_tables" data={data.tables} columns={['room','name','seats','state']} mutate={mutate}/>
    <Records title="Clients, crédit et fidélité" table="customers" data={data.customers} columns={['name','phone','balance','credit_limit','points']} mutate={mutate}/>
    <Panel title="Réservations" wide>
      <Form fields={[select('table_id','Table',options(data.tables,r=>r.room+' · '+r.name)),text('guest','Nom du client'),num('guests','Convives',2,1,1),date('starts_at','Début',false,true),date('ends_at','Fin',false,true)]} submit={d=>mutate('reservations',d)}/>
      <DataTable data={data.reservations} columns={['guest','table_name','starts_at','ends_at','guests','status']}
        actions={r=>r.status==='confirmed'&&[['seated','Installer'],['no_show','Absent'],['cancelled','Annuler']].map(([status,label])=><button key={status} onClick={()=>mutate('reservations',{id:r.id,status})}>{label}</button>)}/>
    </Panel>
  </Grid>
}
export function Kitchen({data,mutate}) {
  const next={new:'preparing',preparing:'ready',ready:'served'}
  return <Grid>{data.tickets.length ? data.tickets.map(t=><Panel key={t.id} title={'Commande #'+t.order_id} action={<span className={t.minutes>=15?'badge urgent':'badge'}>{t.minutes} min</span>}>
    <p><b>{t.quantity} × {t.description}</b></p><small>{t.table_name||pretty(t.channel)} · {pretty(t.state)}</small>
    {t.waiter_name&&<p>Service en salle · {t.waiter_name}</p>}
    {t.note&&<p className="note">{t.note}</p>}
    <p><button className="primary" onClick={()=>mutate('tickets',{id:t.id,state:next[t.state]})}>{pretty(next[t.state])}</button></p>
  </Panel>) : <Panel title="File de préparation"><p className="empty">Aucune préparation en attente.</p></Panel>}</Grid>
}

const paymentMethods=[['cash','Espèces'],['card','Carte'],['mpesa','M-Pesa'],['airtel','Airtel Money'],['orange','Orange Money'],['transfer','Virement'],['credit','Crédit client'],['cheque','Chèque'],['gift','Bon cadeau']]
const currencies=[['USD','USD'],['CDF','CDF'],['EUR','EUR']]
export function Cash({data,mutate,request,can}) {
  const [order,setOrder]=useState('')
  const [lines,setLines]=useState([])
  const [invoice,setInvoice]=useState(null)
  const [autoPrint,setAutoPrint]=useState(Boolean(Number(data.ticket.auto_print)))
  const [printNow,setPrintNow]=useState(false)
  const [error,setError]=useState('')
  const session=data.sessions.find(r=>!r.closed_at)
  const selected=data.orders.find(r=>String(r.id)===order)
  const native=selected?.total_cdf!=null
  const total=native?lines.reduce((v,l)=>v+Math.round(l.amount*100),0)/100:lines.reduce((v,l)=>v+Math.round(l.amount/(l.currency==='USD'?1:Number(data.rates.find(r=>r.currency===l.currency)?.rate))*100)/100,0)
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
    <Panel title={session?'Caisse ouverte · #'+session.id:'Ouverture de caisse'}>
      <Form key={session?.id||'open'} fields={currencies.map(([code])=>num(code.toLowerCase(),(session?'Espèces comptées ':'Fond de caisse ')+code,0))}
        button={session?'Clôturer et calculer les écarts':'Ouvrir la caisse'} submit={d=>mutate('cash',{...d,action:session?'close':'open'})}/>
    </Panel>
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
          <Form key={order} button="Ajouter un règlement" fields={[select('method','Mode de paiement',paymentMethods),...(!native?[{...select('currency','Devise',currencies),value:'USD'}]:[]),
            num('amount',native?'Montant CDF':'Montant',native?selected.total_cdf:selected.total),text('reference','Référence de transaction',{optional:true})]}
            submit={d=>{if(!native&&d.currency!=='USD'&&!data.rates.some(r=>r.currency===d.currency))throw new Error('Aucun taux applicable pour '+d.currency);setLines([...lines,native?{...d,currency:'CDF'}:d])}}/>
          {!!lines.length&&<><DataTable data={lines.map((l,i)=>({...l,i,method:pretty(l.method)}))} columns={['method','currency','amount','reference']}
            actions={r=><button onClick={()=>setLines(lines.filter((_,i)=>i!==r.i))}>Retirer</button>}/>
            <div className="total"><span>Versé / dû</span><strong>{native?cdf(total):usd(total)} / {saleMoney(selected)}</strong></div>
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
    <Panel title="Tickets de caisse" wide><DataTable data={data.invoices.map(r=>({...r,total_sale:saleMoney(r)}))} columns={['number','order_id','total_sale','issued_at']} actions={r=><button onClick={()=>view(r.order_id)}>Ouvrir / réimprimer</button>}/></Panel>
    {error&&<ErrorToast message={error}/>}
    {invoice&&<Receipt invoice={invoice} onClose={()=>setInvoice(null)}/>}
  </Grid>
}

export function Receipt({invoice,onClose}) {
  return <section className={'panel wide invoice receipt '+(invoice.invoice.receipt_profile?.width==='58'?'receipt-narrow':'')}>
      <header className="panel-head"><h2>Ticket {invoice.invoice.site_id}-{invoice.invoice.number}</h2><div className="actions no-print"><button onClick={()=>window.print()}>Imprimer / PDF</button><button onClick={onClose}>Fermer</button></div></header>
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

export function Reports({data,request}) {
  const [report,setReport]=useState(null)
  const d=report||data
  const margin=d.products.reduce((v,p)=>v+Number(p.margin),0)
  const spend=d.expenses.reduce((v,p)=>v+Number(p.amount),0)
  const losses=d.losses.reduce((v,p)=>v+Number(p.value),0)
  return <Grid>
    <Panel title="Période de reporting" wide>
      <Form fields={[{...date('from','Du'),value:d.from},{...date('to','Au'),value:d.to}]} button="Appliquer"
        submit={async dates=>setReport(await request('reports?'+new URLSearchParams(dates)))}/>
    </Panel>
    <Panel title="Marge brute"><strong className="figure">{usd(margin)}</strong><p>Ventes HT moins le coût des articles vendus.</p></Panel>
    <Panel title="Résultat simplifié"><strong className="figure">{usd(margin-spend-losses)}</strong><p>Marge brute moins dépenses et sorties valorisées.</p></Panel>
    {[
      ['Ventes facturées','sales',['day','orders','revenue_cdf','revenue']],
      ['Rentabilité par format','products',['description','quantity','sales_ex_tax','margin','abc']],
      ['Dépenses','expenses',['category','amount']],
      ['Pertes et usages internes','losses',['name','reason','qty','value']],
      ['Ventes par utilisateur','team',['email','orders','revenue_cdf','revenue']],
      ['Annulations répétées','anomalies',['day','email','cancellations']],
    ].map(([title,key,columns])=><Panel key={key} title={title} wide action={<button disabled={!d[key].length} onClick={()=>downloadCsv('resbev-'+key,d[key])}>Exporter CSV</button>}><DataTable data={d[key]} columns={columns}/></Panel>)}
  </Grid>
}
export function Smart({data,mutate,can}) {
  const [selected,setSelected]=useState(null)
  const [query,setQuery]=useState('')
  const [answer,setAnswer]=useState('')
  return <Grid><Panel title="Réapprovisionnement" wide action={<button disabled={!data.recommendations.length} onClick={()=>downloadCsv('resbev-previsions',data.recommendations)}>Exporter CSV</button>}>
    <p>Les quantités suggérées combinent la demande observée sur 28 jours, le seuil minimum et le délai fournisseur. Les jours récents pèsent davantage.</p>
    <DataTable data={data.recommendations} columns={['name','warehouse','qty','daily','weekly','monthly','observed_days','coverage','reorder_point','suggestion']}
      actions={can('purchase')?r=>r.suggestion>0&&<button onClick={()=>setSelected(r)}>Préparer un bon</button>:null}/>
    {selected&&<div className="note"><p><b>{selected.name}</b> · {selected.warehouse}</p>
      <Form key={selected.product_id+'-'+selected.warehouse_id} button="Créer le brouillon"
        fields={[select('supplier_id','Fournisseur',options(data.suppliers)),num('qty','Quantité',selected.suggestion,0.001,0.001),num('cost','Coût convenu USD',selected.unit_cost,0.000001)]}
        submit={async d=>{await mutate('purchase',{action:'create',supplier_id:d.supplier_id,warehouse_id:selected.warehouse_id,
          lines:[{product_id:selected.product_id,qty:d.qty,cost:d.cost}]});setSelected(null)}}>
        <button type="button" className="secondary" onClick={()=>setSelected(null)}>Annuler</button>
      </Form></div>}
  </Panel><Panel title="Assistant local" wide>
    <Form fields={[text('question','Nom du produit ou question sur le réapprovisionnement')]} button="Afficher la recommandation" submit={d=>{
      setQuery(d.question)
      const match=data.recommendations.filter(r=>d.question.toLowerCase().includes(r.name.toLowerCase()))
      const list=(match.length?match:data.recommendations.filter(r=>r.suggestion>0)).slice(0,8)
      setAnswer(list.map(r=>r.name+' · '+r.warehouse+' · stock '+r.qty+' · à commander '+r.suggestion).join('\n')||'Aucune recommandation disponible.')
    }}/>
    {query&&<p className="answer" aria-live="polite">{answer}</p>}
  </Panel></Grid>
}
export function Office({data,mutate}) {
  return <Grid>
    <Records title="Dépenses" table="expenses" data={data.expenses} columns={['incurred_on','label','category','amount']} mutate={mutate}/>
    <Records title="Personnel" table="employees" data={data.employees} columns={['name','position','contract']} mutate={mutate}/>
    <Panel title="Planning des équipes" wide>
      <Form fields={[select('employee_id','Employé',options(data.employees)),date('starts_at','Début',false,true),date('ends_at','Fin',false,true)]} submit={d=>mutate('shifts',d)}/>
      <DataTable data={data.shifts} columns={['name','starts_at','ends_at']}/>
    </Panel>
    <Records title="Suivi des opérations" table="operations" data={data.operations.map(o=>({...o,kindLabel:operationKinds.find(([k])=>k===o.kind)?.[1]}))}
      columns={['kindLabel','label','detail','due_on','status']} mutate={mutate} wide/>
  </Grid>
}
function AuditPanel({audit}) {
  const [action,setAction]=useState('')
  const [user,setUser]=useState('')
  const [from,setFrom]=useState('')
  const [to,setTo]=useState('')
  const rows=audit.filter(r=>(!action||r.action===action)&&(!user||r.email===user)&&(!from||r.created_at.slice(0,10)>=from)&&(!to||r.created_at.slice(0,10)<=to))
  return <Panel title="Journal d’audit" wide action={<button type="button" disabled={!rows.length} onClick={()=>downloadCsv('journal-audit',rows)}>Exporter CSV</button>}>
    <div className="fields directory-filters">
      <label>Action<select className="form-control form-control-sm" value={action} onChange={e=>setAction(e.target.value)}><option value="">Toutes</option>
        {[...new Set(audit.map(r=>r.action))].sort().map(v=><option key={v}>{v}</option>)}</select></label>
      <label>Utilisateur<select className="form-control form-control-sm" value={user} onChange={e=>setUser(e.target.value)}><option value="">Tous</option>
        {[...new Set(audit.map(r=>r.email))].sort().map(v=><option key={v}>{v}</option>)}</select></label>
      <label>Du<input className="form-control form-control-sm" type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
      <label>Au<input className="form-control form-control-sm" type="date" min={from||undefined} value={to} onChange={e=>setTo(e.target.value)}/></label>
    </div>
    <p>Filtres appliqués aux 250 derniers événements de cet établissement.</p>
    <DataTable data={rows} columns={['created_at','email','action','entity','payload','ip']}/>
  </Panel>
}

export function Admin({data,mutate,site,page}) {
  const publicMenu=new URL(window.location.href)
  publicMenu.hash=''
  publicMenu.search='?menu='+site
  const [qr,setQr]=useState('')
  useEffect(()=>{let disposed=false;QRCode.toDataURL(publicMenu.href,{margin:2,width:224}).then(url=>{if(!disposed)setQr(url)}).catch(()=>{});return()=>{disposed=true}},[site])
  const team=options(data.directory,'email')
  const roles=options(data.roleDirectory,'label','code')
  const [editing,setEditing]=useState(null)
  return <Grid>
    {page==='admin'&&<Panel title="Établissements">
      <Form fields={[text('name','Nom du nouvel établissement')]} submit={d=>mutate('admin',{...d,action:'site'})}/>
      <p><a href="#settings">Paramètres de cet établissement</a></p>
      {Number(data.site.public_menu)===1&&<><p><a href={publicMenu.href} target="_blank" rel="noreferrer">Ouvrir le menu digital du site</a></p>{qr&&<p><img width="144" height="144" alt="QR code du menu digital" src={qr}/><br/><a download="menu-resbev.png" href={qr}>Télécharger le QR du menu</a></p>}</>}
    </Panel>}
    {(page==='admin'||page==='users')&&<Panel title="Équipe et accès" wide>
      <Form fields={[text('email','Adresse e-mail',{type:'email'}),text('password','Mot de passe (12 caractères minimum)',{type:'password'}),select('role','Rôle',roles)]}
        submit={d=>mutate('admin',{...d,action:'user'})}/>
      <DataTable data={data.directory} columns={['email','display_name','role','active','mfa']} actions={r=><button onClick={()=>setEditing(r)}>Modifier</button>}/>
      {editing&&<Form key={editing.id} initial={editing} fields={[text('email','E-mail',{type:'email'}),text('display_name','Nom affiché',{optional:true}),select('role','Rôle',roles)]}
        button="Enregistrer le compte" submit={async d=>{await mutate('admin',{...d,user_id:editing.id,action:'user_edit'});setEditing(null)}}>
        <button type="button" className="secondary" onClick={()=>setEditing(null)}>Annuler</button>
      </Form>}
      <Form fields={[select('user_id','Compte à affecter au site',team)]} button="Affecter" submit={d=>mutate('admin',{...d,action:'assign'})}/>
      <Form fields={[select('user_id','Compte rattaché',options(data.users,'email'))]} button="Retirer du site" submit={d=>mutate('admin',{...d,action:'unassign'})}/>
      <Form fields={[select('user_id','Compte',team),select('action','Action de sécurité',[['revoke_sessions','Révoquer toutes les sessions'],['reset_mfa','Réinitialiser la double authentification']])]}
        button="Appliquer" submit={async d=>{if(await requestConfirmation('Appliquer cette action au compte sélectionné ?'))return mutate('admin',d);return false}}/>
      <Form fields={[select('user_id','Compte',team),select('active','Actif',yesNo)]} button="Changer le statut" submit={d=>mutate('admin',{...d,action:'user_status'})}/>
      <Form fields={[select('user_id','Compte',team),text('password','Nouveau mot de passe',{type:'password'})]} button="Réinitialiser" submit={d=>mutate('admin',{...d,action:'reset'})}/>
    </Panel>}
    {(page==='admin'||page==='roles')&&<Panel title="Permissions par rôle" wide>
      <Form fields={[select('role','Rôle',roles),select('permission','Permission',['catalog','stock','stock.validate','purchase','pos','cancel','kitchen','bar','cash','reports','master','accounting','settings','waitstaff'].map(v=>[v,v])),
        select('enabled','Activer',yesNo)]} submit={d=>mutate('admin',{...d,action:'role'})}/>
      <Form fields={[text('code','Code du nouveau rôle'),text('label','Libellé')]} button="Créer le rôle" submit={d=>mutate('admin',{...d,action:'create_role'})}/>
      <DataTable data={data.roleDirectory} columns={['code','label']} actions={r=>!Number(r.builtin)&&<button onClick={async()=>{if(await requestConfirmation('Supprimer ce rôle personnalisé ?'))mutate('admin',{action:'delete_role',code:r.code})}}>Supprimer</button>}/>
      <DataTable data={data.roles} columns={['role','permission']}/>
    </Panel>}
    {(page==='admin'||page==='audit')&&<AuditPanel audit={data.audit}/>}
  </Grid>
}
