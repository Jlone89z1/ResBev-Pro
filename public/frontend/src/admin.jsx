import {requestConfirmation} from './lib/notify'
import React,{useEffect,useState} from 'react'
import QRCode from 'qrcode'
import {Button,DataTable,Form,Grid,Panel,date,options,select,text,downloadCsv} from './ui'

const yesNo=[['0','Non'],['1','Oui']]

function AuditPanel({audit}) {
  const [action,setAction]=useState('')
  const [user,setUser]=useState('')
  const [from,setFrom]=useState('')
  const [to,setTo]=useState('')
  const rows=audit.filter(r=>(!action||r.action===action)&&(!user||r.email===user)&&(!from||r.created_at.slice(0,10)>=from)&&(!to||r.created_at.slice(0,10)<=to))
  return <Panel title="Journal d’audit" wide action={<Button type="button" disabled={!rows.length} onClick={()=>downloadCsv('journal-audit',rows)}>Exporter CSV</Button>}>
    <div className="fields directory-filters">
      <label>Action<select className="form-control form-control-sm" value={action} onChange={e=>setAction(e.target.value)}><option value="">Toutes</option>
        {[...new Set(audit.map(r=>r.action))].sort().map(v=><option key={v}>{v}</option>)}</select></label>
      <label>Utilisateur<select className="form-control form-control-sm" value={user} onChange={e=>setUser(e.target.value)}><option value="">Tous</option>
        {[...new Set(audit.map(r=>r.email))].sort().map(v=><option key={v}>{v}</option>)}</select></label>
      <label>Du<input className="form-control form-control-sm" type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
      <label>Au<input className="form-control form-control-sm" type="date" min={from||undefined} value={to} onChange={e=>setTo(e.target.value)}/></label>
    </div>
    <p>Filtres appliqués aux 250 derniers événements de cet établissement.</p>
    <DataTable data={rows} columns={['created_at','email','action','entity','payload','ip']}/>
  </Panel>
}

export function Admin({data,mutate,site,page}) {
  const publicMenu=new URL(window.location.href)
  publicMenu.hash=''
  publicMenu.search='?menu='+site
  const [qr,setQr]=useState('')
  useEffect(()=>{let disposed=false;QRCode.toDataURL(publicMenu.href,{margin:2,width:224}).then(url=>{if(!disposed)setQr(url)}).catch(()=>{});return()=>{disposed=true}},[site])
  const team=options(data.directory,'email')
  const roles=options(data.roleDirectory,'label','code')
  const [editing,setEditing]=useState(null)
  return <Grid>
    {page==='admin'&&<Panel title="Établissements">
      <Form fields={[text('name','Nom du nouvel établissement')]} submit={d=>mutate('admin',{...d,action:'site'})}/>
      <p><a href="#settings">Paramètres de cet établissement</a></p>
      {Number(data.site.public_menu)===1&&<><p><a href={publicMenu.href} target="_blank" rel="noreferrer">Ouvrir le menu digital du site</a></p>{qr&&<p><img width="144" height="144" alt="QR code du menu digital" src={qr}/><br/><a download="menu-resbev.png" href={qr}>Télécharger le QR du menu</a></p>}</>}
    </Panel>}
    {(page==='admin'||page==='users')&&<Panel title="Équipe et accès" wide>
      <Form fields={[text('email','Adresse e-mail',{type:'email'}),text('password','Mot de passe (12 caractères minimum)',{type:'password'}),select('role','Rôle',roles)]}
        submit={d=>mutate('admin',{...d,action:'user'})}/>
      <DataTable data={data.directory} columns={['email','display_name','role','active','mfa']} actions={r=><Button onClick={()=>setEditing(r)}>Modifier</Button>}/>
      {editing&&<Form key={editing.id} initial={editing} fields={[text('email','E-mail',{type:'email'}),text('display_name','Nom affiché',{optional:true}),select('role','Rôle',roles)]}
        button="Enregistrer le compte" submit={async d=>{await mutate('admin',{...d,user_id:editing.id,action:'user_edit'});setEditing(null)}}>
        <Button type="button" className="secondary" onClick={()=>setEditing(null)}>Annuler</Button>
      </Form>}
      <Form fields={[select('user_id','Compte à affecter au site',team)]} button="Affecter" submit={d=>mutate('admin',{...d,action:'assign'})}/>
      <Form fields={[select('user_id','Compte rattaché',options(data.users,'email'))]} button="Retirer du site" submit={d=>mutate('admin',{...d,action:'unassign'})}/>
      <Form fields={[select('user_id','Compte',team),select('action','Action de sécurité',[['revoke_sessions','Révoquer toutes les sessions'],['reset_mfa','Réinitialiser la double authentification']])]}
        button="Appliquer" submit={async d=>{if(await requestConfirmation('Appliquer cette action au compte sélectionné ?'))return mutate('admin',d);return false}}/>
      <Form fields={[select('user_id','Compte',team),select('active','Actif',yesNo)]} button="Changer le statut" submit={d=>mutate('admin',{...d,action:'user_status'})}/>
      <Form fields={[select('user_id','Compte',team),text('password','Nouveau mot de passe',{type:'password'})]} button="Réinitialiser" submit={d=>mutate('admin',{...d,action:'reset'})}/>
    </Panel>}
    {(page==='admin'||page==='roles')&&<Panel title="Permissions par rôle" wide>
      <Form fields={[select('role','Rôle',roles),select('permission','Permission',['catalog','stock','stock.validate','purchase','pos','cancel','kitchen','bar','cash','reports','master','accounting','settings','waitstaff'].map(v=>[v,v])),
        select('enabled','Activer',yesNo)]} submit={d=>mutate('admin',{...d,action:'role'})}/>
      <Form fields={[text('code','Code du nouveau rôle'),text('label','Libellé')]} button="Créer le rôle" submit={d=>mutate('admin',{...d,action:'create_role'})}/>
      <DataTable data={data.roleDirectory} columns={['code','label']} actions={r=>!Number(r.builtin)&&<Button onClick={async()=>{if(await requestConfirmation('Supprimer ce rôle personnalisé ?'))mutate('admin',{action:'delete_role',code:r.code})}}>Supprimer</Button>}/>
      <DataTable data={data.roles} columns={['role','permission']}/>
    </Panel>}
    {(page==='admin'||page==='audit')&&<AuditPanel audit={data.audit}/>}
  </Grid>
}
