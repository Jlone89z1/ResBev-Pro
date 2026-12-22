import {notify} from './lib/notify'
import React, {useEffect,useId,useMemo,useState} from 'react'

export const cdf = (value) => new Intl.NumberFormat('fr-CD', {style:'currency',currency:'CDF',currencyDisplay:'code',maximumFractionDigits:2}).format(value)
export const saleMoney = (order) => order.total_cdf!=null ? cdf(order.total_cdf) : usd(order.total)
export const usd = (value) => new Intl.NumberFormat('fr-CD', {style:'currency',currency:'USD'}).format(value)
export const isoDay = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Kinshasa'}).format(new Date())
export const labels = {
  id:'N°',document:'Document',first:'Premier',last:'Dernier',missing:'Manquants',gaps:'Trous',sequence_counter:'Compteur',sales_range:'Prix TTC (CDF)',purchase_count:'Achats',spent_cdf:'Achats en CDF',last_purchase:'Dernier achat',sku:'Code interne',brand:'Marque',supplier_barcode:'Code fournisseur',internal_barcode:'Étiquette interne',formats_count:'Formats du site',opening_qty:'Stock initial',in_qty:'Entrées',out_qty:'Sorties',closing_qty:'Stock final',stock_now:'Stock actuel',balance_after:'Solde après mouvement',sales_total:'Total TTC',ticket:'Ticket',waiter_name:'Serveur / serveuse',orders_count:'Commandes',open_count:'Ouvertes',paid_count:'Payées',cancelled_count:'Annulées',staff_revenue:'Ventes CDF',code:'Code',kind:'Type',target:'Destination',target_balance:'Solde destination',total_cdf:'Total CDF',total_sale:'Total vente',price_cdf:'Prix HT CDF',current_price_cdf:'Prix HT actif CDF',display_name:'Nom affiché',mfa:'2FA',title:'Intitulé',posted_at:'Ajusté le',last_seen:'Dernière activité',account:'Compte',class:'Classe',journal:'Journal',booked_on:'Date comptable',debit:'Débit USD',credit:'Crédit USD',source:'Origine',starts_on:'Début',ends_on:'Fin',abc:'Classe ABC',min_stock:'Stock minimum',cost:'Coût unitaire USD',unit_price:'Prix HT USD',base_amount:'Équiv. USD',kindLabel:'Type',name:'Nom',warehouse:'Dépôt',supplier:'Fournisseur',qty:'Quantité',base_unit:'Unité',unit_cost:'Coût unitaire USD',
  label:'Libellé',current_price:'Prix actif USD',price:'Prix USD',tax_pct:'TVA %',factor:'Conversion',reference:'Référence',
  status:'Statut',state:'État',total:'Total USD',number:'Facture',description:'Article',counted:'Compté',expires_on:'Péremption',
  method:'Moyen de paiement',created_at:'Création',issued_at:'Émission',starts_at:'Début',ends_at:'Fin',category:'Catégorie',station:'Poste',
  quantity:'Quantité',amount:'Montant',currency:'Devise',points:'Points',phone:'Téléphone',balance:'Créance USD',
  credit_limit:'Plafond USD',position:'Poste',contract:'Contrat',suggestion:'À commander',daily:'Par jour',weekly:'Par semaine',
  monthly:'Par mois',coverage:'Couverture (j)',observed_days:'Jours avec vente',reorder_point:'Seuil calculé',margin:'Marge USD',
  revenue:'Équiv. et historique USD',revenue_cdf:'Ventes CDF',orders:'Commandes',day:'Date',sales_ex_tax:'Ventes HT USD',delta:'Mouvement',reason:'Motif',
  incurred_on:'Date',expected:'Attendu',difference:'Écart',opening:'Ouverture',closed_at:'Clôture',session_id:'Session',
  order_id:'Commande',table_name:'Table',product:'Produit',ingredient:'Ingrédient',role:'Rôle',active:'Actif',
  action:'Action',entity:'Objet',payload:'Détails',permission:'Permission',due_on:'Échéance',cancellations:'Annulations',
  conversion:'Conversion',barcode:'Code-barres',product_id:'Article',supplier_ref:'Réf. fournisseur',packaging:'Conditionnement',last_cost:'Dernier coût',last_cost_at:'Reçu le',preferred:'Préféré',payment_days:'Paiement (j)',lead_days:'Livraison (j)',contact:'Interlocuteur',nif:'NIF',changed_at:'Modifié le',line:'Ligne',status_label:'Résultat',message:'Détail',entered:'Saisie',packaging_qty:'Nb cond.',volume_ml:'Contenance (ml)',abv_pct:'Degré %',
  expected_on:'Livraison prévue',note:'Note',close_reason:'Motif de clôture',shipped:'Expédié',shipped_email:'Expédié par',business_day:'Journée',z:'Rapport Z',closing_note:'Justification',declared:'Déclaré',denomination:'Coupure',count:'Nombre',opened_at:'Ouverture',count1:'1er comptage',count2:'2e comptage',my_count:'Mon comptage',count_status:'Avancement',created_email:'Ouverte par',submitted_email:'Soumise par',posted_email:'Approuvée par',gain_value:'Excédents USD',loss_value:'Manquants USD',posted_at:'Approuvée le',requested_email:'Demandé par',received_email:'Reçu par',transfer_id:'Bon',value:'Valeur USD',requested_qty:'Demandé',
  site_role:'Rôle sur ce site',pin:'PIN',pos_lock_minutes:'Verrouillage auto',email:'E-mail',ip:'Adresse IP',
}
const statusTones = {
  paid:'success',approved:'success',received:'success',ready:'success',served:'success',confirmed:'success',
  cancelled:'danger',stale:'danger',refunded:'danger',no_show:'danger',pending:'warning',partial:'warning',preparing:'warning',
  new:'info',open:'info',progress:'info',seated:'info',requested:'info',shipped:'warning',
}
const statuses = {draft:'Brouillon',approved:'Validé',partial:'Partiel',received:'Réceptionné',pending:'En validation',stale:'À recompter',
  open:'Ouvert',paid:'Payé',cancelled:'Annulé',closed:'Clôturé',progress:'En cours',confirmed:'Confirmé',seated:'Installé',no_show:'Absent',
  bar:'Bar',kitchen:'Cuisine',new:'Reçu',preparing:'En préparation',ready:'Prêt',served:'Servi',table:'Sur place',takeout:'À emporter',
  delivery:'Livraison',counter:'Comptoir',cash:'Espèces',card:'Carte',transfer:'Transfert',receipt:'Réception',sale:'Vente',loss:'Perte',
  internal:'Consommation interne',inventory:'Inventaire',return:'Retour',cancel:'Annulation',credit:'Crédit client',mpesa:'M-Pesa',
  airtel:'Airtel Money',orange:'Orange Money',gift:'Bon cadeau',cheque:'Chèque',
  requested:'Demandé',shipped:'En transit',refunded:'Remboursé',refund:'Remboursement',transfer_loss:'Écart de transfert',transfer_return:'Retour de transfert',
}
export const pretty = (value) => statuses[value] ?? value
export const options = (rows, label='name', key='id') => (rows || []).map(row=>[row[key],typeof label === 'function' ? label(row) : row[label]])

export function Button({type='button',className='',...props}) {
  return <button {...props} type={type} className={('btn-solid btn-sm '+className).trim()}/>
}

export function Grid({children}) { return <div className="grid">{children}</div> }
export function Card({title,children,wide=false,action,id}) {
  return <section id={id} className={wide ? 'panel wide':'panel'}><header className="panel-head"><h2>{title}</h2>{action}</header>{children}</section>
}

export const Panel=Card

/** Ouvert ou plié, mémorisé sur cet appareil. */
function useFold(storageKey,defaultOpen) {
  const key='resbev.fold.'+storageKey
  const [open,setOpen]=useState(()=>{
    try {const saved=localStorage.getItem(key);return saved===null?defaultOpen:saved==='1'}
    catch {return defaultOpen}
  })
  const toggle=()=>setOpen(value=>{
    try {localStorage.setItem(key,value?'0':'1')} catch {}
    return !value
  })
  return [open,toggle]
}

function FoldButton({title,open,toggle,controls}) {
  return <button type="button" className="rb-fold-toggle" aria-expanded={open} aria-controls={controls} onClick={toggle}>
    <i className="fa-solid fa-chevron-down" aria-hidden="true"/><span>{title}</span>
  </button>
}

/** Panneau pliable : le contenu reste monté, une saisie en cours n'est pas perdue. */
export function FoldPanel({title,storageKey,children,wide=false,action,defaultOpen=true}) {
  const id=useId()
  const [open,toggle]=useFold(storageKey,defaultOpen)
  return <section className={'rb-fold panel'+(wide?' wide':'')} data-open={open}>
    <header className="panel-head"><h2><FoldButton {...{title,open,toggle}} controls={id}/></h2>{action}</header>
    <div id={id} hidden={!open}>{children}</div>
  </section>
}

/** Sous-section pliable d'un panneau. */
export function FoldSection({title,storageKey,children,defaultOpen=false}) {
  const id=useId()
  const [open,toggle]=useFold(storageKey,defaultOpen)
  return <section className="rb-fold rb-fold-section" data-open={open}>
    <h3><FoldButton {...{title,open,toggle}} controls={id}/></h3>
    <div id={id} hidden={!open}>{children}</div>
  </section>
}

export function useSectionAnchor(route) {
  useEffect(()=>{
    const section=new URLSearchParams(route?.split('?')[1]).get('section')
    if(section)document.getElementById('rb-section-'+section)?.scrollIntoView?.({block:'start'})
  },[route])
}

export function useDebouncedValue(value,delay=180) {
  const [settled,setSettled]=useState(value)
  useEffect(()=>{
    if(value===''){setSettled(value);return}
    const timer=setTimeout(()=>setSettled(value),delay)
    return()=>clearTimeout(timer)
  },[value,delay])
  return settled
}

export function Pagination({page,size,total,count,onPage,onSize,busy=false}) {
  const last=Math.max(1,Math.ceil(total/size))
  const start=count?(page-1)*size+1:0
  const end=count?start+count-1:0
  const buttons=[
    ['Première page','angles-left',1,page<=1],['Page précédente','angle-left',page-1,page<=1],
    ['Page suivante','angle-right',page+1,page>=last],['Dernière page','angles-right',last,page>=last],
  ]
  const control=([label,icon,target,disabled])=><Button key={label} className="pagination-control" aria-label={label} title={label}
    disabled={disabled||busy} onClick={()=>onPage(target)}><i className={'fa-solid fa-'+icon} aria-hidden="true"/></Button>
  return <nav className="suite-pagination" aria-label="Pagination des lignes">
    <small aria-live="polite">{start}–{end} sur {total} lignes</small>
    <div className="pagination-controls">
      {onSize&&<select className="form-control form-control-sm w-auto" aria-label="Lignes par page" value={size} disabled={busy}
        onChange={e=>onSize(Number(e.target.value))}>{[10,25,50,100].map(value=><option key={value} value={value}>{value} / page</option>)}</select>}
      {buttons.slice(0,2).map(control)}
      <span className="pagination-position" aria-label={'Page '+page+' sur '+last} aria-current="page">{page} / {last}</span>
      {buttons.slice(2).map(control)}
    </div>
  </nav>
}

export function DataTable({data=[],columns=[],actions,pagination}) {
  const [pageIndex,setPageIndex] = useState(0)
  const [pageSize,setPageSize]=useState(10)
  const [sort,setSort] = useState(null)
  const [filter,setFilter] = useState('')
  const query=useDebouncedValue(filter).trim().toLowerCase()
  const rendered=useMemo(()=>{
    const rows=query?data.filter(row=>Object.values(row).some(v=>String(v??'').toLowerCase().includes(query))):data
    if(!sort)return rows
    return [...rows].sort((a,b)=>String(a[sort.key]??'').localeCompare(String(b[sort.key]??''),'fr',{numeric:true})*sort.sign)
  },[data,query,sort])
  const lastPage=Math.max(0,Math.ceil(rendered.length/pageSize)-1)
  const page=Math.min(pageIndex,lastPage)
  const visible=pagination?rendered:rendered.slice(page*pageSize,(page+1)*pageSize)
  return <>{!pagination&&data.length>8 && <input className="form-control form-control-sm filter" aria-label="Filtrer les résultats" placeholder="Filtrer…" value={filter} onChange={e=>{setFilter(e.target.value);setPageIndex(0)}} />}
    <div className="table-wrap table-responsive"><table className="table table-hover align-middle mb-0"><thead><tr>{columns.map(k=><th key={k} aria-sort={sort?.key===k?(sort.sign===1?'ascending':'descending'):undefined}><Button type="button"
      onClick={()=>{setSort({key:k,sign:sort?.key===k ? -sort.sign:1});setPageIndex(0)}}>{labels[k] || k}</Button></th>)}{actions&&<th>Actions</th>}</tr></thead>
      <tbody>{!visible.length&&<tr><td className="rb-empty-cell" colSpan={columns.length+(actions?1:0)}>{data.length?'Aucun résultat pour ce filtre.':'Aucune donnée pour le moment.'}</td></tr>}{visible.map((row,i)=><tr key={i}>{columns.map(k=><td key={k} className={k==='balance'&&Number(row[k])>0?'rb-amount-due':undefined}>{k==='status'||k==='state'
        ? <span className="badge" data-tone={statusTones[row[k]]}>{pretty(row[k])}</span> : String(k==='active' ? Number(row[k]) ? 'Oui' : 'Non' : pretty(row[k])??'—')}</td>)}{actions&&<td className="actions">{actions(row)}</td>}</tr>)}</tbody>
    </table></div>
    <Pagination {...(pagination??{page:page+1,size:pageSize,total:rendered.length,count:visible.length,
      onPage:target=>setPageIndex(target-1),onSize:size=>{setPageSize(size);setPageIndex(0)}})}/>
  </>
}

export function Switch({label,checked,onChange}) {
  const id=useId()
  return <div className="form-field">
    <div className="switch switch-sm form-check form-switch">
      <input className="form-check-input" type="checkbox" id={id} role="switch" switch=""
        checked={checked} onChange={event=>onChange(event.target.checked)}/>
    </div>
    <label className="form-check-label" htmlFor={id}>{label}</label>
  </div>
}

export function OtpInput({id,name='otp',inputRef,required=true}) {
  return <div className="otp" data-bs-otp="">
    <input ref={inputRef} id={id} name={name} type="text" className="form-control form-control-sm otp-input"
      maxLength={6} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required={required}/>
  </div>
}

export function Field({name,label,type='text',items,optional=false,value,step,min,max,placeholder,inputMode,pattern,autoComplete}) {
  const fieldId=useId()
  return <label htmlFor={fieldId}><span className="form-label">{label}</span>{items
    ? <select id={fieldId} className="form-control form-control-sm" name={name} defaultValue={value ?? ''} required={!optional}><option value="">{optional?'Aucun':'Sélectionner'}</option>{items.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
    : type==='textarea'
      ? <textarea id={fieldId} className="form-control" name={name} defaultValue={value} placeholder={placeholder} rows={2} maxLength={max} required={!optional}/>
      : type==='otp' ? <OtpInput id={fieldId} name={name} required={!optional}/>
      : <input placeholder={placeholder} id={fieldId} className="form-control form-control-sm" name={name} type={type} defaultValue={value} step={step} min={min} max={max} required={!optional} inputMode={inputMode} pattern={pattern} autoComplete={autoComplete}/>}</label>
}

export function Form({fields,submit,initial={},button='Enregistrer',children,transform,sections,onInput}) {
  const [busy,setBusy] = useState(false)
  const renderFields=group=>group.map(f=><Field key={f.name} {...f} value={initial[f.name]??f.value}/>)
  return <form onInput={onInput} className={sections?'article-form':undefined} onSubmit={async e=>{
    e.preventDefault()
    const form=e.currentTarget
    const submitter=e.nativeEvent.submitter
    const data=Object.fromEntries(new FormData(form))
    if(submitter?.name) data[submitter.name]=submitter.value
    setBusy(true)
    try { if(await submit(transform ? transform(data) : data)!==false) form.reset() }
    catch (err) {notify.error(err)}
    finally {setBusy(false)}
  }}>
    <fieldset className="form-body" disabled={busy}>
    {sections ? sections.map(section=><fieldset className="article-section" key={section.title}>
      <legend>{section.title}</legend>
      {section.help&&<p className="article-help">{section.help}</p>}
      <div className={'article-fields '+section.layout}>{renderFields(section.fields)}</div>
    </fieldset>) : <div className="fields">{renderFields(fields)}</div>}
    {sections ? <div className="article-form-actions">
      <Button type="submit" className="btn btn-primary primary" disabled={busy}>{busy?'Enregistrement…':button}</Button>{children}
    </div> : <>{children}<Button type="submit" className="btn btn-primary primary" disabled={busy}>{busy?'Enregistrement…':button}</Button></>}
    </fieldset>
  </form>
}

export const text = (name,label,extra={})=>({name,label,...extra})
export const num = (name,label,value='',step='0.01',min=0)=>({name,label,value,type:'number',step,min})
export const select = (name,label,items,optional=false)=>({name,label,items,optional})
export const date = (name,label,optional=false,time=false)=>({name,label,type:time?'datetime-local':'date',optional})
export const save = (mutate,table,id)=>data=>mutate('master',{table,id,...data})

export function KpiCard({label,value,caption,icon='chart-simple',tone='teal'}) {
  return <article className="metric dashboard-stat" data-tone={tone}>
    <span className="dashboard-icon" aria-hidden="true"><i className={'fa-solid fa-'+icon}/></span>
    <div><strong>{value}</strong><span>{label}</span>{caption&&<small>{caption}</small>}</div>
  </article>
}

export const Summary=KpiCard

export function QuickActions({items}) {
  if(!items.length)return null
  return <Card title="Actions rapides">
    <nav className="dashboard-shortcuts" aria-label="Actions rapides">
      {items.map(([page,label,icon])=><a key={page} href={'#'+page}>
        <i className={'fa-solid fa-'+icon} aria-hidden="true"/><span>{label}</span>
      </a>)}
    </nav>
  </Card>
}

export function downloadCsv(name,data) {
  if(!data.length)return
  const keys=Object.keys(data[0])
  const cell=value=>{
    const raw=String(value??'')
    const safe=typeof value==='number'||/^-?\d+(\.\d+)?$/.test(raw)?raw:/^[\s]*[=+\-@]/.test(raw)?"'"+raw:raw
    return '"'+safe.replaceAll('"','""')+'"'
  }
  const csv=[keys.map(cell).join(';'),...data.map(row=>keys.map(k=>cell(row[k])).join(';'))].join('\r\n')
  const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}))
  const link=document.createElement('a')
  link.href=url
  link.download=name+'.csv'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}

