import {notify} from './lib/notify'
import React,{useState} from 'react'
import {locationKinds} from './operations'
import {Records} from './records'
import {Button,DataTable,Form,Grid,Panel,date,num,options,select,text} from './ui'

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
      <div className="tabs">{modes.map(([k,label])=><Button type="button" key={k} className={k===mode?'active':''} onClick={()=>setMode(k)}>{label}</Button>)}</div>
      <Form key={mode} fields={fieldSet} submit={d=>mutate('stock/movements',{...d,type:mode})}/>
    </Panel>
    <Records title="Dépôts" table="warehouses" fields={[text('name','Nom de l’emplacement'),{...select('kind','Type',locationKinds),value:'depot'}]} data={data.warehouses} columns={['name','kind']} mutate={mutate}/>
    <Panel title="Stocks par dépôt" action={<a href="#product-history">Suivi par produit</a>}><DataTable data={data.levels} columns={['warehouse','name','qty','base_unit','unit_cost']}/></Panel>
    <Panel title="Inventaires à valider" wide><DataTable data={data.counts} columns={['id','warehouse','name','counted','status']}
      actions={can('stock.validate')?r=>r.status==='pending'&&<Button onClick={async()=>{const out=await mutate('stock/validate',{id:r.id}); if(out.status==='stale') notify.warning('Le stock a changé. Recomptez le produit.')}}>Valider</Button>:null}/></Panel>
    <Panel title="Lots disponibles" wide><DataTable data={data.batches} columns={['warehouse','name','lot','qty','expires_on']}/></Panel>
    <Panel title="Journal des mouvements" wide><DataTable data={data.movements} columns={['created_at','warehouse','name','delta','reason','reference']}/></Panel>
  </Grid>
}
