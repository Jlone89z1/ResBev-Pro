import React,{useState} from 'react'
import {Button,DataTable,Form,Panel,date,isoDay,num,save,select,text} from './ui'

const states=[['open','Ouvert'],['progress','En cours'],['closed','Clôturé']]
export const operationKinds=[['delivery','Livraison'],['event','Événement / traiteur'],['equipment','Maintenance'],['message','Communication interne'],
  ['returnable','Consignes'],['supplier_invoice','Facture fournisseur'],['supplier_payment','Paiement fournisseur'],
  ['attendance','Pointage'],['waste','Gaspillage'],['open_bottle','Bouteille ouverte'],['review','Avis client']]

const views = {
  customers:[text('name','Nom'),text('phone','Téléphone',{optional:true}),num('credit_limit','Plafond crédit USD',0)],
  dining_tables:[text('room','Salle',{value:'Salle principale'}),text('name','Nom de la table'),num('seats','Places',4,1,1)],
  suppliers:[text('name','Nom'),text('contact','Interlocuteur',{optional:true}),text('phone','Téléphone',{optional:true}),text('email','E-mail',{optional:true,type:'email'}),
    text('address','Adresse',{optional:true}),text('nif','NIF',{optional:true}),text('rccm','RCCM',{optional:true}),num('lead_days','Délai de livraison (jours)',3,1,1),
    num('payment_days','Délai de paiement (jours)',0,1,0),{...select('currency','Devise de facturation',[['CDF','CDF'],['USD','USD']]),value:'CDF'},{...select('active','Actif',[['1','Oui'],['0','Non']]),value:'1'}],
  expenses:[text('label','Libellé'),text('category','Catégorie'),num('amount','Montant USD'),{...date('incurred_on','Date'),value:isoDay()}],
  employees:[text('name','Nom'),text('position','Poste'),text('contract','Contrat')],
  operations:[select('kind','Type',operationKinds),text('label','Libellé'),text('detail','Détails'),select('status','Statut',states),date('due_on','Échéance',true)],
}
export function Records({title,table,data,columns,mutate,fields=views[table],sections,wide=false,id}) {
  const [editing,setEditing]=useState(null)
  return <Panel id={id} title={title} wide={wide}>
    <Form key={editing?.id||'new'} fields={fields} sections={sections} initial={editing||{}} button={editing?'Mettre à jour':'Ajouter'}
      submit={async data=>{await save(mutate,table,editing?.id)(data);setEditing(null)}}>
      {editing&&<Button className="secondary" type="button" onClick={()=>setEditing(null)}>Annuler la modification</Button>}
    </Form>
    <DataTable data={data} columns={columns} actions={row=><Button type="button" onClick={()=>setEditing(row)}><i className="fa-solid fa-pen me-1" aria-hidden="true"/>Modifier</Button>}/>
  </Panel>
}
