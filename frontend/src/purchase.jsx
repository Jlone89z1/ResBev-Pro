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
  const [closing,setClosing]=useState(null)
  const warehouses=data.warehouses.filter(w=>Number(w.active??1))
  const suppliers=data.suppliers.filter(s=>Number(s.active??1))
  return <Grid>
    <div className="metrics wide">
      <Summary label="Bons en cours" value={data.orders.filter(o=>['draft','approved','partial'].includes(o.status)).length} caption="Sur les bons affichés"/>
      <Summary label="Fournisseurs" value={data.suppliers.length} caption="Établissement sélectionné"/>
      <Summary label="Réceptions" value={data.receipts.length} caption="Réceptions récentes"/>
      <Summary label="Bons terminés" value={data.orders.filter(o=>['received','closed'].includes(o.status)).length} caption="Sur les bons affichés"/>
    </div>
    <Records title="Fournisseurs" table="suppliers" wide data={data.suppliers} columns={['name','contact','phone','nif','lead_days','payment_days','currency','active']} mutate={mutate}/>
    <Panel title="Articles par fournisseur" wide>
      <p>Référence du fournisseur, conditionnement habituel et dernier coût reçu (mis à jour à chaque réception).</p>
      <Form fields={[select('supplier_id','Fournisseur',options(data.suppliers)),select('product_id','Article',options(data.products,r=>r.name+' · '+r.base_unit)),
        text('supplier_ref','Référence fournisseur',{optional:true}),select('packaging_id','Conditionnement habituel',options(data.packagings,r=>r.product+' · '+r.label),true),
        {...select('preferred','Fournisseur préféré pour cet article',[['0','Non'],['1','Oui']]),value:'0'}]}
        button="Enregistrer le référencement" submit={d=>mutate('catalog/manage',{...d,action:'supplier_product'})}/>
      <DataTable data={data.supplier_products.map(r=>({...r,packaging:r.packaging?r.packaging+' ('+Number(r.factor)+' '+r.base_unit+')':'—',
        last_cost:r.last_cost==null?'—':usd(r.last_cost)+' / '+r.base_unit,preferred:Number(r.preferred)?'Oui':'Non'}))}
        columns={['supplier','product','supplier_ref','packaging','last_cost','last_cost_at','preferred']}
        actions={r=><Button type="button" onClick={()=>mutate('catalog/manage',{action:'supplier_product_delete',supplier_id:r.supplier_id,product_id:r.product_id})}>Retirer</Button>}/>
    </Panel>
    <Panel title="Nouveau bon de commande">
      <PurchaseLine products={data.products} packagings={data.packagings} onAdd={line=>{
        if(lines.some(l=>l.product_id===line.product_id)) throw new Error('Produit déjà dans le bon.')
        setLines([...lines,line])
      }}/>
      {!!lines.length&&<><DataTable data={lines.map(x=>({...x,name:data.products.find(p=>String(p.id)===x.product_id)?.name}))}
        columns={['name','entered','qty','cost']} actions={r=><Button onClick={()=>setLines(lines.filter(l=>l.product_id!==r.product_id))}>Retirer</Button>}/>
        <Form fields={[select('supplier_id','Fournisseur',options(suppliers)),select('warehouse_id','Dépôt',options(warehouses)),date('expected_on','Livraison prévue',true),text('note','Note',{optional:true})]}
          button="Créer le bon" submit={async d=>{await mutate('purchase',{...d,action:'create',lines:lines.map(({entered,...line})=>line)});setLines([])}}/></>}
    </Panel>
    <Panel title="Bons de commande" wide><DataTable data={data.orders} columns={['id','supplier','warehouse','status','expected_on','created_at','note','close_reason']}
      actions={can('stock.validate')?r=><>
        {r.status==='draft'&&<Button onClick={()=>mutate('purchase',{id:r.id,action:'approve'})}>Approuver</Button>}
        {['draft','approved'].includes(r.status)&&<Button onClick={()=>setClosing({id:r.id,action:'cancel'})}>Annuler</Button>}
        {r.status==='partial'&&<Button onClick={()=>setClosing({id:r.id,action:'close'})}>Solder</Button>}
      </>:null}/>
      {closing&&<Form key={closing.id+closing.action} fields={[text('reason',closing.action==='cancel'?'Motif de l’annulation du bon BC-'+closing.id:'Motif du solde du bon BC-'+closing.id+' (le reliquat ne sera pas livré)')]}
        button={closing.action==='cancel'?'Annuler le bon':'Solder le bon'} submit={async d=>{await mutate('purchase',{...d,...closing});setClosing(null)}}>
        <Button onClick={()=>setClosing(null)}>Fermer</Button></Form>}
    </Panel>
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


/** Ligne de bon : saisie à l'unité de stock ou par conditionnement (casier, carton…), avec conversion affichée. */
function PurchaseLine({products,packagings,onAdd}) {
  const [product,setProduct]=useState('')
  const [packaging,setPackaging]=useState('')
  const [qty,setQty]=useState('')
  const [cost,setCost]=useState('')
  const [error,setError]=useState('')
  const item=products.find(p=>String(p.id)===product)
  const choices=packagings.filter(k=>String(k.product_id)===product&&Number(k.active)&&Number(k.for_purchase))
  const pack=choices.find(k=>String(k.id)===packaging)
  const amount=Number(String(qty).replace(',','.'))
  const base=pack&&amount>0?Math.round(amount*Number(pack.factor)*1000)/1000:amount
  return <form className="fields" onSubmit={e=>{
    e.preventDefault()
    try {
      if(!item||!(amount>0)||!(Number(cost)>=0)||cost==='')throw new Error('Complétez l’article, la quantité et le coût.')
      const unitLabel=pack?pack.label:item.base_unit
      onAdd(pack?{product_id:product,packaging_id:packaging,packaging_qty:amount,cost,entered:amount+' × '+unitLabel}
        :{product_id:product,qty:amount,cost,entered:amount+' '+unitLabel})
      setQty('');setCost('');setError('')
    } catch(err){setError(err.message)}
  }}>
    <label>Produit<select className="form-control form-control-sm" value={product} required onChange={e=>{setProduct(e.target.value);setPackaging('')}}>
      <option value="">Sélectionner</option>{products.map(p=><option key={p.id} value={p.id}>{p.name} · {p.base_unit}</option>)}</select></label>
    <label>Saisir en<select className="form-control form-control-sm" value={packaging} onChange={e=>setPackaging(e.target.value)} disabled={!choices.length}>
      <option value="">{item?item.base_unit:'Unité de stock'}</option>{choices.map(k=><option key={k.id} value={k.id}>{k.label} ({Number(k.factor)} {k.base_unit})</option>)}</select></label>
    <label>Quantité<input className="form-control form-control-sm rb-numeric" inputMode="decimal" value={qty} required onChange={e=>setQty(e.target.value)}/>
      {pack&&amount>0&&<small className="rb-help">= {base.toLocaleString('fr-FR')} {pack.base_unit}</small>}</label>
    <label>{pack?'Coût USD par '+pack.label:'Coût unitaire USD'}<input className="form-control form-control-sm rb-numeric" type="number" step="0.000001" min="0" value={cost} required onChange={e=>setCost(e.target.value)}/>
      {pack&&Number(cost)>0&&<small className="rb-help">= {usd(Number(cost)/Number(pack.factor))} par {pack.base_unit}</small>}</label>
    {error&&<p className="rb-lock-error" role="alert">{error}</p>}
    <Button type="submit" className="btn btn-primary primary">Ajouter une ligne</Button>
  </form>
}
