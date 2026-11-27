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

export function Depot({data,request,mutate}) {
  const [source,setSource]=useState('')
  const [lines,setLines]=useState([])
  const [selected,setSelected]=useState(null)
  const [error,setError]=useState('')
  const available=data.stock.filter(p=>String(p.warehouse_id)===source)
  const bars=data.warehouses.filter(w=>w.kind==='bar')
  const depots=data.warehouses.filter(w=>w.kind==='depot')
  return <Grid>
    <Panel title="Préparer un transfert de boissons" wide>
      {!bars.length&&<p>Créez un emplacement de type Bar dans <a href="#stock">Stocks → Dépôts</a>.</p>}
      <label><span>Dépôt source</span><select className="form-control form-control-sm" value={source} onChange={e=>{setSource(e.target.value);setLines([])}}>
        <option value="">Sélectionner</option>{depots.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}
      </select></label>
      {source&&<>
        <Form key={source} fields={[select('product_id','Boisson disponible',options(available,p=>p.name+' · '+p.qty+' '+p.base_unit)),num('qty','Quantité dans l’unité de stock','',0.001,0.001)]}
          button="Ajouter au bon" submit={d=>{
            const product=available.find(p=>String(p.id)===d.product_id)
            if(!product || Number(d.qty)>Number(product.qty))throw Error('Quantité supérieure au stock transférable.')
            if(lines.some(l=>l.product_id===d.product_id))throw Error('Cette boisson est déjà dans le bon.')
            setLines([...lines,{...d,name:product.name,base_unit:product.base_unit}])
          }}/>
        <DataTable data={lines} columns={['name','qty','base_unit']} actions={r=><Button onClick={()=>setLines(lines.filter(i=>i.product_id!==r.product_id))}>Retirer</Button>}/>
        {!!lines.length&&<Form fields={[select('target_id','Bar destinataire',options(bars)),text('reference','Référence du bon')]} button="Valider le transfert"
          submit={async d=>{
            const result=await mutate('depot',{...d,warehouse_id:source,lines})
            setLines([])
            const detail=await request('depot?id='+result.id)
            setSelected({id:result.id,lines:detail.lines})
          }}/>}
      </>}
    </Panel>
    <Panel title="Bons de transfert" wide>
      <DataTable data={data.transfers} columns={['id','created_at','source','target','reference','email']}
        actions={r=><Button onClick={async()=>{try{setSelected({id:r.id,lines:(await request('depot?id='+r.id)).lines});setError('')}catch(e){setError(e.message)}}}>Détail</Button>}/>
      {error&&<ErrorToast message={error}/>}
    </Panel>
    {selected&&<Panel title={'Bon DB-'+selected.id} wide><DataTable data={selected.lines} columns={['name','qty','base_unit']}/></Panel>}
  </Grid>
}
