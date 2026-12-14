import {notify} from './lib/notify'
import React,{useEffect,useState} from 'react'
import {locationKinds} from './operations'
import {Records} from './records'
import {Button,DataTable,Form,Grid,Panel,date,num,options,pretty,select,text} from './ui'

export function Stock({data,mutate,can,request}) {
  const [mode,setMode]=useState('receipt')
  const warehouses=options(data.warehouses.filter(w=>Number(w.active??1)))
  const productOptions=options(data.products,r=>r.name+' · '+r.base_unit)
  const fieldSet=[select('warehouse_id','Dépôt',warehouses),select('product_id','Produit',productOptions),num('qty',mode==='count'?'Quantité comptée':'Quantité en unité de stock','',0.001),text('reference','Référence / motif')]
  if(mode==='receipt') fieldSet.push(num('cost','Coût par unité USD'),text('lot','N° de lot',{optional:true}),date('expires_on','Péremption',true))
  if(mode==='transfer') fieldSet.push(select('target_id','Dépôt destinataire',warehouses))
  const modes=[['receipt','Entrée'],['loss','Perte'],['transfer','Transfert'],['count','Inventaire'],['return','Retour fournisseur'],['internal','Usage interne']]
  return <Grid>
    <Panel title="Mouvement de stock" wide>
      <div className="tabs">{modes.map(([k,label])=><Button type="button" key={k} className={k===mode?'active':''} onClick={()=>setMode(k)}>{label}</Button>)}</div>
      <Form key={mode} fields={fieldSet} submit={d=>mutate('stock/movements',{...d,type:mode})}/>
    </Panel>
    <Records title="Emplacements" table="warehouses" fields={[text('name','Nom de l’emplacement'),{...select('kind','Type',locationKinds),value:'depot'},{...select('active','En service',[['1','Oui'],['0','Non (vide uniquement)']]),value:'1'}]} data={data.warehouses} columns={['name','kind','active']} mutate={mutate}/>
    <Panel title="Stocks par dépôt" action={<a href="#product-history">Suivi par produit</a>}><DataTable data={data.levels} columns={['warehouse','name','qty','base_unit','unit_cost']}/></Panel>
    <Panel title="Inventaires à valider" wide><DataTable data={data.counts} columns={['id','warehouse','name','counted','status']}
      actions={can('stock.validate')?r=>r.status==='pending'&&<Button onClick={async()=>{const out=await mutate('stock/validate',{id:r.id}); if(out.status==='stale') notify.warning('Le stock a changé. Recomptez le produit.')}}>Valider</Button>:null}/></Panel>
    <Panel title="Lots disponibles" wide><DataTable data={data.batches} columns={['warehouse','name','lot','qty','expires_on']}/></Panel>
    <StockLedger request={request} warehouses={data.warehouses} products={data.products} version={data.movements?.[0]?.id}/>
  </Grid>
}


/** Registre des mouvements : chaque entrée et sortie, avec son auteur. Filtres et pagination côté serveur. */
export function StockLedger({request,warehouses,products,version}) {
  const [filters,setFilters]=useState({})
  const [page,setPage]=useState(1)
  const [size,setSize]=useState(25)
  const [result,setResult]=useState({rows:[],total:0,reasons:[]})
  const [error,setError]=useState('')
  useEffect(()=>{
    const query=new URLSearchParams({...Object.fromEntries(Object.entries(filters).filter(([,v])=>v)),page,size})
    request('stock/ledger?'+query).then(out=>{setResult(out);setError('')}).catch(e=>setError(e.message))
  },[filters,page,size,version])
  const set=(key)=>(event)=>{setFilters({...filters,[key]:event.target.value});setPage(1)}
  const pick=(key,label,items)=><label><span className="form-label">{label}</span><select className="form-control form-control-sm" value={filters[key]||''} onChange={set(key)}>
    <option value="">Tous</option>{items.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
  return <Panel title="Registre des mouvements" wide>
    <p>Le registre ne se modifie pas : une erreur se corrige par un mouvement inverse.</p>
    <div className="filters">
      {pick('warehouse_id','Emplacement',options(warehouses))}
      {pick('product_id','Article',options(products))}
      {pick('reason','Motif',result.reasons.map(r=>[r,pretty(r)]))}
      <label><span className="form-label">Du</span><input type="date" className="form-control form-control-sm" value={filters.from||''} onChange={set('from')}/></label>
      <label><span className="form-label">Au</span><input type="date" className="form-control form-control-sm" value={filters.to||''} onChange={set('to')}/></label>
      <label><span className="form-label">Référence ou note</span><input className="form-control form-control-sm" value={filters.q||''} onChange={set('q')} placeholder="BC-12, DB-4…"/></label>
    </div>
    {error&&<p className="text-danger">{error}</p>}
    <DataTable data={result.rows} columns={['created_at','warehouse','name','delta','base_unit','unit_cost','value','reason','reference','note','email']}
      pagination={{page,size,total:result.total,count:result.rows.length,onPage:setPage,onSize:value=>{setSize(value);setPage(1)}}}/>
  </Panel>
}
