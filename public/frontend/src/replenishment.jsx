import React,{useState} from 'react'
import {Button,DataTable,Form,Grid,Panel,num,options,select,text,downloadCsv} from './ui'

export function Smart({data,mutate,can}) {
  const [selected,setSelected]=useState(null)
  const [query,setQuery]=useState('')
  const [answer,setAnswer]=useState('')
  return <Grid><Panel title="Réapprovisionnement" wide action={<Button disabled={!data.recommendations.length} onClick={()=>downloadCsv('resbev-previsions',data.recommendations)}>Exporter CSV</Button>}>
    <p>Les quantités suggérées combinent la demande observée sur 28 jours, le seuil minimum et le délai fournisseur. Les jours récents pèsent davantage.</p>
    <DataTable data={data.recommendations} columns={['name','warehouse','qty','daily','weekly','monthly','observed_days','coverage','reorder_point','suggestion']}
      actions={can('purchase')?r=>r.suggestion>0&&<Button onClick={()=>setSelected(r)}>Préparer un bon</Button>:null}/>
    {selected&&<div className="note"><p><b>{selected.name}</b> · {selected.warehouse}</p>
      <Form key={selected.product_id+'-'+selected.warehouse_id} button="Créer le brouillon"
        fields={[select('supplier_id','Fournisseur',options(data.suppliers)),num('qty','Quantité',selected.suggestion,0.001,0.001),num('cost','Coût convenu USD',selected.unit_cost,0.000001)]}
        submit={async d=>{await mutate('purchase',{action:'create',supplier_id:d.supplier_id,warehouse_id:selected.warehouse_id,
          lines:[{product_id:selected.product_id,qty:d.qty,cost:d.cost}]});setSelected(null)}}>
        <Button type="button" className="secondary" onClick={()=>setSelected(null)}>Annuler</Button>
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
