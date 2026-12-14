import {notify} from './lib/notify'
import React,{useState} from 'react'
import JsBarcode from 'jsbarcode'
import {Button,DataTable,Form,Panel,cdf,downloadCsv,num,select,text,useDebouncedValue} from './ui'

const columns=['sku','name','brand','category','supplier_barcode','internal_barcode','base_unit','station','active']
const normalize=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const noYes=[['1','Actif'],['0','Archivé']]

export function ProductLabel({article,close}) {
  const encoded={}
  JsBarcode(encoded,article.internal_barcode,{format:'CODE128'})
  const bars=encoded.encodings.map(part=>part.data).join('')
  const width=bars.length*2+40
  return <section className="panel wide invoice article-label">
    <header className="panel-head"><h2>{article.name}</h2><div className="actions no-print">
      <Button type="button" onClick={()=>window.print()}><i className="fa-solid fa-print me-1" aria-hidden="true"/>Imprimer l’étiquette</Button>
      <Button type="button" onClick={close}><i className="fa-solid fa-xmark me-1" aria-hidden="true"/>Fermer</Button>
    </div></header>
    <p>{article.sku}</p><svg width={width} height="90" viewBox={'0 0 '+width+' 90'} role="img" aria-label={'Code-barres '+article.internal_barcode}>
      <rect width={width} height="90" className="rb-barcode-paper"/>
      {[...bars].map((bit,index)=>bit==='1'&&<rect key={index} x={20+index*2} y="10" width="2" height="52" className="rb-barcode-ink"/>)}
      <text x={width/2} y="82" textAnchor="middle" className="rb-barcode-ink">{article.internal_barcode}</text>
    </svg>
  </section>
}

export function Articles({products,offers,stock=[],units=[],packagings=[],mutate,can}) {
  const [editing,setEditing]=useState(null)
  const [creating,setCreating]=useState(false)
  const [importing,setImporting]=useState(false)
  async function importDrinks() {
    setImporting(true)
    try {
      const result=await mutate('catalog/import-kinshasa',{})
      notify.success(result.added+' article(s) ajouté(s), '+result.skipped+' référence(s) déjà présente(s).')
    } catch(error) {notify.error(error)}
    finally {setImporting(false)}
  }
  const [label,setLabel]=useState(null)
  const [query,setQuery]=useState('')
  const settledQuery=useDebouncedValue(query)
  const [status,setStatus]=useState('')
  const [category,setCategory]=useState('')
  const quantities=new Map(stock.map(r=>[r.product_id,r.qty]))
  const activeOffers=new Map()
  for(const offer of offers) {
    if(!Number(offer.active)||offer.current_price_cdf==null) continue
    const price=Math.round(Number(offer.current_price_cdf)*(1+Number(offer.tax_pct)/100)*100)/100
    const prices=activeOffers.get(offer.product_id)||[]
    prices.push(price)
    activeOffers.set(offer.product_id,prices)
  }
  const categories=[...new Set(products.map(row=>row.category))].sort((a,b)=>a.localeCompare(b,'fr'))
  const packagingCodes=new Map()
  for(const k of packagings)if(k.barcode)packagingCodes.set(k.product_id,[...(packagingCodes.get(k.product_id)||[]),k.barcode])
  const results=products.map(row=>({...row,internal_barcode:'RB-'+row.id})).filter(row=>
    (!status||String(Number(row.active))===status)&&(!category||row.category===category)&&
    [row.name,row.brand,row.category,row.sku,row.supplier_barcode,row.internal_barcode,...(packagingCodes.get(row.id)||[])].some(value=>normalize(value).includes(normalize(settledQuery.trim()))))
    .map(row=>{
      const prices=Number(row.active)?activeOffers.get(row.id)||[]:[]
      const min=prices.length?Math.min(...prices):null
      const max=prices.length?Math.max(...prices):null
      return {...row,qty:quantities.get(row.id)??0,sales_range:min==null?null:min===max?cdf(min):cdf(min)+' – '+cdf(max)}
    })
  const visibleColumns=[...columns,...(can('stock')?['qty']:[]),'sales_range']
  const sections=[
    {title:'Identification',layout:'article-identity',fields:[
      text('name','Nom de l’article'),text('category','Catégorie'),text('brand','Marque',{optional:true}),
      text('supplier_barcode','Code-barres fournisseur',{optional:true,placeholder:'Scanner ou saisir le code'}),
      text('description','Description',{optional:true,type:'textarea',max:500}),
    ]},
    {title:'Gestion du stock',layout:'article-stock',fields:[
      units.length?{...select('base_unit','Unité de stock',units.map(u=>[u.code,u.label+' ('+u.code+')'])),value:'bouteille'}:text('base_unit','Unité de stock',{value:'bouteille'}),
      select('station','Poste de préparation',[['bar','Bar'],['kitchen','Cuisine']]),
      num('min_stock','Stock minimum',0,'0.001'),num('lead_days','Délai (jours)',3,1,1),
      {...select('active','Statut',noYes),value:'1'},
    ]},
    {title:'Caractéristiques',layout:'article-stock',fields:[
      {...num('volume_ml','Contenance (ml)','',1,1),optional:true},{...num('abv_pct','Degré d’alcool (%)','',0.1,0),optional:true},
      {...select('tracks_expiry','Péremption obligatoire à la réception',[['0','Non'],['1','Oui']]),value:'0'},
    ]},
  ]
  if (!editing) sections.push({
    title:'Vente sur ce site',layout:'article-sale',help:'Facultatif. Renseignez le prix pour créer le premier format de vente.',
    fields:[text('initial_format','Nom du format',{optional:true,placeholder:'Par défaut : unité de stock'}),
      {...num('initial_price_cdf','Prix HT (CDF)','',0.01,0.01),optional:true},num('initial_tax_pct','TVA (%)',0)],
  })
  return <>
    <Panel title="Articles du catalogue" wide action={<Button type="button" disabled={!results.length} onClick={()=>downloadCsv('articles',results.map(row=>Object.fromEntries(visibleColumns.map(k=>[k,row[k]]))))}><i className="fa-solid fa-file-csv me-1" aria-hidden="true"/>Exporter CSV</Button>}>
      <div className="actions catalog-toolbar"><Button type="button" disabled={importing} onClick={importDrinks}>
        <i className="fa-solid fa-file-import me-1" aria-hidden="true"/>{importing?'Import en cours…':'Importer Bralima et Bracongo'}
      </Button><Button type="button" className="primary" onClick={()=>{setEditing(null);setCreating(v=>!v)}}><i className={creating?"fa-solid fa-xmark me-1":"fa-solid fa-plus me-1"} aria-hidden="true"/>{creating?"Fermer le formulaire":"Nouvel article"}</Button></div>
      <div className="fields">
        <label>Nom, code ou marque<input type="search" className="form-control form-control-sm" value={query} onChange={e=>setQuery(e.target.value)}/></label>
        <label>Catégorie<select className="form-control form-control-sm" value={category} onChange={e=>setCategory(e.target.value)}><option value="">Toutes</option>
          {categories.map(value=><option key={value}>{value}</option>)}</select></label>
        <label>Statut<select className="form-control form-control-sm" value={status} onChange={e=>setStatus(e.target.value)}><option value="">Tous</option>
          {noYes.map(([value,name])=><option key={value} value={value}>{name}</option>)}</select></label>
      </div>
      <p>{results.length} article(s)</p>
      <DataTable data={results.map(r=>({...r,formats_count:offers.filter(f=>f.product_id===r.id).length}))}
        columns={[...visibleColumns,'formats_count']} actions={row=><>
          {can('pos')&&Number(row.active)>0&&<a className="btn btn-solid btn-sm btn-outline-primary" href={'#pos?product='+encodeURIComponent(row.id)} aria-label={'Vendre '+row.name}>
            <i className="fa-solid fa-cart-shopping me-1" aria-hidden="true"/>Vendre
          </a>}
          <Button type="button" onClick={()=>{setCreating(false);setEditing(row)}}><i className="fa-solid fa-pen me-1" aria-hidden="true"/>Modifier</Button>
          <Button type="button" onClick={()=>setLabel(row)}><i className="fa-solid fa-barcode me-1" aria-hidden="true"/>Étiquette</Button>
          {(can('stock')||can('reports'))&&<a href={'#product-history?product='+row.id}><i className="fa-solid fa-clock-rotate-left me-1" aria-hidden="true"/>Historique</a>}
        </>}/>
    </Panel>
    {(creating||editing)&&<>
    <Panel title={editing?'Modifier l’article':'Créer un article'} wide>
      <p className="article-help">{editing?'Code interne : '+editing.sku+' · Étiquette : '+editing.internal_barcode:'Le code interne et l’étiquette sont générés à l’enregistrement.'}</p>
      <Form key={editing?.id||'new'} sections={sections} initial={editing?{...editing,tracks_expiry:String(Number(editing.tracks_expiry??0)),volume_ml:editing.volume_ml??'',abv_pct:editing.abv_pct??''}:{}} button={editing?'Enregistrer les modifications':'Créer l’article'} submit={async d=>{
        await mutate('master',{...d,table:'products',id:editing?.id})
        setEditing(null)
        setCreating(false)
      }}>
        {<Button type="button" className="btn btn-outline-secondary" onClick={()=>{setEditing(null);setCreating(false)}}><i className="fa-solid fa-xmark me-1" aria-hidden="true"/>Annuler</Button>}
      </Form>
    </Panel>
    </>}
    {label&&<ProductLabel article={label} close={()=>setLabel(null)}/>}
  </>
}
