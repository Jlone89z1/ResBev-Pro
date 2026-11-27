import '@fontsource-variable/plus-jakarta-sans'
import {notify} from './lib/notify'
import {ResBevLayout,ErrorToast} from './lib/ResBevLayout'
import React,{Suspense,lazy,useCallback,useEffect,useId,useMemo,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Button,OtpInput,cdf,useDebouncedValue} from './ui'
import 'bootstrap/dist/css/bootstrap.min.css'
import '@fortawesome/fontawesome-free/css/fontawesome.min.css'
import '@fortawesome/fontawesome-free/css/solid.min.css'
import './style.css'
import './theme.css'

function pageModule(load,name) {
  let request
  const preload=()=>request??=load().then(module=>({default:module[name]}))
  const Page=lazy(preload)
  Page.preload=preload
  return Page
}

const Admin=pageModule(()=>import('./admin'),'Admin')
const Cash=pageModule(()=>import('./cash'),'Cash')
const Catalog=pageModule(()=>import('./catalog'),'Catalog')
const Dashboard=pageModule(()=>import('./dashboard'),'Dashboard')
const Kitchen=pageModule(()=>import('./kitchen'),'Kitchen')
const Office=pageModule(()=>import('./office'),'Office')
const POS=pageModule(()=>import('./pos'),'POS')
const Purchase=pageModule(()=>import('./purchase'),'Purchase')
const Reports=pageModule(()=>import('./reports-page'),'Reports')
const Smart=pageModule(()=>import('./replenishment'),'Smart')
const Stock=pageModule(()=>import('./stock-page'),'Stock')
const Accounting=pageModule(()=>import('./advanced'),'Accounting')
const Inventory=pageModule(()=>import('./advanced'),'Inventory')
const UserProfile=pageModule(()=>import('./profile'),'UserProfile')
const ProductHistory=pageModule(()=>import('./product-history'),'ProductHistory')
const Waitstaff=pageModule(()=>import('./waitstaff'),'Waitstaff')
const Settings=pageModule(()=>import('./settings'),'Settings')
const Clients=pageModule(()=>import('./suite'),'Clients')
const Exports=pageModule(()=>import('./suite'),'Exports')
const Invoices=pageModule(()=>import('./suite'),'Invoices')
const Locations=pageModule(()=>import('./suite'),'Locations')
const LotDirectory=pageModule(()=>import('./suite'),'LotDirectory')
const Assets=pageModule(()=>import('./operations'),'Assets')
const Depot=pageModule(()=>import('./operations'),'Depot')

const routes = [
  ['dashboard','Tableau de bord','gauge-high',Dashboard],
  ['pos','Point de vente','cash-register',POS,'pos'],
  ['cash','Comptabilité de caisse','receipt',Cash,'cash'],
  ['kitchen','Cuisine','fire',Kitchen,'kitchen'],
  ['bar','Bar','martini-glass',Kitchen,'bar'],
  ['catalog','Produits','book-open',Catalog,'catalog'],
  ['stock','Stock et lots','boxes-stacked',Stock,'stock'],
  ['product-history','Suivi par produit','magnifying-glass-chart',ProductHistory,['stock','reports']],
  ['depot','Dépôt → bar','right-left',Depot,'stock'],
  ['assets','Matériel et bouteilles vides','chair',Assets,'stock'],
  ['inventory','Réconciliation','clipboard-check',Inventory,'stock'],
  ['purchase','Approvisionnement','truck-ramp-box',Purchase,'purchase'],
  ['smart','Réapprovisionnement','chart-line',Smart,'reports'],
  ['reports','Rapports et analyses','chart-column',Reports,'reports'],
  ['accounting','Comptabilité générale','calculator',Accounting,'accounting'],
  ['waitstaff','Personnel de salle','users',Waitstaff,'waitstaff'],
  ['office','Bureau et équipe','briefcase',Office,'master'],
  ['settings','Paramètres','sliders',Settings,'settings'],
  ['admin','Administration','user-shield',Admin,'admin'],
  ['lots','Répertoire des lots','boxes-stacked',LotDirectory,'stock'],
  ['expiry','Péremptions','calendar-days',LotDirectory,'stock'],
  ['invoices','Facturation','file-invoice',Invoices,'cash'],
  ['clients','Clients','address-book',Clients,'pos'],
  ['locations','Succursales et dépôts','building',Locations,'stock'],
  ['users','Utilisateurs','user-gear',Admin,'admin'],
  ['roles','Rôles et permissions','shield-halved',Admin,'admin'],
  ['audit','Journal d’audit','clipboard-list',Admin,'admin'],
  ['exports','Exports et impressions','print',Exports,'catalog'],
  ['auth/security','Mon compte','user-circle',UserProfile],
]
const menuGroups = [
  ['Accueil',['dashboard']],
  ['Service et ventes',['pos','kitchen','bar','waitstaff','clients']],
  ['Produits et stock',['catalog','stock','lots','expiry','product-history','depot','inventory','assets','locations']],
  ['Achats',['purchase','smart']],
  ['Finance et rapports',['cash','invoices','accounting','reports','exports']],
  ['Administration',['office','admin','users','roles','audit','settings']],
  ['Compte',['auth/security']],
]
const descriptions = {
  dashboard:"Ventes et état du stock de l’établissement actif.",
  settings:'Configuration de l’application et de l’établissement.',
  catalog:'Articles, conditionnements, tarifs CDF et fiches techniques.',
  lots:'Quantités restantes et dates de péremption par emplacement.',
  pos:'Recherche et scan des articles, commandes et encaissements en CDF.',
  purchase:'Fournisseurs, bons de commande et réceptions.',
  invoices:'Tickets émis, aperçu et réimpression.',
  cash:'Encaissements, crédits et clôtures de caisse.',
  accounting:'Journaux, grand livre, balance et états financiers en USD.',
  clients:'Coordonnées, crédit, points existants et historique des achats.',
  inventory:'Campagnes, comptage et validation des écarts.',
  expiry:'Lots périmés et lots à surveiller dans les 30 prochains jours.',
  locations:'Établissement actif et emplacements de stock.',
  users:'Comptes, affectations et sécurité.',
  roles:'Rôles et accès aux modules.',
}
const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()
const newKey=()=>{
  const bytes=crypto.getRandomValues(new Uint8Array(16))
  bytes[6]=(bytes[6]&15)|64
  bytes[8]=(bytes[8]&63)|128
  const h=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
  return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-')
}
const pendingReads=new Map()
function api(route,params={}) {
  const {site,csrf,data,background}=params
  if(data)return fetchApi(route,params)
  const identity=JSON.stringify([route,site,csrf,background===true])
  if(pendingReads.has(identity))return pendingReads.get(identity)
  const request=fetchApi(route,params).finally(()=>pendingReads.delete(identity))
  pendingReads.set(identity,request)
  return request
}

async function fetchApi(route,{site,csrf,data,key,background}) {
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),data?25000:12000)
  const headers = {Accept:'application/json'}
  if(site)headers['X-Site-Id']=site
  if(background)headers['X-Background']='1'
  if(data){
    headers['Content-Type']='application/json'
    if(csrf)headers['X-CSRF-Token']=csrf
    if(key)headers['Idempotency-Key']=key
  }
  try {
    const res=await fetch('./api.php/v1/'+route,{method:data?'POST':'GET',headers,body:data?JSON.stringify(data):undefined,
      cache:'no-store',signal:controller.signal})
    let payload
    try {payload=await res.json()}
    catch(error) {
      if(error.name==='AbortError')throw error
      throw Object.assign(new Error('Réponse inattendue du serveur.'),{status:res.status})
    }
    if(!res.ok)throw Object.assign(new Error(payload.error||'Requête indisponible.'),{status:res.status})
    return payload.data
  } catch(error) {
    if(error.name==='AbortError')throw new Error('Le serveur met trop de temps à répondre.')
    throw error
  } finally {
    clearTimeout(timer)
  }
}

class PageBoundary extends React.Component {
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  render(){
    if(this.state.failed)return <div><ErrorToast message="La page n’a pas pu s’afficher."/><Button type="button" onClick={()=>location.reload()}>Recharger l’application</Button></div>
    return this.props.children
  }
}

function LoadingShell({message='Chargement…'}) {
  return <section className="loading-shell" role="status" aria-label={message}>
    <span className="visually-hidden">{message}</span>
    <div aria-hidden="true"><i/><i/><i/></div>
    <div aria-hidden="true"><i/><i/><i/><i/></div>
  </section>
}

function Brand({logo}={}){return <div className="brand">{logo?<img className="mark settings-brand-image" src={logo} alt=""/>:<span className="mark">R</span>}<div>ResBev<span> Pro</span></div></div>}
function Login({onLogin}) {
  const [busy,setBusy]=useState(false)
  const [challenge,setChallenge]=useState(false)
  const [recovery,setRecovery]=useState(false)
  const [showPassword,setShowPassword]=useState(false)
  const [savedEmail,setSavedEmail]=useState(()=>{
    try {return localStorage.getItem('resbev.login.email')||''}
    catch {return ''}
  })
  const [remember,setRemember]=useState(Boolean(savedEmail))
  const [help,setHelp]=useState(false)
  const emailId=useId()
  const emailField=useRef(null)
  const otpField=useRef(null)
  useEffect(()=>{if(challenge)otpField.current?.focus()},[challenge,recovery])
  return <main className="login">
    <div className="login-card">
    <div className="login-illustration" aria-hidden="true"/>
    <section className="login-panel" aria-labelledby="login-title"><form onSubmit={async e=>{
      e.preventDefault()
      if(busy)return
      setBusy(true)
      const credentials=Object.fromEntries(new FormData(e.currentTarget))
      try {
        const result=await notify.promise(onLogin(credentials),{loading:'Connexion en cours…',success:value=>value?.mfa_required?null:'Connexion réussie',error:reason=>reason instanceof TypeError?'Le serveur est inaccessible. Vérifiez le réseau.':reason.message})
        if(result?.mfa_required){setChallenge(true);return}
        try {
          if(remember)localStorage.setItem('resbev.login.email',credentials.email)
          else localStorage.removeItem('resbev.login.email')
        } catch {
          // Connection remains usable on devices that block browser storage.
        }
      }
      catch {/* La notification est déjà affichée. */}
      finally{setBusy(false)}
    }}>
      <div className="login-heading">
        <h1 id="login-title">{challenge?'Vérifier mon identité':'Bienvenue sur ResBev Pro'}</h1>
        {!challenge&&<p>Gestion des restaurants et boissons</p>}
      </div>
      <div className="login-credentials" hidden={challenge}>
        <div className="login-email">
          <label htmlFor={emailId}>Adresse e-mail</label>
          <div className="input-group input-group-sm">
            <span className="input-group-text" id={emailId+'-prefix'}>@</span>
            <input id={emailId} ref={emailField} className="form-control form-control-sm" name="email" type="email"
              autoComplete="username" defaultValue={savedEmail} aria-describedby={emailId+'-prefix'} required/>
          </div>
        </div>
        <div className="password-field"><label><span>Mot de passe</span><input className="form-control form-control-sm" name="password" type={showPassword?'text':'password'} autoComplete="current-password" required/></label>
        <Button className="btn login-password-toggle" type="button" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword?'Masquer le mot de passe':'Afficher le mot de passe'} aria-pressed={showPassword}><i className={showPassword?'fa-solid fa-eye-slash':'fa-solid fa-eye'} aria-hidden="true"/></Button></div>
      </div>
      {challenge&&<>
        <label><span>{recovery?'Code de secours':'Code à six chiffres'}</span>
          {recovery
            ? <input ref={otpField} className="form-control form-control-sm" name="otp" autoComplete="one-time-code"
                pattern="[0-9a-fA-F]{20}" maxLength={20} required/>
            : <OtpInput inputRef={otpField}/>}
        </label>
        <Button type="button" disabled={busy} onClick={()=>{setRecovery(v=>!v)}}>{recovery?'Utiliser mon application TOTP':'Utiliser un code de secours'}</Button>
        <Button type="button" disabled={busy} onClick={e=>{
          e.currentTarget.form.elements.password.value=''
          setChallenge(false);setRecovery(false);setShowPassword(false)
          requestAnimationFrame(()=>emailField.current?.focus())
        }}>Revenir à la connexion</Button>
      </>}
      {!challenge&&<>
        <div className="login-options">
          <label><input type="checkbox" className="form-check-input" checked={remember} onChange={e=>{
            setRemember(e.target.checked)
            if(!e.target.checked) {
              try {localStorage.removeItem('resbev.login.email');setSavedEmail('')} catch {}
            }
          }}/> Mémoriser mon e-mail</label>
          <Button className="btn btn-link" type="button" aria-expanded={help} aria-controls={emailId+'-help'}
            onClick={()=>setHelp(value=>!value)}>Mot de passe oublié ?</Button>
        </div>
        <p id={emailId+'-help'} className="login-help" hidden={!help}>Contactez l’administrateur de votre établissement pour récupérer l’accès à votre compte.</p>
      </>}

      <Button type="submit" className="btn btn-primary primary" disabled={busy}>{busy?'Connexion en cours…':challenge?'Vérifier le code':'Se connecter'}</Button>
    </form></section>
    </div>
  </main>
}
function PublicMenu({site}) {
  const [data,setData]=useState(null)
  const [error,setError]=useState('')
  useEffect(()=>{api('public/menu?site='+encodeURIComponent(site)).then(setData).catch(e=>setError(e.message))},[site])
  return <main className="public-menu"><Brand/><h1>{data?.site || 'Menu digital'}</h1>
    {error&&<ErrorToast message={error}/>}{data&&<div className="products">{data.offers.map(o=><article className="product" key={o.id}>
      <small>{o.category}</small><strong>{o.name}</strong><span>{o.label}</span><b>{o.current_price_cdf==null?'Prix indisponible':cdf(o.current_price_cdf*(1+o.tax_pct/100))}</b></article>)}</div>}</main>
}

const successMessages={checkout:'Vente encaissée',payments:'Paiement enregistré',orders:'Commande enregistrée'}

function Workspace({profile,setProfile}) {
  const [site,setSite]=useState(()=>String(profile.sites.find(row=>String(row.id)===String(profile.preferences?.preferred_site_id))?.id??profile.sites[0]?.id??''))
  const currentRoute=()=>location.hash.slice(1)||'dashboard'
  const [route,setRoute]=useState(currentRoute)
  const [data,setData]=useState(null)
  const [error,setError]=useState('')
  const [refresh,setRefresh]=useState(0)
  const [responsive,setResponsive]=useState(false)
  const [collapsed,setCollapsed]=useState(false)
  const [scannerRequest,setScannerRequest]=useState(0)
  const [moduleSearch,setModuleSearch]=useState('')
  const moduleQuery=useDebouncedValue(moduleSearch)
  const brandKey='resbev.brand.'+site
  const [brandRevision,setBrandRevision]=useState(0)
  const brand=useMemo(()=>JSON.parse(localStorage.getItem(brandKey)||'{}'),[brandKey,brandRevision])
  function saveBrand(value) {
    localStorage.setItem(brandKey,JSON.stringify(value))
    setBrandRevision(n=>n+1)
  }
  useEffect(()=>{
    const favicon=document.querySelector('link[rel="icon"]')
    if(!favicon)return
    const previous=favicon.getAttribute('href')
    if(brand.favicon)favicon.setAttribute('href',brand.favicon)
    return()=>{if(previous)favicon.setAttribute('href',previous)}
  },[brand.favicon])
  const [theme,setTheme]=useState(()=>profile.preferences?.theme??(localStorage.getItem('resbev.theme')||'light'))
  const [online,setOnline]=useState(navigator.onLine)
  const [queue,setQueue]=useState({key:null,rows:[]})
  const cache=useRef(new Map())
  const flushing=useRef(false)
  const storage='resbev.queue.'+profile.user.id+'.'+site
  const can=permission=>profile.user.role==='admin'||profile.permissions.includes(permission)
  const hasAccess=permission=>!permission||(Array.isArray(permission)?permission.some(can):can(permission))
  const target=routes.find(([path])=>path===route.split('?')[0])
  const blocked=target&&!hasAccess(target[4])
  const active=target&&!blocked?target:routes[0]
  const routeIssue=blocked?'Votre compte ne peut pas ouvrir cette page.':!target?'Cette page est introuvable.':null
  const [page,title,,Page]=active
  const current=page+'@'+site
  const request=useCallback((path,params)=>api(path,{site,csrf:profile.csrf,...params}),[site,profile.csrf])
  const getStored=key=>JSON.parse(localStorage.getItem(key)||'[]')
  const updateQueue=(key,change)=>{
    const next=change(getStored(key))
    localStorage.setItem(key,JSON.stringify(next))
    setQueue({key,rows:next})
  }
  function preparePage(path) {
    const target=routes.find(row=>row[0]===path)
    if(target&&hasAccess(target[4]))target[3].preload().catch(()=>{})
  }
  function go(path){preparePage(path);setRoute(path);location.hash=path;setResponsive(false);setModuleSearch('')}
  useEffect(()=>{document.documentElement.dataset.theme=theme;document.documentElement.dataset.bsTheme=theme;localStorage.setItem('resbev.theme',theme)},[theme])
  useEffect(()=>{const handler=()=>setRoute(currentRoute());window.addEventListener('hashchange',handler);return()=>window.removeEventListener('hashchange',handler)},[])
  useEffect(()=>{
    const handler=()=>setOnline(navigator.onLine)
    window.addEventListener('online',handler);window.addEventListener('offline',handler)
    return()=>{window.removeEventListener('online',handler);window.removeEventListener('offline',handler)}
  },[])
  useEffect(()=>{
    const read=()=>setQueue({key:storage,rows:getStored(storage)})
    read()
    const handler=event=>{if(event.key===storage)read()}
    window.addEventListener('storage',handler)
    return()=>window.removeEventListener('storage',handler)
  },[storage])
  useEffect(()=>{
    let disposed=false
    let latest=0
    async function load(background=false) {
      const attempt=++latest
      try {
        const endpoint=['lots','expiry'].includes(page)?page+'?paged=1&page_size=10':page
        const result=await request(endpoint,{background})
        if(disposed||attempt!==latest)return
        cache.current.set(current,result);setData({key:current,result});setError('')
      }catch(e){
        if(disposed||attempt!==latest)return
        if(e.status===401){setProfile(null);return}
        const cached=cache.current.get(current)
        if(cached)setData({key:current,result:cached})
        setError(e.message)
      }
    }
    setError('')
    Page.preload().catch(()=>{})
    const cached=cache.current.get(current)
    if(cached)setData({key:current,result:cached})
    load()
    const timer=['bar','kitchen','dashboard','pos'].includes(page)?setInterval(()=>{if(document.visibilityState==='visible'&&navigator.onLine)load(true)},10000):null
    return()=>{disposed=true;clearInterval(timer)}
  },[page,current,Page,request,refresh,online,setProfile])
  async function mutate(path,data,key=newKey()) {
    try {
      const result=await notify.promise(request(path,{data,key}),{
        loading:'Enregistrement en cours…',
        success:value=>value?.status==='stale'||path==='catalog/import-kinshasa'?null
          : path==='master'&&data.table==='products'?'Produit enregistré'
          : path==='master'&&data.table==='expenses'?'Dépense enregistrée'
          : path==='admin'&&data.action==='delete_role'?'Rôle supprimé'
          : successMessages[path]??'Opération enregistrée',
      })
      setError('');setRefresh(n=>n+1)
      if(path==='admin'&&data.action==='site')setProfile(await api('auth/me'))
      return result
    } catch(e) {if(e.status===401)setProfile(null);throw e}
  }
  async function flush(entries,manual=false) {
    if(flushing.current)return
    flushing.current=true
    try{
      for(const entry of entries) {
        try{
          await request('orders',{data:entry.data,key:entry.key})
          updateQueue(storage,x=>x.filter(v=>v.key!==entry.key))
          notify.success('Commande synchronisée');setRefresh(v=>v+1)
        }catch(e){
          if(e.status===401){setProfile(null);break}
          if(!e.status||e.status>=500)break
          updateQueue(storage,x=>x.map(v=>v.key===entry.key?{...v,error:e.message}:v))
          if(manual)notify.error(e)
        }
      }
    }finally{flushing.current=false}
  }
  useEffect(()=>{
    if(online&&can('pos')){
      const send=()=>flush(getStored(storage).filter(entry=>!entry.error))
      send()
      const timer=setInterval(send,12000)
      return()=>clearInterval(timer)
    }
  },[storage,online,request])
  async function sendOrder(data) {
    const key=newKey()
    updateQueue(storage,x=>[...x,{key,data}])
    notify.info('Commande enregistrée sur cet appareil. Envoi en attente.')
    if(navigator.onLine)await flush([{key,data}],true)
  }
  async function logout(){
    try {await request('auth/logout',{data:{}});setProfile(null)}
    catch(e){if(e.status===401)setProfile(null);else setError(e.message)}
  }
  const operator=profile.user.display_name||profile.user.email
  const role=profile.user.is_super_admin?'SuperAdmin':({admin:'Administrateur',manager:'Gérant',cashier:'Caissier',waiter:'Serveur',storekeeper:'Magasinier'}[profile.user.role]||profile.user.role)
  return <div className={'layout suite-layout '+(collapsed?'sidebar-collapsed':'')}>
    <a className="skip" href="#resbev-main" onClick={e=>{e.preventDefault();document.getElementById('resbev-main').focus()}}>Aller au contenu</a>
    <aside id="resbev-sidebar" className={'sidebar '+(responsive?'visible':'')}><Brand logo={brand.logo}/>
      <div className="sidebar-identity"><span className="suite-avatar" aria-hidden="true">{operator.slice(0,2).toUpperCase()}</span><div><strong title={operator}>{operator}</strong><small>{role}</small></div></div>
      <input className="form-control form-control-sm module-search" aria-label="Rechercher un module" placeholder="Rechercher un module…" value={moduleSearch}
        onChange={e=>setModuleSearch(e.target.value)} />
      <nav aria-label="Modules">{menuGroups.map(([group,paths])=>{
        const visible=paths.map(path=>routes.find(row=>row[0]===path))
          .filter(([,label,,,permission])=>hasAccess(permission)&&normalize(label).includes(normalize(moduleQuery)))
        return visible.length>0&&<section className="nav-group" key={group} aria-label={group}>
          <h2>{group}</h2>
          {visible.map(([path,label,icon])=><Button key={path} type="button"
            aria-current={page===path?'page':undefined} onPointerEnter={()=>preparePage(path)} onFocus={()=>preparePage(path)} onClick={()=>go(path)}><i className={'fa-solid fa-fw fa-'+icon} aria-hidden="true"/>{label}</Button>)}
        </section>
      })}</nav>
      <div className="user"><Button type="button" onClick={logout}><i className="fa-solid fa-right-from-bracket me-2" aria-hidden="true"/>Se déconnecter</Button></div>
    </aside>
    {responsive&&<Button type="button" className="sidebar-shade" aria-label="Fermer le menu" onClick={()=>setResponsive(false)}/>}
    <main className="main" id="resbev-main" tabIndex="-1">
      <header className="top">
        <Button className="suite-toggle" type="button" onClick={()=>{if(window.innerWidth<=820)setResponsive(v=>!v);else setCollapsed(v=>!v)}}
          aria-controls="resbev-sidebar" aria-label="Afficher ou masquer la navigation"><i className="fa-solid fa-bars" aria-hidden="true"/></Button>
        <select className="form-control form-control-sm" aria-label="Établissement actif" value={site} onChange={e=>{setSite(e.target.value)}}>
          {profile.sites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <span className={'connection '+(!online?'offline':'')}>{online?'En ligne':'Hors ligne'}</span>
        <div className="suite-header-actions">
          {can('pos')&&<Button type="button" aria-label="Scanner un article" onClick={()=>{go('pos');setScannerRequest(n=>n+1)}}><i className="fa-solid fa-barcode" aria-hidden="true"/> <span>Scanner</span></Button>}
          {can('stock')&&<Button type="button" aria-label="Péremptions" onClick={()=>go('expiry')}><i className="fa-solid fa-bell" aria-hidden="true"/></Button>}
          <Button type="button" aria-label={theme==='light'?'Activer le mode sombre':'Activer le mode clair'} onClick={()=>setTheme(t=>t==='light'?'dark':'light')}>
            <i className={'fa-solid '+(theme==='light'?'fa-moon':'fa-sun')} aria-hidden="true"/>
          </Button>
          <Button type="button" className="suite-profile" aria-label="Ouvrir mon compte" onClick={()=>go('auth/security')}>
            <span className="suite-avatar" aria-hidden="true">{(profile.user.display_name||profile.user.email||'R').slice(0,2).toUpperCase()}</span>
            <span>{profile.user.display_name||profile.user.email}</span><small>{profile.user.role}</small>
          </Button>
        </div>
      </header>
      <div className="content">
        <div className="suite-page-heading"><div className="suite-title"><h1>{page==='settings'&&<i className="fa-solid fa-gear me-2" aria-hidden="true"/>}{title}</h1>{descriptions[page]&&<p>{descriptions[page]}</p>}</div>
        <div className="actions">
          <Button type="button" className="btn btn-outline-secondary" onClick={()=>setRefresh(value=>value+1)}>
            <i className="fa-solid fa-arrows-rotate me-1" aria-hidden="true"/>Actualiser la page
          </Button>
        </div>
        </div>
        {routeIssue&&<ErrorToast message={routeIssue}/>}
        {error&&<ErrorToast message={error}/>}
        {data?.key===current ? <PageBoundary key={current}><Suspense fallback={<LoadingShell/>}><Page key={page==='product-history'?current+route:current} {...{data:data.result,mutate,can,request,newKey,page,route,user:profile.user,sites:profile.sites,preferences:profile.preferences??{},modules:routes.filter(([path,,,,permission])=>path!=='auth/security'&&hasAccess(permission)).map(([path,label])=>[path,label]),theme,setTheme,brand,saveBrand,clearCache:()=>{cache.current.clear();setRefresh(n=>n+1)},scannerRequest,onProfile:async()=>setProfile(await api('auth/me')),site,posIdentity:storage,queue:queue.key===storage?queue.rows:[],sendOrder,
          replay:entry=>flush([entry],true),discard:entry=>updateQueue(storage,x=>x.filter(v=>v.key!==entry.key))}}/></Suspense></PageBoundary> :
          !error&&<LoadingShell message="Récupération des données du site…"/>}
      </div>
    </main>
  </div>
}

function App(){
  const [profile,setProfile]=useState(undefined)
  const menu=new URLSearchParams(location.search).get('menu')
  useEffect(()=>{
    if(!menu)api('auth/me').then(setProfile).catch(()=>setProfile(null))
  },[menu])
  useEffect(()=>{
    const listener=event=>{event.preventDefault()}
    window.addEventListener('unhandledrejection',listener)
    return()=>window.removeEventListener('unhandledrejection',listener)
  },[])
  if(menu)return <PublicMenu site={menu}/>
  if(profile===undefined)return <main className="public-menu"><Brand/><LoadingShell/></main>
  if(!profile)return <Login onLogin={async data=>{const result=await api('auth/login',{data});if(result.mfa_required)return result;setProfile(await api('auth/me'))}}/>
  return <Workspace profile={profile} setProfile={setProfile}/>
}

createRoot(document.getElementById('root')).render(<ResBevLayout><App/></ResBevLayout>)
if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{})
