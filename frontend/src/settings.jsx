import {notify} from './lib/notify'
import {ErrorToast} from './lib/ResBevLayout'
import React,{useEffect,useState} from 'react'
import {Button,Form,Grid,Panel,cdf,date,isoDay,num,options,select,text} from './ui'
import {Admin} from './admin'
import {Security} from './advanced'
import {Exports} from './suite'
import {DatabaseSettings,FiscalSettings} from './maintenance'

const flags=[['1','Oui'],['0','Non']]
const tabs=[
  ['general','Général','sliders'],['company','Entreprise & clôture','building'],
  ['profile','Profil','user'],['users','Utilisateurs','users','admin'],
  ['security','Sécurité','shield-halved'],['alerts','Alertes','bell'],
  ['notifications','Notifications','paper-plane'],['audit','Audit','clock-rotate-left','admin'],
  ['products','Options Produits','tags','catalog'],['exports','Export & matériel','print'],
  ['database','Base de données','database','superadmin'],
]

function RemoteSettings({route,request,children}) {
  const [result,setResult]=useState({})
  useEffect(()=>{
    let active=true
    request(route).then(data=>{if(active)setResult({data})},error=>{if(active)setResult({error:error.message})})
    return()=>{active=false}
  },[route,request])
  if(result.error)return <ErrorToast message={result.error}/>
  if(!result.data)return <p role="status">Chargement…</p>
  return children(result.data,()=>request(route).then(data=>setResult({data})))
}

function ProductOptions({data}) {
  const groups=[
    ['Catégories',data.products.map(p=>p.category)],
    ['Unités de stock',data.products.map(p=>p.base_unit)],
    ['Formats de vente',data.offers.filter(o=>Number(o.active)).map(o=>o.label)],
  ]
  return <Panel title="Options Produits" wide action={<a href="#catalog">Gérer dans Produits</a>}>
    <div className="settings-options">
      {groups.map(([label,values])=>{
        const items=[...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr'))
        return <section key={label}><h3>{label} <small>{items.length}</small></h3>
          {items.length?<ul>{items.map(item=><li key={item}>{item}</li>)}</ul>:<p>Aucune valeur.</p>}
        </section>
      })}
    </div>
  </Panel>
}

function Branding({brand,saveBrand}) {
  const [draft,setDraft]=useState(brand)
  async function selectImage(key,file) {
    if(!file)return
    if(file.type!=='image/png'||file.size>512*1024) {
      notify.warning('Choisissez une image PNG de 512 Ko maximum.')
      return
    }
    const reader=new FileReader()
    reader.onload=()=>{setDraft(value=>({...value,[key]:reader.result}))}
    reader.onerror=()=>notify.error('Impossible de lire cette image.')
    reader.readAsDataURL(file)
  }
  return <Panel title="Identité visuelle" wide>
    <p>Logo, favicon et liens du pied de page de cet établissement sur cet appareil.</p>
    <div className="fields">
      {[['logo','Logo de l’application'],['favicon','Favicon']].map(([key,label])=><div key={key}>
        <label className="settings-image" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();selectImage(key,e.dataTransfer.files[0])}}>
          <strong>{label}</strong>{draft[key]&&<img src={draft[key]} alt="Aperçu"/>}
          <input className="form-control form-control-sm" type="file" accept="image/png" onChange={e=>selectImage(key,e.target.files[0])}/>
          <small>PNG · 512 Ko maximum</small>
        </label>
        {draft[key]&&<Button type="button" onClick={()=>setDraft(value=>({...value,[key]:null}))}>Retirer</Button>}
      </div>)}
    </div>
    <div className="fields mt-3">
      {[['footerPhone','Téléphone du pied de page','tel'],['footerSite','Site web','url'],['footerSocial','Réseaux sociaux','url']].map(([key,label,type])=>
        <label key={key}>{label}<input className="form-control form-control-sm" type={type} value={draft[key]??''}
          onChange={event=>setDraft({...draft,[key]:event.target.value})}/></label>)}
    </div>
    <Button type="button" className="primary mt-3" onClick={()=>{
      try {saveBrand(draft);notify.success('Identité visuelle enregistrée sur cet appareil.')}
      catch {notify.error('Impossible d’enregistrer les images sur cet appareil.')}
    }}><i className="fa-solid fa-floppy-disk me-1" aria-hidden="true"/>Enregistrer la marque</Button>
  </Panel>
}

function BrowserPerformance({clearCache}) {
  const [sample,setSample]=useState(null)
  function measure() {
    const navigation=performance.getEntriesByType('navigation')[0]
    const paint=performance.getEntriesByName('first-contentful-paint')[0]
    const api=performance.getEntriesByType('resource').filter(entry=>entry.name.includes('/api.php/v1/'))
    const recent=api.slice(-20).map(entry=>entry.duration).sort((a,b)=>a-b)
    const p95=recent.length?recent[Math.ceil(recent.length*.95)-1]:null
    setSample({navigation:navigation?.responseStart,paint:paint?.startTime,p95,count:recent.length})
  }
  const duration=value=>value==null?'Non mesuré':Math.round(value)+' ms'
  return <Panel title="Performance et cache" wide>
    <div className="actions">
      <Button type="button" onClick={measure}><i className="fa-solid fa-gauge-high me-1" aria-hidden="true"/>Mesurer sur cet appareil</Button>
      <Button type="button" onClick={clearCache}><i className="fa-solid fa-arrows-rotate me-1" aria-hidden="true"/>Actualiser les données du site</Button>
    </div>
    {sample&&<dl className="mt-3">
      <dt>Début de réponse du document</dt><dd>{duration(sample.navigation)}</dd>
      <dt>Premier contenu affiché</dt><dd>{duration(sample.paint)}</dd>
      <dt>Durée API p95 · {sample.count} dernières requêtes mesurées</dt><dd>{duration(sample.p95)}</dd>
    </dl>}
  </Panel>
}

export function Settings({data,mutate,can,onProfile,request,site,user,theme,setTheme,brand,saveBrand,clearCache,route}) {
  const notificationLink=route==='settings?section=notifications'
  const [tab,setTab]=useState(notificationLink?'notifications':'general')
  useEffect(()=>{if(notificationLink)setTab('notifications')},[notificationLink])
  const [rate,setRate]=useState(data.rate??'')
  const config=data.profile
  const fields={
    company:[text('name','Nom de l’établissement'),text('receipt_name','Nom commercial sur le ticket',{optional:true}),
      text('receipt_phone','Téléphone sur le ticket',{optional:true}),text('receipt_address','Adresse sur le ticket',{optional:true,type:'textarea',max:190}),
      text('receipt_footer','Pied de page des tickets',{optional:true,type:'textarea',max:190})],
    general:[select('default_service_id','Stock de service par défaut',options(data.warehouses.filter(w=>w.kind!=='bar')),true),
      select('default_bar_id','Bar de service par défaut',options(data.warehouses.filter(w=>w.kind==='bar')),true),
      select('allow_negative','Autoriser le stock de service négatif',flags),select('inventory_second_approval','Ajustement d’inventaire approuvé par un second utilisateur',flags),select('public_menu','Activer le menu public par QR',flags),
      select('pos_lock_minutes','Verrouillage automatique du poste (code PIN)',[['0','Désactivé'],['2','Après 2 min sans activité'],['5','Après 5 min'],['10','Après 10 min'],['15','Après 15 min'],['30','Après 30 min']])],
    exports:[select('paper_width','Largeur du papier',[['58','58 mm'],['80','80 mm']]),
      select('auto_print','Proposer l’impression après encaissement',flags)],
  }
  const siteForm=(section,label)=><Form key={section+config.settings_revision} fields={fields[section]} initial={config}
    button={label} submit={async d=>{
      const values=Object.fromEntries(Object.values(fields).flat().map(f=>[f.name,String(config[f.name]??'')]))
      await mutate('settings',{...values,...d,settings_revision:config.settings_revision})
      await onProfile()
    }}/>
  function privileged(route,Component) {
    return <div className="wide"><RemoteSettings route={route} request={request}>
      {(view,reload)=><Component data={view} mutate={async (...args)=>{
        const result=await mutate(...args)
        if(args[1].action!=='preview')await reload()
        return result
      }}/>}
    </RemoteSettings></div>
  }
  return <div className="settings-workspace">
    <nav className="settings-nav" aria-label="Sections des paramètres">
      {tabs.filter(([, , ,permission])=>permission==='superadmin'?user.is_super_admin:!permission||can(permission)).map(([key,label,icon])=>
        <Button key={key} type="button" aria-current={tab===key?'page':undefined} onClick={()=>setTab(key)}>
          <i className={'fa-solid fa-'+icon} aria-hidden="true"/> {label}
        </Button>)}
    </nav>
    <Grid>
      {tab==='general'&&<>
        <Branding brand={brand} saveBrand={saveBrand}/>
        <Panel title="Point de vente et emplacements" wide>{siteForm('general','Enregistrer les réglages du site')}</Panel>
        <Panel title="Taux de change USD / CDF" wide action={<span className="badge">{data.rate?'1 USD = '+cdf(data.rate):'Taux à renseigner'}</span>}>
          <p>Ventes en {data.sales_currency} · Grand livre en {data.ledger_currency}</p>
          {can('reports')&&<Form fields={[{...date('day','Date'),value:isoDay()},num('rate','CDF pour 1 USD',data.rate??'',0.000001,0.000001)]}
            button="Enregistrer le taux CDF" submit={d=>mutate('rates',{...d,currency:'CDF'})}
            onInput={e=>{if(e.target.name==='rate')setRate(e.target.value)}}/>}
          {!!Number(rate)&&<div className="settings-options settings-rates">{[100,500,1000,5000].map(amount=>
            <section key={amount}><small>{amount.toLocaleString('fr-CD')} USD</small><strong>{cdf(amount*rate)}</strong></section>)}</div>}
        </Panel>
        <BrowserPerformance clearCache={clearCache}/>
      </>}
      {tab==='company'&&<>
        <Panel title="Identité commerciale et tickets" wide>{siteForm('company','Enregistrer l’établissement')}</Panel>
        <Panel title="Clôtures" wide><div className="actions">
          {can('cash')&&<a href="#cash">Clôture de caisse</a>}
          {can('accounting')&&<a href="#accounting">Périodes comptables</a>}
        </div></Panel>
        {user.is_super_admin&&privileged('fiscal',FiscalSettings)}
      </>}
      {tab==='database'&&user.is_super_admin&&privileged('maintenance',DatabaseSettings)}
      {tab==='profile'&&<>
        <Panel title="Mon compte" wide action={<span className="badge">{user.role}</span>}>
          <dl><dt>E-mail</dt><dd>{user.email}</dd><dt>Établissement actif</dt><dd>{config.name}</dd></dl>
          <Form key={user.display_name} fields={[text('display_name','Nom affiché',{value:user.display_name})]} button="Enregistrer mon profil"
            submit={async d=>{await mutate('auth/security',{...d,action:'name'});await onProfile()}}/>
        </Panel>
        <Panel title="Mon apparence" wide><label>Thème sur cet appareil
          <select className="form-control form-control-sm" value={theme} onChange={e=>setTheme(e.target.value)}><option value="light">Clair</option><option value="dark">Sombre</option></select>
        </label></Panel>
      </>}
      {(tab==='users'||tab==='audit')&&can('admin')&&<div className="wide"><RemoteSettings key={tab} route={tab} request={request}>
        {(view,reload)=><Admin data={view} site={site} page={tab} request={request} mutate={async (...args)=>{const result=await mutate(...args);await reload();return result}}/>}
      </RemoteSettings></div>}
      {tab==='security'&&<div className="wide"><RemoteSettings route="auth/security" request={request}>
        {(view,reload)=><Security data={view} request={request} mutate={async (...args)=>{const result=await mutate(...args);await reload();return result}} onProfile={onProfile}/>}
      </RemoteSettings></div>}
      {tab==='alerts'&&<Panel title="Alertes de stock et de péremption" wide><div className="actions">
        {can('reports')&&<a href="#smart">Voir les alertes de réapprovisionnement</a>}
        {can('stock')&&<a href="#expiry">Voir les lots proches de la péremption</a>}
        {can('catalog')&&<a href="#catalog">Modifier les seuils par article</a>}
      </div></Panel>}
      {tab==='notifications'&&<Panel title="Canaux de notification" wide>
        <div className="settings-options">
          <section><h3><i className="fa-solid fa-comment-dots me-1" aria-hidden="true"/>WhatsApp Business</h3><p>Connecteur à configurer côté serveur.</p></section>
          <section><h3><i className="fa-solid fa-envelope me-1" aria-hidden="true"/>E-mail</h3><p>Service d’envoi à configurer côté serveur.</p></section>
        </div>
      </Panel>}
      {tab==='products'&&can('catalog')&&<div className="wide"><RemoteSettings route="catalog" request={request}>
        {view=><ProductOptions data={view}/>}
      </RemoteSettings></div>}
      {tab==='exports'&&<>
        <Panel title="Imprimante thermique" wide>{siteForm('exports','Enregistrer les préférences d’impression')}</Panel>
        {can('catalog')&&<div className="wide"><RemoteSettings route="exports" request={request}>
          {view=><Exports data={view}/>}
        </RemoteSettings></div>}
      </>}
    </Grid>
  </div>
}
