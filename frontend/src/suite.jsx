import {ErrorToast} from './lib/ResBevLayout'
import React,{useEffect,useState} from 'react'
import {Button,DataTable,Form,Grid,Panel,Summary,cdf,downloadCsv,num,saleMoney,select,text,usd,useDebouncedValue} from './ui'
import {ProductLabel} from './articles'
import {Receipt} from './receipt'
import {locationKinds} from './operations'

export function LotDirectory({data,page,request}) {
  const [query,setQuery]=useState('')
  const settledQuery=useDebouncedValue(query)
  const [warehouse,setWarehouse]=useState('')
  const [status,setStatus]=useState('')
  const [pageNumber,setPageNumber]=useState(1)
  const [pageSize,setPageSize]=useState(10)
  const [state,setState]=useState(null)
  const filters=new URLSearchParams({paged:'1',page:String(pageNumber),page_size:String(pageSize),q:settledQuery.trim(),warehouse,status})
  const endpoint=page+'?'+filters
  const filtered=Boolean(settledQuery.trim()||warehouse||status||pageNumber>1||pageSize!==10)
  useEffect(()=>{
    if(!filtered)return
    let active=true
    request(endpoint).then(result=>{if(active)setState({endpoint,result})},error=>{
      if(active)setState({endpoint,error:error.message})
    })
    return()=>{active=false}
  },[request,endpoint,filtered])
  const current=filtered&&state?.endpoint===endpoint?state:null
  const result=filtered?current?.result:data
  const horizon=new Date(data.today+'T00:00:00Z')
  horizon.setUTCDate(horizon.getUTCDate()+30)
  const cutoff=horizon.toISOString().slice(0,10)
  const rows=(result?.lots??[]).map(r=>({...r,status:r.expires_on&&r.expires_on<data.today?'Périmé':r.expires_on&&r.expires_on<=cutoff?'À 30 jours':r.expires_on?'Conforme':'Sans date'}))
  const statuses=[['expired','Périmé'],['soon','À 30 jours'],['ok','Conforme'],['undated','Sans date']]
  return <Panel title="Lots en stock" action={<Button type="button" disabled={!rows.length} onClick={()=>downloadCsv('lots-page-'+pageNumber,rows)}>Exporter cette page CSV</Button>}>
    <div className="fields directory-filters">
      <label>Lot ou produit<input className="form-control form-control-sm" type="search" value={query} onChange={e=>{setQuery(e.target.value);setPageNumber(1)}}/></label>
      <label>Emplacement<select className="form-control form-control-sm" value={warehouse} onChange={e=>{setWarehouse(e.target.value);setPageNumber(1)}}><option value="">Tous</option>
        {data.warehouses.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
      <label>Péremption<select className="form-control form-control-sm" value={status} onChange={e=>{setStatus(e.target.value);setPageNumber(1)}}><option value="">Toutes</option>
        {statuses.slice(0,page==='expiry'?2:4).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
    </div>
    {current?.error?<ErrorToast message={current.error}/>:result?
      <DataTable data={rows} columns={['lot','sku','name','expires_on','status','qty','warehouse']}
        pagination={{page:result.page,size:pageSize,total:result.total,count:rows.length,onPage:setPageNumber,
          onSize:size=>{setPageSize(size);setPageNumber(1)}}}
        actions={r=><a href={'#product-history?product='+r.product_id}>Suivi</a>}/>:<div className="loading-shell" role="status" aria-label="Chargement des lots"><div><i/><i/><i/></div></div>}
  </Panel>
}

export function Clients({data,mutate,request}) {
  const [edit,setEdit]=useState(null)
  const [detail,setDetail]=useState(null)
  const [query,setQuery]=useState('')
  const settledQuery=useDebouncedValue(query)
  const rows=data.customers.filter(c=>[c.name,c.phone].some(v=>String(v??'').toLowerCase().includes(settledQuery.trim().toLowerCase())))
  return <Grid>
    <Panel title={rows.length+' client(s)'} wide action={<div className="actions">
      <Button type="button" disabled={!rows.length} onClick={()=>downloadCsv('clients',rows)}>Exporter CSV</Button>
      <Button type="button" className="primary" onClick={()=>setEdit({})}>Nouveau client</Button></div>}>
      <label className="directory-filters">Rechercher un client<input className="form-control form-control-sm" type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <DataTable data={rows.map(c=>({...c,spent_cdf:cdf(c.spent_cdf)}))} columns={['name','phone','purchase_count','spent_cdf','balance','points','last_purchase']}
        actions={r=><><Button type="button" onClick={()=>setEdit(r)}>Modifier</Button>
          <Button type="button" onClick={async()=>{try{setDetail({name:r.name,...await request('clients?id='+r.id)})}catch(e){setDetail({name:r.name,error:e.message})}}}>Historique</Button></>}/>
    </Panel>
    {edit&&<Panel title={edit.id?'Modifier le client':'Nouveau client'} wide><Form key={edit.id||'new'} initial={edit}
      fields={[text('name','Nom'),text('phone','Téléphone',{optional:true}),num('credit_limit','Plafond crédit USD',0)]}
      submit={async d=>{await mutate('master',{...d,table:'customers',id:edit.id});setEdit(null)}}>
      <Button type="button" onClick={()=>setEdit(null)}>Annuler</Button></Form></Panel>}
    {detail&&<Panel title={'Achats · '+detail.name} wide action={<Button type="button" onClick={()=>setDetail(null)}>Fermer</Button>}>
      {detail.error?<ErrorToast message={detail.error}/>:<DataTable data={detail.purchases.map(r=>({...r,total_sale:saleMoney(r)}))} columns={['number','issued_at','order_id','waiter_name','total_sale']}/>}
    </Panel>}
  </Grid>
}

export function Invoices({data,request}) {
  const [ticket,setTicket]=useState(null)
  const [error,setError]=useState('')
  const [query,setQuery]=useState('')
  const settledQuery=useDebouncedValue(query)
  const rows=data.invoices.filter(row=>[row.number,row.order_id,row.issued_at].some(v=>String(v??'').includes(settledQuery.trim())))
  return <Grid>
    <div className="metrics wide">
      <Summary label="Tickets consultables" value={data.invoices.length} caption="100 derniers tickets maximum"/>
      <Summary label="Total des tickets CDF" value={cdf(data.invoices.reduce((n,r)=>n+Number(r.total_cdf??0),0))} caption="Dans les tickets consultables"/>
      <Summary label="Total historique USD" value={usd(data.invoices.reduce((n,r)=>n+(r.total_cdf==null?Number(r.total):0),0))} caption="Dans les tickets consultables"/>
    </div>
    <Panel title="Tickets et factures" wide action={<Button type="button" disabled={!rows.length} onClick={()=>downloadCsv('factures',rows)}>Exporter CSV</Button>}>
      <label className="directory-filters">Ticket, commande ou date<input className="form-control form-control-sm" type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      {error&&<ErrorToast message={error}/>}
      <DataTable data={rows.map(r=>({...r,total_sale:saleMoney(r)}))} columns={['number','order_id','issued_at','total_sale']}
        actions={r=><Button type="button" onClick={async()=>{try{setTicket(await request('invoice?id='+r.order_id));setError('')}catch(e){setError(e.message)}}}>Ouvrir</Button>}/>
    </Panel>
    {ticket&&<Receipt invoice={ticket} onClose={()=>setTicket(null)}/>}
  </Grid>
}

export function Locations({data,mutate,can}) {
  const [edit,setEdit]=useState(null)
  return <Grid>
    <Panel title={data.establishment.name} wide action={<Button type="button" className="primary" onClick={()=>setEdit({})}>Nouvel emplacement</Button>}>
      <DataTable data={data.warehouses} columns={['name','kind']} actions={r=><Button type="button" onClick={()=>setEdit(r)}>Modifier</Button>}/>
    </Panel>
    {edit&&<Panel title={edit.id?'Modifier l’emplacement':'Nouvel emplacement'} wide>
      <Form key={edit.id||'new'} initial={edit} fields={[text('name','Nom'),{...select('kind','Type',locationKinds),value:'depot'}]}
        submit={async d=>{await mutate('master',{...d,table:'warehouses',id:edit.id});setEdit(null)}}>
        <Button type="button" onClick={()=>setEdit(null)}>Annuler</Button>
      </Form>
    </Panel>}
    {can('admin')&&<Panel title="Ajouter un établissement" wide><Form fields={[text('name','Nom de l’établissement')]} submit={d=>mutate('admin',{...d,action:'site'})}/></Panel>}
  </Grid>
}

export function Exports({data}) {
  const [label,setLabel]=useState(null)
  const [query,setQuery]=useState('')
  const settledQuery=useDebouncedValue(query)
  const rows=data.products.filter(r=>[r.name,r.sku,r.supplier_barcode].some(v=>String(v??'').toLowerCase().includes(settledQuery.trim().toLowerCase())))
  return <Grid>
    <Panel title="Étiquettes code-barres" wide action={<Button type="button" disabled={!rows.length} onClick={()=>downloadCsv('articles',rows)}>Exporter les articles CSV</Button>}>
      <label className="directory-filters">Rechercher un article<input className="form-control form-control-sm" type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <DataTable data={rows.map(r=>({...r,internal_barcode:'RB-'+r.id}))} columns={['sku','name','supplier_barcode','internal_barcode']}
        actions={r=><Button type="button" onClick={()=>setLabel(r)}>Étiquette</Button>}/>
    </Panel>
    {label&&<ProductLabel article={label} close={()=>setLabel(null)}/>}
  </Grid>
}
