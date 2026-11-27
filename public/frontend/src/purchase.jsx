import {ErrorToast} from './lib/ResBevLayout'
import React,{useState} from 'react'
import {Records} from './records'
import {Button,DataTable,Form,Grid,Panel,Summary,date,num,options,select,text,usd} from './ui'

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
        columns={['name','qty','cost']} actions={r=><Button onClick={()=>setLines(lines.filter(l=>l.product_id!==r.product_id))}>Retirer</Button>}/>
        <Form fields={[select('supplier_id','Fournisseur',options(data.suppliers)),select('warehouse_id','Dépôt',options(data.warehouses))]}
          button="Créer le bon" submit={async d=>{await mutate('purchase',{...d,action:'create',lines});setLines([])}}/></>}
    </Panel>
    <Panel title="Bons de commande" wide><DataTable data={data.orders} columns={['id','supplier','warehouse','status','created_at']}
      actions={can('stock.validate')?r=>r.status==='draft'&&<Button onClick={()=>mutate('purchase',{id:r.id,action:'approve'})}>Approuver</Button>:null}/></Panel>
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
        actions={r=><Button onClick={()=>viewReceipt(r.id)}>Ouvrir / réimprimer</Button>}/>
      {printError&&<ErrorToast message={printError}/>}
    </Panel>
    {receipt&&<section className="panel wide invoice receipt">
      <header className="panel-head"><h2>Réception BR-{receipt.id}</h2><div className="actions no-print">
        <Button onClick={()=>window.print()}>Imprimer / PDF</Button><Button onClick={()=>setReceipt(null)}>Fermer</Button>
      </div></header>
      <p><strong>{receipt.establishment}</strong><br/>{receipt.created_at}<br/>Bon BC-{receipt.purchase_id}</p>
      <p>Fournisseur {receipt.supplier}<br/>Dépôt {receipt.warehouse}</p>
      <p>{receipt.name} · {receipt.qty} {receipt.base_unit}<br/>Lot {receipt.lot}{receipt.expires_on&&' · Échéance '+receipt.expires_on}</p>
      <p>Coût de réception {usd(receipt.qty*receipt.unit_cost)}</p>
    </section>}
  </Grid>
}

