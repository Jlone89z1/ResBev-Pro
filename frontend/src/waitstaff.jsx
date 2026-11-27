import {ErrorToast} from './lib/ResBevLayout'
import React,{useEffect,useState} from 'react'
import {Button,DataTable,Form,Grid,Panel,cdf,date,options,select,text} from './ui'

export function Waitstaff({data,mutate,request}) {
  const [editing,setEditing]=useState(null)
  const [range,setRange]=useState(null)
  const [report,setReport]=useState(null)
  const [error,setError]=useState('')
  useEffect(()=>{
    if(!range)return
    let current=true
    request('waitstaff?'+new URLSearchParams(range))
      .then(result=>{if(current){setReport(result);setError('')}})
      .catch(err=>{if(current)setError(err.message)})
    return()=>{current=false}
  },[range,request,data])
  const period=report||data
  return <Grid>
    <Panel title={editing?'Modifier la fiche':'Ajouter au personnel de salle'} wide>
      <Form key={editing?.id||'new'} fields={[
        text('code','Code de service'),text('name','Nom affiché'),text('phone','Téléphone',{optional:true}),
        select('user_id','Compte de connexion du site',options(data.accounts,r=>r.display_name?r.display_name+' · '+r.email:r.email),true),
        {...select('active','Statut',[['1','Actif'],['0','Inactif']]),value:'1'},
      ]} initial={editing||{}} button="Enregistrer la fiche" submit={async d=>{
        await mutate('waitstaff',{...d,id:editing?.id});setEditing(null)
      }}>
        {editing&&<Button className="secondary" type="button" onClick={()=>setEditing(null)}>Annuler la modification</Button>}
      </Form>
    </Panel>
    <Panel title="Équipe de salle" wide>
      <DataTable data={data.staff} columns={['code','name','phone','email','active']}
        actions={r=><Button onClick={()=>setEditing(r)}>Modifier</Button>}/>
    </Panel>
    <Panel title="Suivi des commandes et des ventes" wide>
      <Form fields={[{...date('from','Commandes créées du'),value:period.from},{...date('to','Au'),value:period.to}]}
        button="Appliquer les dates" submit={async d=>{
          setReport(await request('waitstaff?'+new URLSearchParams(d)));setRange(d)
        }}/>
      {error&&<ErrorToast message={error}/>}
      <DataTable data={period.summary.map(r=>({...r,staff_revenue:cdf(r.revenue_cdf)}))}
        columns={['code','name','orders_count','open_count','paid_count','cancelled_count','staff_revenue']}/>
    </Panel>
  </Grid>
}
