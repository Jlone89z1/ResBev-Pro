import React,{useEffect,useState} from 'react'
import {notify} from './lib/notify'
import {Button,DataTable,Form,Panel,cdf,downloadCsv,num,options,select,text} from './ui'
import {EmptyState,ErrorState,StatusBadge} from './design/components'
import {catalogRows,catalogTemplate} from './design/csv'

const kinds=[['count','Comptage (bouteille, portion…)'],['volume','Volume (cl, litre…)'],['weight','Poids (g, kg…)']]
const kindLabels=Object.fromEntries(kinds.map(([k,l])=>[k,l.split(' (')[0]]))
const yesNo=[['1','Oui'],['0','Non']]

export function UnitsPanel({units,mutate}) {
  return <Panel title="Unités de mesure">
    <p>Unités de stock proposées pour les articles de l’entreprise.</p>
    <Form fields={[text('code','Code (ex. sachet)'),text('label','Libellé'),select('kind','Nature',kinds)]} button="Ajouter l’unité"
      submit={d=>mutate('catalog/manage',{...d,action:'unit'})}/>
    <DataTable data={units.map(u=>({...u,kind:kindLabels[u.kind]}))} columns={['code','label','kind']}/>
  </Panel>
}

export function PackagingsPanel({products,packagings,mutate}) {
  const [editing,setEditing]=useState(null)
  const fields=[select('product_id','Article',options(products,r=>r.name+' · '+r.base_unit)),text('label','Conditionnement (ex. Casier 24)'),
    num('factor','Unités de stock par conditionnement','',0.001,0.001),text('barcode','Code-barres du conditionnement',{optional:true,placeholder:'Scanner ou saisir'}),
    {...select('for_purchase','Proposé à l’achat',yesNo),value:'1'},{...select('active','Actif',yesNo),value:'1'}]
  return <Panel title="Conditionnements et codes-barres" wide>
    <p>Un casier, un carton ou un fût se convertit automatiquement en unité de stock lors des achats. Chaque code-barres ne peut désigner qu’un seul article ou conditionnement.</p>
    <Form key={editing?.id??'new'} fields={fields} initial={editing?{...editing,for_purchase:String(Number(editing.for_purchase)),active:String(Number(editing.active))}:{}}
      button={editing?'Mettre à jour':'Ajouter le conditionnement'}
      submit={async d=>{await mutate('catalog/manage',{...d,action:'packaging',id:editing?.id});setEditing(null)}}>
      {editing&&<Button type="button" className="secondary" onClick={()=>setEditing(null)}>Annuler</Button>}
    </Form>
    <DataTable data={packagings.map(k=>({...k,conversion:'1 '+k.label+' = '+Number(k.factor).toLocaleString('fr-FR')+' '+k.base_unit,barcode:k.barcode||'—'}))}
      columns={['product','label','conversion','barcode','active']} actions={row=><Button type="button" onClick={()=>setEditing(row)}><i className="fa-solid fa-pen me-1" aria-hidden="true"/>Modifier</Button>}/>
  </Panel>
}

export function CodeLookup({request}) {
  const [result,setResult]=useState(null)
  const [error,setError]=useState('')
  return <Panel title="Vérifier un code scanné">
    <form className="fields" onSubmit={async e=>{
      e.preventDefault()
      const code=new FormData(e.currentTarget).get('code').trim()
      try {setResult(await request('catalog/lookup?code='+encodeURIComponent(code)));setError('')}
      catch(err){setResult(null);setError(err.message)}
    }}>
      <label>Code-barres, code interne ou étiquette RB-<input name="code" className="form-control form-control-sm" required maxLength={80} autoComplete="off"/></label>
      <Button type="submit" className="btn btn-primary primary">Rechercher</Button>
    </form>
    {error&&<p className="rb-lock-error" role="alert">{error}</p>}
    {result&&<dl><dt>Article</dt><dd>{result.product.name} ({result.product.sku})</dd>
      <dt>Conditionnement</dt><dd>{result.packaging?result.packaging.label+' = '+Number(result.factor).toLocaleString('fr-FR')+' '+result.product.base_unit:'Unité de stock ('+result.product.base_unit+')'}</dd></dl>}
  </Panel>
}

export function PriceHistoryPanel({offers,request}) {
  const [offer,setOffer]=useState('')
  const [view,setView]=useState(null)
  const [error,setError]=useState('')
  useEffect(()=>{
    let active=true
    if(!offer){setView(null);return}
    request('catalog/prices?offer_id='+offer).then(v=>{if(active){setView(v);setError('')}}).catch(e=>{if(active)setError(e.message)})
    return()=>{active=false}
  },[offer,request])
  const rows=(view?.history??[]).map(h=>({changed_at:h.changed_at,price_cdf:h.price_cdf==null?'—':cdf(h.price_cdf),tax_pct:h.tax_pct,active:h.active,email:h.email}))
  return <Panel title="Historique des tarifs" wide>
    <label>Format de vente<select className="form-control form-control-sm" value={offer} onChange={e=>setOffer(e.target.value)}>
      <option value="">Sélectionner</option>{offers.map(o=><option key={o.id} value={o.id}>{o.name} · {o.label}</option>)}</select></label>
    {error&&<ErrorState title="Historique indisponible">{error}</ErrorState>}
    {view&&<><DataTable data={rows} columns={['changed_at','price_cdf','tax_pct','active','email']}/>
      <Button type="button" disabled={!rows.length} onClick={()=>downloadCsv('tarifs-'+view.offer.name,rows)}>Exporter CSV</Button></>}
    {!offer&&<p>Chaque modification de prix, de TVA ou de statut est conservée avec sa date et son auteur.</p>}
  </Panel>
}

const importTones={new:'success',duplicate:'warning',invalid:'danger'}
const importLabels={new:'Nouveau',duplicate:'Doublon',invalid:'Invalide'}

export function CsvImportPanel({request,mutate,newKey}) {
  const [parsed,setParsed]=useState(null)
  const [preview,setPreview]=useState(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  async function read(file) {
    setError('');setPreview(null)
    if(!file)return
    if(file.size>1024*1024){setError('Fichier trop volumineux (1 Mo maximum).');return}
    const result=catalogRows(await file.text())
    if(!result.rows.length){setError('Aucune ligne trouvée. Vérifiez que la première ligne contient les en-têtes.');setParsed(null);return}
    if(result.rows.length>500){setError('500 lignes maximum par import. Découpez le fichier.');setParsed(null);return}
    if(!result.recognized.includes('name')||!result.recognized.includes('category')){setError('Les colonnes « nom » et « categorie » sont obligatoires.');setParsed(null);return}
    setParsed(result)
    setBusy(true)
    try {setPreview(await request('catalog/import',{data:{rows:result.rows},key:newKey()}))}
    catch(err){setError(err.message)}
    finally{setBusy(false)}
  }
  async function commit() {
    setBusy(true)
    try {
      const result=await mutate('catalog/import',{rows:parsed.rows,commit:'1'})
      notify.success(result.created+' article(s) créé(s). Doublons et lignes invalides ignorés.')
      setParsed(null);setPreview(null)
    } catch(err){setError(err.message)}
    finally{setBusy(false)}
  }
  return <Panel title="Importer un fichier CSV" wide action={<Button type="button" onClick={()=>{
      const link=document.createElement('a');link.href=URL.createObjectURL(new Blob(['﻿'+catalogTemplate],{type:'text/csv'}));link.download='modele-import-articles.csv';link.click();URL.revokeObjectURL(link.href)
    }}><i className="fa-solid fa-download me-1" aria-hidden="true"/>Modèle CSV</Button>}>
    <p>Colonnes reconnues : nom, categorie, marque, unite, poste (bar ou kitchen), code, code_barres, stock_min, prix_cdf, format, tva, description. Les doublons (même code, même code-barres ou même nom et marque) sont détectés avant toute écriture.</p>
    <label>Fichier CSV (Excel : « Enregistrer sous » CSV)<input className="form-control form-control-sm" type="file" accept=".csv,text/csv" onChange={e=>read(e.target.files[0])}/></label>
    {error&&<ErrorState title="Import impossible">{error}</ErrorState>}
    {parsed?.ignored.length>0&&<p className="rb-help">Colonnes ignorées : {parsed.ignored.join(', ')}</p>}
    {busy&&!preview&&<p aria-live="polite">Analyse en cours…</p>}
    {preview&&<>
      <div className="actions">
        {Object.entries(importLabels).map(([status,label])=><StatusBadge key={status} tone={importTones[status]}>{label} : {preview.counts[status]??0}</StatusBadge>)}
      </div>
      <DataTable data={preview.rows.map(r=>({line:r.line,name:r.name||'—',status_label:importLabels[r.status],message:r.message||'—'}))} columns={['line','name','status_label','message']}/>
      {preview.counts.new>0?<Button type="button" className="btn btn-primary primary" disabled={busy} onClick={commit}>
        {busy?'Import en cours…':'Créer les '+preview.counts.new+' article(s) nouveaux'}</Button>
        :<EmptyState icon="circle-check" title="Rien à importer">Toutes les lignes sont déjà au catalogue ou invalides.</EmptyState>}
    </>}
  </Panel>
}
