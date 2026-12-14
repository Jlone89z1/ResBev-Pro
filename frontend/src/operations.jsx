import {ErrorToast} from './lib/ResBevLayout'
import React,{useState} from 'react'
import {Button,DataTable,Form,Grid,Panel,num,options,select,text} from './ui'

export const locationKinds=[['depot','Dépôt'],['bar','Bar'],['kitchen','Cuisine'],['room','Salle'],['office','Bureau'],['other','Autre']]
const assetKinds=[['empty_bottle','Bouteilles vides'],['notebook','Cahiers'],['glass','Verres'],['tray','Plateaux'],['chair','Chaises'],['table','Tables'],['other','Autre matériel']]
const movementKinds=[['entry','Entrée'],['transfer','Transfert'],['return','Retour fournisseur'],['breakage','Casse'],['loss','Perte'],['consume','Consommation'],['count','Comptage et ajustement']]
const label=(pairs,value)=>pairs.find(([key])=>key===value)?.[1]||value

export function Assets({data,mutate,can}) {
  const [edit,setEdit]=useState(null)
  const [mode,setMode]=useState('entry')
  const locations=options(data.warehouses,w=>w.name+' · '+label(locationKinds,w.kind))
  const fields=[select('item_id','Article',options(data.items,r=>r.code+' · '+r.name)),
    select('warehouse_id','Emplacement',locations),num('qty',mode==='count'?'Quantité physique':'Quantité','',1,mode==='count'?0:1),text('reference','Motif ou référence')]
  if(mode==='transfer')fields.splice(2,0,select('target_id','Destination',locations))
  return <Grid>
    <Panel title={edit?'Modifier le matériel':'Ajouter du matériel'}>
      <Form key={edit?.id||'new'} initial={edit||{}} fields={[text('code','Code'),text('name','Désignation'),select('category','Catégorie',assetKinds),num('min_qty','Seuil par emplacement',0,1)]}
        submit={async d=>{await mutate('assets',{...d,action:'item',id:edit?.id});setEdit(null)}}>
        {edit&&<Button type="button" className="secondary" onClick={()=>setEdit(null)}>Annuler</Button>}
      </Form>
      <DataTable data={data.items.map(r=>({...r,category:label(assetKinds,r.category)}))} columns={['code','name','category','min_qty']}
        actions={r=><Button onClick={()=>setEdit(data.items.find(i=>i.id===r.id))}>Modifier</Button>}/>
    </Panel>
    <Panel title="Mouvement de matériel">
      <p>Utilisez une référence fournisseur pour les retours de bouteilles vides.</p>
      <label><span>Type de mouvement</span><select className="form-control form-control-sm" value={mode} onChange={e=>setMode(e.target.value)}>
        {movementKinds.filter(([code])=>code!=='count'||can('stock.validate')).map(([code,name])=><option key={code} value={code}>{name}</option>)}
      </select></label>
      <Form key={mode} fields={fields} submit={d=>mutate('assets',{...d,action:'move',kind:mode})}/>
    </Panel>
    <Panel title="Quantités par emplacement" wide>
      <DataTable data={data.levels.map(r=>({...r,category:label(assetKinds,r.category),status:Number(r.qty)<=Number(r.min_qty)?'Sous le seuil':'Disponible'}))}
        columns={['code','name','category','warehouse','qty','min_qty','status']}/>
    </Panel>
    <Panel title="Journal du matériel" wide>
      <DataTable data={data.moves.map(r=>({...r,kind:label(movementKinds,r.kind)}))}
        columns={['id','created_at','name','kind','warehouse','target','qty','delta','balance','target_balance','reference','email']}/>
    </Panel>
  </Grid>
}

export function Depot({data,request,mutate,can}) {
  const [source,setSource]=useState('')
  const [lines,setLines]=useState([])
  const [selected,setSelected]=useState(null)
  const [error,setError]=useState('')
  const places=data.warehouses.filter(w=>Number(w.active??1))
  const available=data.stock.filter(p=>String(p.warehouse_id)===source)
  const name=id=>data.warehouses.find(w=>String(w.id)===String(id))?.name
  async function open(row,step=null) {
    try {setSelected({...row,step,lines:(await request('depot?id='+row.id)).lines});setError('')}
    catch(e){setError(e.message)}
  }
  async function act(payload) {
    await mutate('depot',payload)
    setSelected(null)
  }
  return <Grid>
    <Panel title="Préparer un transfert" wide>
      <p>Trois étapes : la demande ne bouge pas le stock, l’expédition le sort de l’emplacement source (il est alors « en transit »), la réception le fait entrer à destination. « Transférer immédiatement » fait les trois d’un coup.</p>
      <label><span>Emplacement source</span><select className="form-control form-control-sm" value={source} onChange={e=>{setSource(e.target.value);setLines([])}}>
        <option value="">Sélectionner</option>{places.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}
      </select></label>
      {source&&<>
        <Form key={source} fields={[select('product_id','Article disponible',options(available,p=>p.name+' · '+Number(p.qty)+' '+p.base_unit)),num('qty','Quantité dans l’unité de stock','',0.001,0.001)]}
          button="Ajouter au bon" submit={d=>{
            const product=available.find(p=>String(p.id)===d.product_id)
            if(!product || Number(d.qty)>Number(product.qty))throw Error('Quantité supérieure au stock transférable.')
            if(lines.some(l=>l.product_id===d.product_id))throw Error('Cet article est déjà dans le bon.')
            setLines([...lines,{...d,name:product.name,base_unit:product.base_unit}])
          }}/>
        <DataTable data={lines} columns={['name','qty','base_unit']} actions={r=><Button onClick={()=>setLines(lines.filter(i=>i.product_id!==r.product_id))}>Retirer</Button>}/>
        {!!lines.length&&<TransferSubmit places={places.filter(w=>String(w.id)!==source)} submit={async (d,action)=>{
          const result=await mutate('depot',{...d,action,warehouse_id:source,lines})
          setLines([])
          await open({id:result.id,status:result.status,source:name(source),target:name(d.target_id)})
        }}/>}
      </>}
    </Panel>
    <Panel title="En transit" wide>
      <DataTable data={data.in_transit.map(r=>({...r,transfer_id:'DB-'+r.transfer_id}))} columns={['transfer_id','source','target','name','qty','base_unit','value']}/>
    </Panel>
    <Panel title="Bons de transfert" wide>
      <DataTable data={data.transfers.map(r=>({...r,requested_email:r.email}))} columns={['id','created_at','status','source','target','reference','requested_email','shipped_email','received_email','note']}
        actions={r=><>
          <Button onClick={()=>open(r)}>Détail</Button>
          {r.status==='requested'&&<Button onClick={()=>open(r,'ship')}>Expédier</Button>}
          {r.status==='shipped'&&<Button onClick={()=>open(r,'receive')}>Réceptionner</Button>}
          {(r.status==='requested'||(r.status==='shipped'&&can('stock.validate')))&&<Button onClick={()=>open(r,'cancel')}>Annuler</Button>}
        </>}/>
      {error&&<ErrorToast message={error}/>}
    </Panel>
    {selected&&<Panel title={'Bon DB-'+selected.id+' · '+(selected.source||'')+' → '+(selected.target||'')} wide>
      <DataTable data={selected.lines.map(l=>({...l,requested_qty:l.qty}))} columns={['name','requested_qty','shipped','received','base_unit']}/>
      {selected.step==='ship'&&<Form fields={selected.lines.map(l=>num('q'+l.product_id,'Expédié · '+l.name,Number(l.qty),0.001,0))}
        button="Confirmer l’expédition" submit={d=>act({action:'ship',id:selected.id,lines:selected.lines.map(l=>({product_id:l.product_id,qty:d['q'+l.product_id]}))})}/>}
      {selected.step==='receive'&&<Form fields={[...selected.lines.map(l=>num('q'+l.product_id,'Reçu · '+l.name,Number(l.shipped),0.001,0)),
        text('note','Motif en cas d’écart (casse, manquant…)',{optional:true})]}
        button="Confirmer la réception" submit={d=>act({action:'receive',id:selected.id,note:d.note,lines:selected.lines.map(l=>({product_id:l.product_id,qty:d['q'+l.product_id]}))})}/>}
      {selected.step==='cancel'&&<Form fields={[text('reason','Motif de l’annulation')]} button={selected.status==='shipped'?'Annuler et remettre en stock source':'Annuler la demande'}
        submit={d=>act({action:'cancel',id:selected.id,reason:d.reason})}/>}
      <Button onClick={()=>setSelected(null)}>Fermer</Button>
    </Panel>}
  </Grid>
}

function TransferSubmit({places,submit}) {
  const [mode,setMode]=useState('request')
  return <Form fields={[select('target_id','Emplacement destinataire',options(places,w=>w.name+' · '+label(locationKinds,w.kind))),text('reference','Référence du bon'),text('note','Note',{optional:true})]}
    button={mode==='request'?'Demander le transfert':'Transférer immédiatement'} submit={d=>submit(d,mode)}>
    <div className="tabs">{[['request','En trois étapes'],['direct','Immédiat']].map(([k,l])=><Button key={k} className={k===mode?'active':''} onClick={()=>setMode(k)}>{l}</Button>)}</div>
  </Form>
}
