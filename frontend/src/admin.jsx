import {requestConfirmation} from './lib/notify'
import React,{useEffect,useMemo,useState} from 'react'
import {EmptyState,ErrorState,Skeleton} from './design/components'
import QRCode from 'qrcode'
import {Button,DataTable,FoldPanel,FoldSection,Form,Grid,Panel,date,options,select,text,downloadCsv} from './ui'

const yesNo=[['0','Non'],['1','Oui']]

/** Double authentification d'un compte : active, exigée mais pas encore activée, ou absente. */
const mfaState=user=>Number(user.mfa)?(Number(user.mfa_required)?'Active (exigée)':'Active'):Number(user.mfa_required)?'Exigée, à activer':'Non'

const auditColumns=['created_at','email','action','entity','payload','ip']

/** Journal d'audit filtré et paginé par le serveur (établissement actif). */
function AuditPanel({initial,request}) {
  const empty={action:'',user_id:'',from:'',to:'',q:''}
  const [filters,setFilters]=useState(empty)
  const [page,setPage]=useState(1)
  const [size,setSize]=useState(50)
  const [view,setView]=useState(initial?.total!=null?initial:null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const query=useMemo(()=>{
    const params=new URLSearchParams(Object.entries(filters).filter(([,v])=>v))
    params.set('page',page);params.set('page_size',size)
    return 'audit?'+params
  },[filters,page,size])
  useEffect(()=>{
    let active=true
    setBusy(true)
    request(query).then(result=>{if(active){setView(result);setError('')}}).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setBusy(false)})
    return()=>{active=false}
  },[query,request])
  const change=(key,value)=>{setFilters(f=>({...f,[key]:value}));setPage(1)}
  const rows=view?.audit??[]
  return <Panel title="Journal d’audit" wide action={<Button type="button" disabled={!rows.length} onClick={()=>downloadCsv('journal-audit',rows)}>Exporter la page en CSV</Button>}>
    <div className="fields directory-filters">
      <label>Action<select className="form-control form-control-sm" value={filters.action} onChange={e=>change('action',e.target.value)}><option value="">Toutes</option>
        {(view?.actions??[]).map(v=><option key={v}>{v}</option>)}</select></label>
      <label>Utilisateur<select className="form-control form-control-sm" value={filters.user_id} onChange={e=>change('user_id',e.target.value)}><option value="">Tous</option>
        {(view?.users??[]).map(u=><option key={u.id} value={u.id}>{u.email}</option>)}</select></label>
      <label>Du<input className="form-control form-control-sm" type="date" value={filters.from} onChange={e=>change('from',e.target.value)}/></label>
      <label>Au<input className="form-control form-control-sm" type="date" min={filters.from||undefined} value={filters.to} onChange={e=>change('to',e.target.value)}/></label>
      <label>Recherche<input className="form-control form-control-sm" type="search" maxLength={80} placeholder="Référence, contenu…" value={filters.q} onChange={e=>change('q',e.target.value)}/></label>
    </div>
    {error&&<ErrorState title="Journal indisponible">{error}</ErrorState>}
    {!view&&!error&&<Skeleton lines={4}/>}
    {view&&<>
      <p aria-live="polite">{busy?'Mise à jour…':view.total+' événement'+(view.total>1?'s':'')+' dans cet établissement.'}</p>
      {rows.length?<DataTable data={rows} columns={auditColumns} pagination={{page:view.page,size:view.size,total:view.total,count:rows.length,busy,onPage:setPage,onSize:value=>{setSize(value);setPage(1)}}}/>
        :<EmptyState icon="magnifying-glass" title="Aucun événement">Aucune action ne correspond à ces filtres.</EmptyState>}
    </>}
  </Panel>
}

/** Fiche légale de l'entreprise et politique de sécurité (administrateur). */
export function Company({data,mutate}) {
  const company=data.company
  const fields=[text('name','Nom usuel'),text('legal_name','Raison sociale',{optional:true}),text('rccm','RCCM',{optional:true}),
    text('id_nat','Identification nationale',{optional:true}),text('nif','Numéro impôt (NIF)',{optional:true}),
    text('address','Adresse du siège',{optional:true,type:'textarea',max:190}),text('phone','Téléphone',{optional:true}),text('email','E-mail',{optional:true,type:'email'}),
    select('mfa_required_admin','Double authentification obligatoire pour les administrateurs',yesNo)]
  return <Grid>
    <Panel title="Fiche entreprise" wide action={<span className="rb-badge" data-tone="neutral">Révision {company.settings_revision}</span>}>
      <p>Ces informations servent aux factures et documents légaux de tous les établissements de l’entreprise.</p>
      <Form key={company.settings_revision} initial={{...company,mfa_required_admin:String(Number(company.mfa_required_admin))}} fields={fields}
        button="Enregistrer la fiche entreprise" submit={d=>mutate('admin',{...d,action:'company',settings_revision:String(company.settings_revision)})}/>
    </Panel>
    <Panel title="Établissements de l’entreprise">
      <DataTable data={data.sites.map(s=>({...s,pos_lock_minutes:Number(s.pos_lock_minutes)?s.pos_lock_minutes+' min':'Désactivé'}))} columns={['name','pos_lock_minutes']}/>
      <p>Le verrouillage automatique du poste se règle dans <a href="#settings">Paramètres</a> de chaque établissement.</p>
    </Panel>
  </Grid>
}

export function Admin({data,mutate,site,page,request}) {
  const publicMenu=new URL(window.location.href)
  publicMenu.hash=''
  publicMenu.search='?menu='+site
  const [qr,setQr]=useState('')
  useEffect(()=>{let disposed=false;QRCode.toDataURL(publicMenu.href,{margin:2,width:224}).then(url=>{if(!disposed)setQr(url)}).catch(()=>{});return()=>{disposed=true}},[site])
  const team=options(data.directory,'email')
  const roles=options(data.roleDirectory,'label','code')
  const [editing,setEditing]=useState(null)
  async function setMfaPolicy(user) {
    const required=!Number(user.mfa_required)
    const question=required
      ?'Exiger la double authentification pour '+user.email+' ? '+(Number(user.mfa)?'Ce compte l’a déjà activée et ne pourra plus la désactiver.':'À sa prochaine connexion, ce compte devra l’activer avant d’accéder aux autres pages.')
      :'Ne plus exiger la double authentification pour '+user.email+' ? '+(Number(user.mfa)?'Elle reste active tant que l’utilisateur ne la désactive pas.':'')
    if(await requestConfirmation(question.trim()))await mutate('admin',{action:'mfa_policy',user_id:user.id,required:required?'1':'0'}).catch(()=>{})
  }
  return <Grid>
    {page==='admin'&&<Panel title="Établissements">
      <Form fields={[text('name','Nom du nouvel établissement')]} submit={d=>mutate('admin',{...d,action:'site'})}/>
      <p><a href="#settings">Paramètres de cet établissement</a></p>
      {Number(data.site.public_menu)===1&&<><p><a href={publicMenu.href} target="_blank" rel="noreferrer">Ouvrir le menu digital du site</a></p>{qr&&<p><img width="144" height="144" alt="QR code du menu digital" src={qr}/><br/><a download="menu-resbev.png" href={qr}>Télécharger le QR du menu</a></p>}</>}
    </Panel>}
    {(page==='admin'||page==='users')&&<FoldPanel title="Équipe et accès" storageKey="access" wide action={<span className="rb-badge" data-tone="neutral">{(data.directory||[]).length} compte{(data.directory||[]).length>1?'s':''}</span>}>
      <FoldSection title="Comptes" storageKey="access.accounts" defaultOpen>
        <DataTable data={(data.directory||[]).map(u=>({...u,mfa:mfaState(u),pin:Number(u.pin)?'Oui':'Non'}))} columns={['email','display_name','role','active','mfa','pin']} actions={r=><>
          <Button onClick={()=>setEditing(r)}>Modifier</Button>
          <Button onClick={()=>setMfaPolicy(r)}>{Number(r.mfa_required)?'Ne plus exiger la 2FA':'Exiger la 2FA'}</Button>
        </>}/>
        {editing&&<Form key={editing.id} initial={editing} fields={[text('email','E-mail',{type:'email'}),text('display_name','Nom affiché',{optional:true}),select('role','Rôle',roles)]}
          button="Enregistrer le compte" submit={async d=>{await mutate('admin',{...d,user_id:editing.id,action:'user_edit'});setEditing(null)}}>
          <Button type="button" className="secondary" onClick={()=>setEditing(null)}>Annuler</Button>
        </Form>}
      </FoldSection>
      <FoldSection title="Créer un compte" storageKey="access.create" defaultOpen>
        <Form initial={{mfa_required:'0'}} fields={[text('email','Adresse e-mail',{type:'email'}),text('password','Mot de passe (12 caractères minimum)',{type:'password'}),select('role','Rôle',roles),select('mfa_required','Exiger la double authentification',yesNo)]}
          submit={d=>mutate('admin',{...d,action:'user'})}/>
      </FoldSection>
      <FoldSection title="Affectation à cet établissement" storageKey="access.site">
        <Form fields={[select('user_id','Compte à affecter au site',team)]} button="Affecter" submit={d=>mutate('admin',{...d,action:'assign'})}/>
        <Form fields={[select('user_id','Compte rattaché',options(data.users,'email'))]} button="Retirer du site" submit={d=>mutate('admin',{...d,action:'unassign'})}/>
      </FoldSection>
      <FoldSection title="Rôle sur cet établissement" storageKey="access.site-role">
        <p>Un compte peut avoir un rôle différent selon l’établissement, par exemple caissier ici et gérant ailleurs.</p>
        <Form fields={[select('user_id','Compte rattaché',options(data.users,'email')),select('role','Rôle sur ce site',roles,true)]} button="Appliquer le rôle du site"
          submit={d=>mutate('admin',{...d,action:'site_role'})}/>
        <DataTable data={(data.users||[]).map(u=>({...u,site_role:u.site_role||'Rôle principal'}))} columns={['email','role','site_role','active']}/>
      </FoldSection>
      <FoldSection title="Sécurité et statut des comptes" storageKey="access.security">
        <Form fields={[select('user_id','Compte',team),select('action','Action de sécurité',[['revoke_sessions','Révoquer toutes les sessions'],['reset_mfa','Réinitialiser la double authentification']])]}
          button="Appliquer" submit={async d=>{if(await requestConfirmation('Appliquer cette action au compte sélectionné ?'))return mutate('admin',d);return false}}/>
        <Form fields={[select('user_id','Compte',team),select('active','Actif',yesNo)]} button="Changer le statut" submit={d=>mutate('admin',{...d,action:'user_status'})}/>
        <Form fields={[select('user_id','Compte',team),text('password','Nouveau mot de passe',{type:'password'})]} button="Réinitialiser" submit={d=>mutate('admin',{...d,action:'reset'})}/>
      </FoldSection>
    </FoldPanel>}
    {(page==='admin'||page==='roles')&&<FoldPanel title="Permissions par rôle" storageKey="permissions" wide>
      <Form fields={[select('role','Rôle',roles),select('permission','Permission',['catalog','stock','stock.validate','purchase','pos','cancel','kitchen','bar','cash','reports','master','accounting','settings','waitstaff'].map(v=>[v,v])),
        select('enabled','Activer',yesNo)]} submit={d=>mutate('admin',{...d,action:'role'})}/>
      <Form fields={[text('code','Code du nouveau rôle'),text('label','Libellé')]} button="Créer le rôle" submit={d=>mutate('admin',{...d,action:'create_role'})}/>
      <DataTable data={data.roleDirectory} columns={['code','label']} actions={r=>!Number(r.builtin)&&<Button onClick={async()=>{if(await requestConfirmation('Supprimer ce rôle personnalisé ?'))mutate('admin',{action:'delete_role',code:r.code})}}>Supprimer</Button>}/>
      <DataTable data={data.roles} columns={['role','permission']}/>
    </FoldPanel>}
    {(page==='admin'||page==='audit')&&request&&<AuditPanel initial={page==='audit'?data:null} request={request}/>}
  </Grid>
}
