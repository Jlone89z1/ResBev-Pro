import {ErrorToast} from './lib/ResBevLayout'
import React,{useState} from 'react'
import {Button,DataTable,Form,Grid,Panel,date,downloadCsv,options,select} from './ui'

function HistoryTable({title,rows,columns,filename,page,size,total,onPage,onSize,busy}) {
  return <Panel title={title} wide action={<Button type="button" disabled={!rows.length}
    onClick={()=>downloadCsv(filename,rows.map(row=>Object.fromEntries(columns.map(key=>[key,row[key]]))))}>Exporter cette page</Button>}>
    <DataTable data={rows} columns={columns} pagination={{page,size,total,count:rows.length,onPage,onSize,busy}}/>
  </Panel>
}

export function ProductHistory({data,request}) {
  const [result,setResult]=useState(null)
  const [failed,setFailed]=useState('')
  const [busy,setBusy]=useState(false)
  const stock=data.access.stock
  const sales=data.access.sales
  const linkedProduct=new URLSearchParams(location.hash.split('?')[1]??'').get('product')
  const fields=[
    {...select('product_id','Produit',options(data.products,p=>p.sku+' · '+p.name+(Number(p.active)?'':' (archivé)'))),value:linkedProduct},
    select('warehouse_id','Emplacement (vide pour tous)',options(data.warehouses),true),
    {...date('from','Du'),value:data.from},{...date('to','Au'),value:data.to},
  ]
  async function apply(filters) {
    setBusy(true);setFailed('')
    try {setResult(await request('product-history?'+new URLSearchParams({movement_size:10,sales_size:10,...filters})))}
    finally {setBusy(false)}
  }
  function page(changes) {
    const {product,warehouse_id,from,to,movement_page,sales_page,movement_size,sales_size}=result
    apply({product_id:product.id,warehouse_id,from,to,movement_page,sales_page,movement_size,sales_size,...changes})
      .catch(err=>setFailed(err.message))
  }
  return <Grid>
    <Panel title="Consulter un produit" wide>
      <Form key={result ? [result.product.id,result.warehouse_id,result.from,result.to].join(':') : 'initial'}
        fields={fields} initial={result?{product_id:result.product.id,warehouse_id:result.warehouse_id||'',from:result.from,to:result.to}:{}}
        button="Afficher le suivi" submit={apply}/>
      {failed&&<ErrorToast message={failed}/>}
    </Panel>
    {result&&<>
      <Panel title={result.product.name+' · '+result.product.sku} wide>
        <p>Du {result.from} au {result.to} · Unité de stock {result.product.base_unit}</p>
        {stock&&<DataTable data={result.balances} columns={['warehouse','opening_qty','in_qty','out_qty','closing_qty','stock_now']}/>}
      </Panel>
      {stock&&<>
        <HistoryTable title="Historique des mouvements" rows={result.movements}
          columns={['id','created_at','warehouse','reason','reference','delta','balance_after']} filename={'mouvements-'+result.product.sku}
          page={result.movement_page} size={result.movement_size} total={result.movement_total}
          onPage={n=>page({movement_page:n})} onSize={n=>page({movement_size:n,movement_page:1})} busy={busy}/>
        <Panel title="Lots présents aujourd’hui" wide>
          <DataTable data={result.lots} columns={['warehouse','lot','qty','expires_on','status']}/>
          {result.more_lots&&<p>100 premiers lots affichés. Filtrez par emplacement pour affiner la recherche.</p>}
        </Panel>
      </>}
      {sales&&<>
        <Panel title="Ventes payées par format et devise" wide>
          <DataTable data={result.formats} columns={['description','currency','quantity','sales_total']}/>
          <p>Les ventes sont filtrées par date d’émission du ticket. Les quantités de vente suivent le format vendu.</p>
        </Panel>
        <HistoryTable title="Historique des ventes payées" rows={result.sales}
          columns={['issued_at','ticket','order_id','waiter_name','warehouse','description','quantity','price','currency','sales_total']}
          filename={'ventes-'+result.product.sku} page={result.sales_page} size={result.sales_size} total={result.sales_total}
          onPage={n=>page({sales_page:n})} onSize={n=>page({sales_size:n,sales_page:1})} busy={busy}/>
      </>}
    </>}
  </Grid>
}
