import {notify,requestConfirmation} from './lib/notify'
import React,{useEffect,useRef,useState} from 'react'
import {Payment} from './pos-payment'
import {Receipt} from './receipt'
import {Records} from './records'
import {useSectionAnchor,Button,DataTable,Form,Grid,Panel,Switch,cdf,date,num,options,pretty,saleMoney,select,text,useDebouncedValue} from './ui'

const branches=[['table','Sur place'],['counter','Comptoir'],['takeout','À emporter'],['delivery','Livraison']]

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
  useSectionAnchor(route)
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
  const settledSearch=useDebouncedValue(search)
  const linkedProduct=new URLSearchParams(route.split('?')[1]).get('product')
  const [saleProduct,setSaleProduct]=useState(linkedProduct)
  const [category,setCategory]=useState('')
  const [scanMessage,setScanMessage]=useState('')
  const [view,setView]=useState('grid')
  const [orderStatus,setOrderStatus]=useState('')
  const [orderSearch,setOrderSearch]=useState('')
  const settledOrderSearch=useDebouncedValue(orderSearch)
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
  function findProducts(query) {
    if(saleProduct)return catalogue.filter(o=>String(o.product_id??o.id)===saleProduct)
    const code=query.trim().toUpperCase()
    const exact=code?catalogue.filter(o=>codes(o).some(value=>value&&String(value).toUpperCase()===code)):[]
    return exact.length?exact:catalogue.filter(o=>(!category||posCategoryKey(o.category)===category)
      &&[o.name,o.label,o.category,categories.get(posCategoryKey(o.category)),...codes(o)].some(value=>match(value,query)))
  }
  const visible=findProducts(settledSearch)
  const shown=visible.filter(o=>o.product_id!=null)
  const awaitingFormat=visible.filter(o=>o.product_id==null)
  function submitScan(event) {
    if(event.key!=='Enter')return
    event.preventDefault()
    if(!search.trim()||pending||paymentOpen)return
    const eligible=findProducts(search).filter(o=>o.product_id!=null&&o.current_price_cdf!=null&&canAdd(o,cart)&&(cart.find(line=>line.id===o.id)?.qty??0)<1000)
    if(eligible.length===1) {
      add(eligible[0])
      setSearch('')
      setCategory('')
      setScanMessage(eligible[0].name+' · '+eligible[0].label+' ajouté au panier.')
      return
    }
    setScanMessage(eligible.length?'Choisissez le produit et son format dans les résultats.':'Aucun format disponible à ajouter.')
  }
  const orders=data.orders.filter(o=>(!orderStatus||o.status===orderStatus)&&[o.id,o.number,o.table_name,o.waiter_name].some(v=>match(v,settledOrderSearch)))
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
    <Panel title="Commande en cours" action={<Button type="button" className="counter-new" disabled={pending} onClick={newSale} title="F2"><i className="fa-solid fa-plus" aria-hidden="true"/> Nouvelle vente</Button>}>
      <div id="pos-cart" tabIndex={-1}/>
      {!can('waitstaff')&&data.waitstaff[0]&&<p>Service assuré par <strong>{data.waitstaff[0].name}</strong></p>}
      <div className="tabs counter-channels" aria-label="Mode de service">{branches.map(([k,label])=><Button key={k} className={k===channel?'active':''} aria-pressed={k===channel} type="button" onClick={()=>setChannel(k)}>{label}</Button>)}</div>
      {draftError&&<p role="status">{draftError}</p>}
      {!cart.length&&!pending&&<p>Ajoutez un produit pour commencer</p>}
      {cart.map(o=><div className="cart-line" key={o.id}><div><strong>{o.name}</strong><small>{o.label}</small></div>
        <Button aria-label={'Retirer une unité de '+o.name} onClick={()=>setLine(o.id,{qty:o.qty-1})}>−</Button><span>{o.qty}</span>
        <Button aria-label={'Ajouter une unité de '+o.name} disabled={!canAdd(o,cart)||o.qty>=1000} onClick={()=>setLine(o.id,{qty:o.qty+1})}>+</Button>
        <Button type="button" onClick={()=>setLine(o.id,{qty:0})} aria-label={'Retirer la ligne '+o.name} title="Retirer la ligne"><i className="fa-solid fa-trash-can" aria-hidden="true"/></Button><b>{cdf(lineTotal(o))}</b>
        <input className="form-control form-control-sm" aria-label={'Note pour '+o.name} placeholder="Note de préparation" maxLength={190} value={o.note} onChange={e=>setLine(o.id,{note:e.target.value})}/></div>)}
      <div className="total pos-total"><span>{cart.reduce((n,o)=>n+o.qty,0)} unité(s) · Total TTC</span><strong>{cdf(total)}</strong></div>
      {(!!cart.length||pending)&&<Form fields={pending?[]:fields} button="Envoyer au bar et à la cuisine" submit={submitSale}>
        {can('cash')&&<>
          <Switch label="Imprimer le ticket après encaissement" checked={autoPrint} onChange={setAutoPrint}/>
          {data.checkout_ready||pending?<Button className="primary counter-primary" type="button" disabled={!reachable&&!pending} onClick={e=>{if(!pending&&!e.currentTarget.form.reportValidity())return;setPaymentError('');setPaymentOpen(true)}}><i className="fa-solid fa-cash-register" aria-hidden="true"/> {pending?'Vérifier l’encaissement':'Encaisser '+cdf(total)}</Button>:
            <p><a href="#cash">Ouvrir une caisse pour encaisser</a></p>}
          {paymentOpen&&<Payment {...{total,rate:data.cdf_rate,payment,setPayment,currency,setCurrency,received,setReceived,confirmed,setConfirmed,pending,reachable,error:paymentError,onClose:()=>setPaymentOpen(false)}}/>}
        </>}
      </Form>}
      {!!cart.length&&<Button className="counter-mobile" type="button" onClick={()=>{const cartStart=document.getElementById('pos-cart');cartStart?.focus({preventScroll:true});cartStart?.closest('section')?.scrollIntoView({block:'start'})}}>Voir le panier · {cart.reduce((n,o)=>n+o.qty,0)} articles · {cdf(total)}</Button>}
      {lastTicket&&<div className="actions">
        <Button type="button" onClick={()=>openTicket(lastTicket).catch(err=>notify.error(err))}>Aperçu du dernier ticket</Button>
        <Button type="button" onClick={()=>openTicket(lastTicket,true).catch(err=>notify.error(err))}>Réimprimer le dernier ticket</Button>
      </div>}
    </Panel>
    <Panel title="Catalogue de vente">
      {saleProduct&&<div className="notice">
        <span>{visible.length?'Vente de '+visible[0].name:'Article indisponible pour ce site'}</span>
        <Button type="button" onClick={()=>{location.hash='pos';setSaleProduct(null)}}><i className="fa-solid fa-list me-1" aria-hidden="true"/>Tous les produits</Button>
      </div>}
      <div className="counter-catalog-tools">
        <label><span className="visually-hidden">Produit ou code-barres</span><input ref={searchBox} type="search" className="form-control form-control-sm" aria-label="Rechercher un produit" placeholder="Nom, catégorie ou code-barres" value={search} onKeyDown={submitScan} onChange={e=>{setSaleProduct(null);setSearch(e.target.value);setScanMessage('')}}/></label>
        {search&&<Button type="button" className="btn btn-outline-secondary" onClick={()=>{setSearch('');setScanMessage('');searchBox.current?.focus()}}><i className="fa-solid fa-xmark me-1" aria-hidden="true"/>Effacer la recherche</Button>}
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
        {[['','Toutes'],...categoryOptions].map(([key,label])=><Button type="button" key={key} aria-pressed={!saleProduct&&category===key} onClick={()=>{setSaleProduct(null);setCategory(key)}}>{label}</Button>)}
      </nav>
      <div className="pos-catalog-toolbar">
        <small>{shown.length} {shown.length===1?'format de vente':'formats de vente'}</small>
        <div className="btn-group btn-group-sm" role="group" aria-label="Présentation des articles">
          <Button type="button" className="btn btn-outline-secondary" aria-pressed={view==='grid'} onClick={()=>setView('grid')}><i className="fa-solid fa-table-cells-large me-1" aria-hidden="true"/>Grille</Button>
          <Button type="button" className="btn btn-outline-secondary" aria-pressed={view==='list'} onClick={()=>setView('list')}><i className="fa-solid fa-list me-1" aria-hidden="true"/>Liste</Button>
        </div>
        <Button type="button" className="btn btn-outline-secondary" onClick={()=>searchBox.current?.focus()}><i className="fa-solid fa-barcode me-1" aria-hidden="true"/>Scanner</Button>
      </div>
      {!!shown.length&&<div className={'products pos-product-grid '+(view==='list'?'products-list':'')}>{shown.map(o=>{
        const available=canAdd(o,cart)&&o.current_price_cdf!=null
        return <Button type="button" className="product pos-product" key={o.id} disabled={!available||pending} onClick={()=>add(o)}>
          <PosProductContent article={o} price={o.current_price_cdf==null?'Prix indisponible':cdf(o.current_price_cdf*(1+o.tax_pct/100))}
            available={available} status={availability(o)} expiry={!recipes.has(String(o.product_id))&&levelFor(o)?.next_expiry}/>
        </Button>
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
        <Button onClick={()=>replay(entry)}>Réessayer</Button><Button onClick={async()=>{if(await requestConfirmation('Retirer cette commande de la file locale ? En cas de réponse serveur perdue, vérifiez la liste des commandes.')){discard(entry);notify.success('Commande retirée de la file locale')}}}>Retirer</Button></div>)}
    </Panel>}
    <Panel title="Commandes récentes" wide>
      <div className="fields pos-filters">
        <label>N° de commande, table ou serveur<input className="form-control form-control-sm" type="search" value={orderSearch} onChange={e=>setOrderSearch(e.target.value)}/></label>
        <label>Statut<select className="form-control form-control-sm" value={orderStatus} onChange={e=>setOrderStatus(e.target.value)}><option value="">Tous</option>
          {[['open','Ouverte'],['paid','Payée'],['cancelled','Annulée']].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      </div>
      <DataTable data={orders.map(o=>({...o,total_sale:saleMoney(o)}))} columns={['id','created_at','channel','table_name','waiter_name','total_sale','status','number']}
      actions={r=>r.status==='open'&&<>
        {can('cash')&&<a className="btn btn-success btn-sm" href={'#cash?order='+r.id}><i className="fa-solid fa-cash-register" aria-hidden="true"/> Encaisser</a>}
        {can('waitstaff')&&<Button onClick={()=>setAssignment(r)}>Affecter</Button>}
        {can('cancel')&&<Button onClick={()=>{const reason=window.prompt('Motif de l’annulation');if(reason?.trim())mutate('orders/cancel',{id:r.id,reason})}}>Annuler</Button>}
      </>}/></Panel>
    {assignment&&<Panel title={'Affecter la commande #'+assignment.id} wide>
      <Form key={assignment.id} fields={[select('waiter_id','Serveur / serveuse',options(data.waitstaff,r=>r.code+' · '+r.name),true),text('reason','Motif')]}
        initial={{waiter_id:assignment.waiter_id}} submit={async d=>{
          await mutate('orders/waitstaff',{...d,id:assignment.id});setAssignment(null)
        }}>
        <Button type="button" className="secondary" onClick={()=>setAssignment(null)}>Fermer</Button>
      </Form>
    </Panel>}
    <Records id="rb-section-tables" title="Salles et tables" table="dining_tables" data={data.tables} columns={['room','name','seats','state']} mutate={mutate}/>
    <Records title="Clients, crédit et fidélité" table="customers" data={data.customers} columns={['name','phone','balance','credit_limit','points']} mutate={mutate}/>
    <Panel title="Réservations" wide>
      <Form fields={[select('table_id','Table',options(data.tables,r=>r.room+' · '+r.name)),text('guest','Nom du client'),num('guests','Convives',2,1,1),date('starts_at','Début',false,true),date('ends_at','Fin',false,true)]} submit={d=>mutate('reservations',d)}/>
      <DataTable data={data.reservations} columns={['guest','table_name','starts_at','ends_at','guests','status']}
        actions={r=>r.status==='confirmed'&&[['seated','Installer'],['no_show','Absent'],['cancelled','Annuler']].map(([status,label])=><Button key={status} onClick={()=>mutate('reservations',{id:r.id,status})}>{label}</Button>)}/>
    </Panel>
  </Grid>
}
