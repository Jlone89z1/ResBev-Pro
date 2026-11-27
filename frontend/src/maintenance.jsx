import {ErrorToast} from './lib/ResBevLayout'
import React,{useState} from 'react'
import {Button,DataTable,Form,Panel,date,text,usd} from './ui'

const password=text('password','Mot de passe actuel',{type:'password'})
const confirmation=phrase=>text('confirmation','Saisir '+phrase,{max:40})

export function FiscalSettings({data,mutate}) {
  const [preview,setPreview]=useState(null)
  return <>
    <Panel title="Clôture d’exercice" wide>
      <Form fields={[date('starts_on','Début de l’exercice'),date('ends_on','Fin de l’exercice')]} button="Calculer les totaux"
        submit={async values=>{setPreview(null);setPreview(await mutate('fiscal',{...values,action:'preview'}))}}/>
      {preview&&<>
        <p>Du {preview.starts_on} au {preview.ends_on} · {preview.period_count} période(s) · {preview.entry_count} écriture(s)</p>
        <dl><dt>Débits</dt><dd>{usd(preview.debit)}</dd><dt>Crédits</dt><dd>{usd(preview.credit)}</dd>
          <dt>Résultat de l’exercice</dt><dd>{usd(preview.net_result)}</dd></dl>
        {Number(preview.balanced)?<Form key={preview.preview_key} fields={[password,confirmation('CLOTURER')]} button="Clôturer l’exercice"
          submit={async values=>{
            await mutate('fiscal',{...values,action:'close',starts_on:preview.starts_on,ends_on:preview.ends_on,preview_key:preview.preview_key})
            setPreview(null)
          }}/>:<ErrorToast message="Les débits et les crédits ne sont pas équilibrés."/>}
      </>}
    </Panel>
    <Panel title="Exercices clôturés" wide>
      <DataTable data={data.closures} columns={['starts_on','ends_on','entry_count','debit','credit','net_result','closed_at']}/>
    </Panel>
  </>
}

export function DatabaseSettings({data,mutate}) {
  const [file,setFile]=useState(null)
  return <>
    <Panel title="Connexion à la base" wide>
      <dl><dt>État</dt><dd>Connectée</dd><dt>Base</dt><dd>{data.connection.name}</dd><dt>Version du serveur</dt><dd>{data.connection.version}</dd></dl>
      {!data.backup_configured&&<p role="status">Renseignez <code>maintenance_backup_key</code> dans le fichier de configuration privé.</p>}
    </Panel>
    <Panel title="Sauvegardes des données d’exploitation" wide>
      <p>Les sauvegardes couvrent les opérations de tous les établissements. Téléchargez une copie pour la conserver hors du serveur.</p>
      {data.backup_configured&&<Form fields={[password,confirmation('SAUVEGARDER')]} button="Créer une sauvegarde"
        submit={values=>mutate('maintenance',{...values,action:'backup'})}/>}
      <DataTable data={data.backups} columns={['id','kind','created_at','bytes']} actions={row=>
        <a className="btn btn-solid btn-sm" href={'./api.php/v1/maintenance/download?id='+row.id}>Télécharger</a>}/>
    </Panel>
    {data.backup_configured&&<>
      <Panel title="Restaurer les données d’exploitation" wide>
        <p>Cette opération remplace les données d’exploitation de tous les établissements et crée une sauvegarde avant restauration.</p>
        <label>Fichier JSON signé <input type="file" accept=".json,application/json" className="form-control form-control-sm"
          onChange={event=>setFile(event.target.files[0]??null)}/></label>
        {file&&<Form fields={[password,confirmation('RESTAURER')]} button="Restaurer le fichier"
          submit={async values=>{
            if(file.size>6*1024*1024)throw new Error('Fichier trop volumineux.')
            let backup
            try {backup=JSON.parse(await file.text())} catch {throw new Error('Le fichier JSON est illisible.')}
            await mutate('maintenance',{...values,action:'restore',payload:backup?.payload,signature:backup?.signature})
          }}/>}
      </Panel>
      <Panel title="Vider les données d’exploitation" wide>
        <p>Efface les ventes, factures, caisses, opérations de stock, achats et écritures de tous les établissements. Les comptes, le catalogue, les paramètres et l’audit sont conservés.</p>
        <Form fields={[password,confirmation('VIDER')]} button="Sauvegarder et vider"
          submit={values=>mutate('maintenance',{...values,action:'purge'})}/>
      </Panel>
    </>}
  </>
}
