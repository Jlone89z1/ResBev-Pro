import React,{useState} from 'react'
import {Button,DataTable,Form,Grid,Panel,date,usd,downloadCsv,useSectionAnchor} from './ui'

export function Reports({data,request,route}) {
  useSectionAnchor(route)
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
    <Panel id="rb-section-result" title="Résultat simplifié"><strong className="figure">{usd(margin-spend-losses)}</strong><p>Marge brute moins dépenses et sorties valorisées.</p></Panel>
    {[
      ['Ventes facturées','sales',['day','orders','revenue_cdf','revenue']],
      ['Rentabilité par format','products',['description','quantity','sales_ex_tax','margin','abc']],
      ['Dépenses','expenses',['category','amount']],
      ['Pertes et usages internes','losses',['name','reason','qty','value']],
      ['Ventes par utilisateur','team',['email','orders','revenue_cdf','revenue']],
      ['Annulations répétées','anomalies',['day','email','cancellations']],
    ].map(([title,key,columns])=><Panel key={key} title={title} wide action={<Button disabled={!d[key].length} onClick={()=>downloadCsv('resbev-'+key,d[key])}>Exporter CSV</Button>}><DataTable data={d[key]} columns={columns}/></Panel>)}
  </Grid>
}
