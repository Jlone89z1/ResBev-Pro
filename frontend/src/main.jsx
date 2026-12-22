import '@fontsource-variable/plus-jakarta-sans'
import {notify} from './lib/notify'
import {ResBevLayout,ErrorToast} from './lib/ResBevLayout'
import React,{Suspense,lazy,useCallback,useEffect,useId,useMemo,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Button,OtpInput,cdf,useDebouncedValue} from './ui'
import 'bootstrap/dist/css/bootstrap.min.css'
import '@fortawesome/fontawesome-free/css/fontawesome.min.css'
import '@fortawesome/fontawesome-free/css/solid.min.css'
import {Brand,ResBevLayout as WorkspaceChrome} from './components/ResBevLayout'
import {CommandPalette} from './design/components'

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
const DesignSystem=pageModule(()=>import('./design-system'),'DesignSystem')
const Company=pageModule(()=>import('./admin'),'Company')

const routes = [
  ['dashboard','Tableau de bord','gauge-high',Dashboard],
  ['pos','Point de vente','cash-register',POS,'pos'],
  ['cash','Comptabilité de caisse','receipt',Cash,'cash'],
  ['kitchen','Cuisine','fire',Kitchen,'kitchen'],
  ['bar','Bar','martini-glass',Kitchen,'bar'],
  ['catalog','Produits','book-open',Catalog,'catalog'],
  ['stock','Stock et lots','boxes-stacked',Stock,'stock'],
  ['product-history','Suivi par produit','magnifying-glass-chart',ProductHistory,['stock','reports']],
  ['depot','Transferts','right-left',Depot,'stock'],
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
  ['company','Entreprise','building-columns',Company,'admin'],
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
  ['design-system','Design system','palette',DesignSystem,'admin'],
]
// Pages sans appel d'API (contenu statique).
const staticPages=new Set(['design-system'])
const menuGroups = [
  ['Principal',['dashboard']],
  ['Ventes',['pos','clients','cash','invoices']],
  ['Stock',['catalog','stock','lots','expiry','product-history','depot','inventory','assets','locations','purchase','smart']],
  ['Restaurant',['pos?section=tables','kitchen','bar']],
  ['Finance',['office?section=expenses','accounting','reports','reports?section=result','exports']],
  ['Personnel',['waitstaff','office?section=staff','office']],
  ['Admin',['admin','company','users','roles','audit','settings?section=notifications','settings','design-system']],
  ['Compte',['auth/security']],
]
const sectionLinks = {
  'pos?section=tables':['Tables','table-cells'],
  'office?section=expenses':['Dépenses','wallet'],
  'office?section=staff':['Employés','users'],
  'reports?section=result':['Revenus et dépenses','chart-line'],
  'settings?section=notifications':['Notifications','bell'],
}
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
  'design-system':'Couleurs, typographies et composants de référence de l’interface.',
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
    <div className="login-illustration"><Brand/><p>Gestion des restaurants et boissons</p></div>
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
function PublicVerify({code}) {
  const [data,setData]=useState(null)
  const [error,setError]=useState('')
  useEffect(()=>{api('public/verify?code='+encodeURIComponent(code)).then(setData).catch(e=>setError(e.message))},[code])
  return <main className="public-menu public-verify"><Brand/><h1>Vérification de facture</h1>
    {!data&&!error&&<LoadingShell message="Vérification…"/>}
    {error&&<p className="verify-result verify-bad" role="alert">{error}</p>}
    {data&&<section className={'verify-result '+(data.status==='refunded'?'verify-warn':'verify-ok')}>
      <h2>{data.status==='refunded'?'Facture authentique, annulée par un avoir':'Facture authentique'}</h2>
      <dl><dt>Numéro</dt><dd>{data.number}</dd><dt>Émetteur</dt><dd>{data.company}{data.nif&&' · NIF '+data.nif}</dd>
        <dt>Établissement</dt><dd>{data.site}</dd><dt>Date</dt><dd>{data.issued_at}</dd>
        <dt>Montant TTC</dt><dd>{data.currency==='CDF'?cdf(data.total):data.total+' USD'}</dd>
        {data.credit_note&&<><dt>Avoir</dt><dd>{data.credit_note} du {data.refunded_at}</dd></>}</dl>
      <p>Comparez ces informations avec le document qui vous a été remis.</p></section>}
  </main>
}

function PublicMenu({site}) {
  const [data,setData]=useState(null)
  const [error,setError]=useState('')
  useEffect(()=>{api('public/menu?site='+encodeURIComponent(site)).then(setData).catch(e=>setError(e.message))},[site])
  return <main className="public-menu"><Brand/><h1>{data?.site || 'Menu digital'}</h1>
    {error&&<ErrorToast message={error}/>}
    {!data&&!error&&<LoadingShell message="Chargement du menu…"/>}
    {data?.offers.length===0&&<p className="empty">Aucun article disponible pour le moment.</p>}
    {data&&<div className="products">{data.offers.map(o=><article className="product" key={o.id}>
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
  // Permissions de l'établissement actif (un compte peut avoir un rôle différent selon le site).
  const access=profile.site_access?.[site]
  const can=permission=>access?access.role==='admin'||access.permissions.includes(permission):profile.user.role==='admin'||profile.permissions.includes(permission)
  const mfaGate=!!profile.user.mfa_setup_required
  const hasAccess=permission=>!permission||(Array.isArray(permission)?permission.some(can):can(permission))
  const target=routes.find(([path])=>path===(mfaGate?'auth/security':route.split('?')[0]))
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
    const target=routes.find(row=>row[0]===path.split('?')[0])
    if(target&&hasAccess(target[4]))target[3].preload().catch(()=>{})
  }
  function go(path){preparePage(path);setRoute(path);location.hash=path;setResponsive(false);setModuleSearch('')}
  useEffect(()=>{document.documentElement.dataset.theme=theme;document.documentElement.dataset.bsTheme=theme;localStorage.setItem('resbev.theme',theme)},[theme])
  useEffect(()=>{const handler=()=>{setRoute(currentRoute());setResponsive(false)};window.addEventListener('hashchange',handler);return()=>window.removeEventListener('hashchange',handler)},[])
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
        const result=staticPages.has(page)?{}:await request(endpoint,{background})
        if(disposed||attempt!==latest)return
        cache.current.set(current,result);setData({key:current,result});setError('')
      }catch(e){
        if(disposed||attempt!==latest)return
        if(e.status===401){setProfile(null);return}
        if(e.status===423){setProfile(p=>({...p,locked:true}));return}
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
    } catch(e) {if(e.status===401)setProfile(null);if(e.status===423)setProfile(p=>({...p,locked:true}));throw e}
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
    if(online&&can('pos')&&!mfaGate){
      const send=()=>flush(getStored(storage).filter(entry=>!entry.error))
      send()
      const timer=setInterval(send,12000)
      return()=>clearInterval(timer)
    }
  },[storage,online,request,mfaGate])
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
  const siteRole=access?.role??profile.user.role
  const role=profile.user.is_super_admin?'SuperAdmin':({admin:'Administrateur',gerant:'Gérant',caissier:'Caissier',serveur:'Serveur',magasinier:'Magasinier',comptable:'Comptable',barman:'Barman',cuisinier:'Cuisinier'}[siteRole]||siteRole)
  async function lock(){
    try {await request('auth/lock',{data:{}});setProfile(p=>({...p,locked:true}))}
    catch(e){if(e.status===401)setProfile(null);else setError(e.message)}
  }
  const activeSite=profile.sites.find(row=>String(row.id)===site)
  useIdleLock(Number(profile.user.has_pin)?Number(activeSite?.pos_lock_minutes||0):0,lock)
  const navigation=<>
      <input className="form-control form-control-sm module-search" aria-label="Rechercher un module" placeholder="Rechercher un module…" value={moduleSearch}
        onChange={e=>setModuleSearch(e.target.value)} />
      <nav aria-label="Modules">{menuGroups.map(([group,paths])=>{
        const visible=paths.map(path=>{
          const root=routes.find(row=>row[0]===path.split('?')[0])
          const [label,icon]=sectionLinks[path]??root.slice(1,3)
          return [path,label,icon,root[3],root[4]]
        })
          .filter(([,label,,,permission])=>hasAccess(permission)&&normalize(label).includes(normalize(moduleQuery)))
        return visible.length>0&&<section className="nav-group" key={group} aria-label={group}>
          <h2>{group}</h2>
          {visible.map(([path,label,icon])=><Button key={path} type="button" data-nav-tone={{pos:'success',cash:'warning',reports:'violet',audit:'danger'}[path]}
            aria-current={(route===path||(!sectionLinks[route]&&page===path))?'page':undefined} onPointerEnter={()=>preparePage(path)} onFocus={()=>preparePage(path)} onClick={()=>go(path)}><i className={'fa-solid fa-fw fa-'+icon} aria-hidden="true"/>{label}</Button>)}
        </section>
      })}</nav>
  </>
  const tools=<>
        <select className="form-control form-control-sm" aria-label="Établissement actif" value={site} onChange={e=>{setSite(e.target.value)}}>
          {profile.sites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <span className={'connection '+(!online?'offline':'')}>{online?'En ligne':'Hors ligne'}</span>
        <div className="suite-header-actions">
          <Button type="button" aria-label="Actualiser la page" onClick={()=>setRefresh(value=>value+1)}><i className="fa-solid fa-arrows-rotate" aria-hidden="true"/></Button>
          {can('pos')&&<Button type="button" aria-label="Scanner un article" onClick={()=>{go('pos');setScannerRequest(n=>n+1)}}><i className="fa-solid fa-barcode" aria-hidden="true"/> <span>Scanner</span></Button>}
          {can('stock')&&<Button type="button" aria-label="Péremptions" onClick={()=>go('expiry')}><i className="fa-solid fa-bell" aria-hidden="true"/></Button>}
          {!!Number(profile.user.has_pin)&&<Button type="button" aria-label="Verrouiller le poste" title="Verrouiller le poste" onClick={lock}><i className="fa-solid fa-lock" aria-hidden="true"/></Button>}
          <div className="rb-theme-choice" role="group" aria-label="Thème">
            {[['light','Mode clair'],['dark','Mode sombre']].map(([mode,label])=><Button key={mode} className="rb-theme-dot" data-mode={mode}
              aria-label={label} title={label} aria-pressed={theme===mode} onClick={()=>setTheme(mode)}/>)}
          </div>
          <Button type="button" className="suite-profile" aria-label="Ouvrir mon compte" onClick={()=>go('auth/security')}>
            <span className="suite-avatar" aria-hidden="true">{(profile.user.display_name||profile.user.email||'R').slice(0,2).toUpperCase()}</span>
            <span>{profile.user.display_name||profile.user.email}</span><small>{role}</small>
          </Button>
        </div>
  </>
  return <WorkspaceChrome title={title} subtitle={descriptions[page]} active={page} logo={brand.logo}
    operator={operator} role={role} period={activeSite?.fiscal_period} navigation={navigation} tools={tools} contacts={{...brand,footerPhone:brand.footerPhone||activeSite?.receipt_phone}}
    open={responsive} collapsed={collapsed} onClose={()=>setResponsive(false)} onLogout={logout}
    onToggle={()=>{if(window.innerWidth<1024)setResponsive(v=>!v);else setCollapsed(v=>!v)}}>
        <CommandPalette items={routes.filter(([path,,,,permission])=>hasAccess(permission)).map(([path,label,icon])=>({id:path,label,icon,group:menuGroups.find(([,paths])=>paths.includes(path))?.[0]}))} onSelect={item=>go(item.id)}/>
        {mfaGate&&<ErrorToast message="La double authentification est exigée sur votre compte. Activez-la ci-dessous pour accéder aux autres pages."/>}
        {routeIssue&&<ErrorToast message={routeIssue}/>}
        {error&&<ErrorToast message={error}/>}
        {data?.key===current ? <PageBoundary key={current}><Suspense fallback={<LoadingShell/>}><Page key={page==='product-history'?current+route:current} {...{data:data.result,mutate,can,request,newKey,page,route,user:profile.user,sites:profile.sites,preferences:profile.preferences??{},modules:routes.filter(([path,,,,permission])=>path!=='auth/security'&&hasAccess(permission)).map(([path,label])=>[path,label]),theme,setTheme,brand,saveBrand,clearCache:()=>{cache.current.clear();setRefresh(n=>n+1)},scannerRequest,onProfile:async()=>setProfile(await api('auth/me')),site,posIdentity:storage,queue:queue.key===storage?queue.rows:[],sendOrder,
          replay:entry=>flush([entry],true),discard:entry=>updateQueue(storage,x=>x.filter(v=>v.key!==entry.key))}}/></Suspense></PageBoundary> :
          !error&&<LoadingShell message="Récupération des données du site…"/>}
  </WorkspaceChrome>
}

/** Verrouille le poste après N minutes sans clavier, souris ni toucher (0 = désactivé). */
function useIdleLock(minutes,onLock) {
  const latest=useRef(onLock)
  latest.current=onLock
  useEffect(()=>{
    if(!minutes)return
    let last=Date.now()
    const touch=()=>{last=Date.now()}
    const events=['pointerdown','keydown','wheel','touchstart']
    events.forEach(name=>window.addEventListener(name,touch,{passive:true}))
    const timer=setInterval(()=>{if(Date.now()-last>=minutes*60000){last=Date.now();latest.current()}},15000)
    return()=>{clearInterval(timer);events.forEach(name=>window.removeEventListener(name,touch))}
  },[minutes])
}

function LockScreen({profile,onUnlock,onLogout}) {
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const name=profile.user.display_name||profile.user.email
  return <main className="login rb-lock">
    <div className="login-card">
    <div className="login-illustration"><Brand/><p>Poste protégé par code PIN</p></div>
    <section className="login-panel" aria-labelledby="lock-title"><form className="rb-lock-form" onSubmit={async e=>{
      e.preventDefault()
      const form=e.currentTarget
      setBusy(true);setError('')
      try {await onUnlock(new FormData(form).get('pin'))}
      catch(err){if(err.status===401)await onLogout();else{setError(err.message);form.reset()}}
      finally{setBusy(false)}
    }}>
      <div className="login-heading"><h1 id="lock-title"><i className="fa-solid fa-lock me-2" aria-hidden="true"/>Poste verrouillé</h1>
        <p>Session de <strong>{name}</strong>. Saisissez votre code PIN pour reprendre.</p></div>
      <label className="rb-field"><span className="form-label">Code PIN</span>
        <input className="form-control rb-input rb-pin" name="pin" type="password" inputMode="numeric" pattern="[0-9]{4,6}" maxLength={6}
          autoComplete="off" autoFocus required aria-describedby="lock-help"/></label>
      <small id="lock-help" className="rb-help">5 erreurs ferment la session.</small>
      {error&&<p className="rb-lock-error" role="alert">{error}</p>}
      <Button type="submit" className="btn btn-primary primary" disabled={busy}>{busy?'Vérification…':'Déverrouiller'}</Button>
      <Button type="button" className="secondary" onClick={onLogout}>Changer d’utilisateur</Button>
    </form></section>
    </div>
  </main>
}

function App(){
  const [profile,setProfile]=useState(undefined)
  const menu=new URLSearchParams(location.search).get('menu')
  const verify=new URLSearchParams(location.search).get('verify')
  useEffect(()=>{
    if(!menu&&!verify)api('auth/me').then(setProfile).catch(()=>setProfile(null))
  },[menu,verify])
  useEffect(()=>{
    const listener=event=>{event.preventDefault()}
    window.addEventListener('unhandledrejection',listener)
    return()=>window.removeEventListener('unhandledrejection',listener)
  },[])
  if(verify)return <PublicVerify code={verify}/>
  if(menu)return <PublicMenu site={menu}/>
  if(profile===undefined)return <main className="public-menu"><Brand/><LoadingShell/></main>
  if(!profile)return <Login onLogin={async data=>{const result=await api('auth/login',{data});if(result.mfa_required)return result;setProfile(await api('auth/me'))}}/>
  if(profile.locked)return <LockScreen profile={profile} onUnlock={async pin=>{await api('auth/unlock',{data:{pin},csrf:profile.csrf});setProfile(await api('auth/me'))}}
    onLogout={async()=>{try{await api('auth/logout',{data:{},csrf:profile.csrf})}catch{}setProfile(null)}}/>
  return <Workspace profile={profile} setProfile={setProfile}/>
}

createRoot(document.getElementById('root')).render(<ResBevLayout><App/></ResBevLayout>)
if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{})
