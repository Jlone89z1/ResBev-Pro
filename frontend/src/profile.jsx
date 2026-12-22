import {ErrorToast} from './lib/ResBevLayout'
import React,{useEffect,useState} from 'react'
import {Security} from './advanced'
import {Button,DataTable,FoldPanel,Form,Grid,Panel,options,select,text} from './ui'

const tabs=[
  ['profile','Mon profil','user'],['access','Mes accès','building-lock'],
  ['security','Ma sécurité','shield-halved'],['sessions','Mes sessions','desktop'],
  ['activity','Mon activité','clock-rotate-left'],
]
const operationLabels={
  'order.create':'Commande créée','order.cancel':'Commande annulée','payment.complete':'Encaissement validé',
  'cash.open':'Caisse ouverte','cash.close':'Caisse clôturée','credit.settled':'Crédit réglé',
}
const themeChoices=[['light','Clair'],['dark','Sombre']]

function PersonalActivity({request,site}) {
  const [state,setState]=useState({})
  useEffect(()=>{
    let active=true
    request('auth/activity').then(data=>{if(active)setState({data})},error=>{if(active)setState({error:error.message})})
    return()=>{active=false}
  },[request])
  if(state.error)return <ErrorToast message={state.error}/>
  if(!state.data)return <p role="status">Chargement de l’activité…</p>
  return <Grid>
    <Panel title="Connexions enregistrées" wide>
      <DataTable data={state.data.connections} columns={['created_at','last_seen','revoked_at']}/>
    </Panel>
    <Panel title={'Mes opérations · '+(site?.name??'Établissement actif')} wide>
      <DataTable data={state.data.operations.map(entry=>({...entry,action:operationLabels[entry.action]}))} columns={['created_at','action','entity']}/>
    </Panel>
  </Grid>
}

export function UserProfile({data,request,mutate,onProfile,user,sites,site,preferences,theme,setTheme,modules}) {
  const [tab,setTab]=useState(user.mfa_setup_required?'security':'profile')
  const location=sites.find(row=>String(row.id)===String(site))
  const preferred=sites.find(row=>String(row.id)===String(preferences.preferred_site_id))
  return <div className="settings-workspace account-workspace">
    <nav className="settings-nav" aria-label="Sections de mon compte">
      {tabs.map(([key,label,icon])=><Button key={key} type="button" aria-current={tab===key?'page':undefined} onClick={()=>setTab(key)}>
        <i className={'fa-solid fa-'+icon} aria-hidden="true"/> {label}
      </Button>)}
    </nav>
    {tab==='profile'&&<Grid>
      <Panel title="Identité" wide action={<span className="badge">{user.role}</span>}>
        <p>{user.email}</p>
        <Form key={user.display_name} fields={[text('display_name','Nom affiché',{value:user.display_name})]} button="Enregistrer mon profil"
          submit={async values=>{await mutate('auth/security',{...values,action:'name'});await onProfile()}}/>
      </Panel>
      <Panel title="Préférences du compte" wide>
        <Form key={JSON.stringify(preferences)} fields={[select('theme','Thème',themeChoices),
          select('preferred_site_id','Établissement à ouvrir à la connexion',options(sites),true)]}
          initial={{theme:preferences.theme??theme,preferred_site_id:preferred?.id}} button="Enregistrer mes préférences"
          submit={async values=>{await mutate('auth/security',{...values,action:'preferences'});setTheme(values.theme);await onProfile()}}/>
      </Panel>
    </Grid>}
    {tab==='access'&&<Grid>
      <FoldPanel title="Établissements autorisés" storageKey="my-sites"><ul>{sites.map(row=><li key={row.id}>{row.name} {String(row.id)===String(site)&&<span className="badge">Actif</span>}</li>)}</ul></FoldPanel>
      <FoldPanel title="Modules accessibles" storageKey="my-modules"><ul className="account-modules">
        {modules.map(([path,label])=><li key={path}><a href={'#'+path}>{label}</a></li>)}
      </ul></FoldPanel>
    </Grid>}
    {(tab==='security'||tab==='sessions')&&<Security key="security" section={tab} {...{data,request,mutate,onProfile}}/>}
    {tab==='activity'&&<PersonalActivity key={site} request={request} site={location}/>}
  </div>
}
