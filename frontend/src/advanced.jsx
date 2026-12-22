import {requestConfirmation} from './lib/notify'
import {ErrorToast} from './lib/ResBevLayout'
import React,{useEffect,useState} from 'react'
import QRCode from 'qrcode'
import {Button,DataTable,Form,Grid,Panel,Summary,date,isoDay,num,options,select,text,usd} from './ui'

export function Security({data,request,mutate,onProfile,section}) {
  const [setup,setSetup]=useState(null)
  const [qr,setQr]=useState('')
  const [codes,setCodes]=useState([])
  const password=text('password','Mot de passe actuel',{type:'password'})
  const otp=text('otp','Code à six chiffres',{type:'otp'})
  const apply=(action)=>async d=>{
    const result=await mutate('auth/security',{...d,action})
    if(action==='enroll'){
      setSetup(result)
      setQr(await QRCode.toDataURL(result.uri,{width:220,margin:2}))
    }
    if(action==='confirm'){setSetup(null);setQr('');setCodes(result.recovery_codes)}
    if(action==='name')await onProfile()
  }
  return <Grid>
    {!section&&<Panel title="Profil"><Form fields={[text('display_name','Nom affiché',{value:data.display_name})]} submit={apply('name')}/></Panel>}
    {section!=='sessions'&&<>
    <Panel title="Modifier mon mot de passe">
      <Form fields={[password,text('new_password','Nouveau mot de passe (12 caractères minimum)',{type:'password'})]} submit={apply('password')}/>
    </Panel>
    <Panel title="Double authentification" wide>
      <p>{Number(data.mfa)?'Application d’authentification activée.':'Associez une application d’authentification TOTP.'}</p>
      {!!codes.length&&<div className="note"><p>Conservez ces codes en lieu sûr. Chaque code fonctionne une seule fois.</p>
        <ul>{codes.map(code=><li key={code}><code>{code}</code></li>)}</ul><Button onClick={async()=>{setCodes([]);await onProfile?.()}}>J’ai enregistré les codes</Button></div>}
      {!!Number(data.mfa_required)&&<p>{Number(data.mfa)?'Elle est exigée sur ce compte : elle ne peut pas être désactivée.':'Elle est exigée sur ce compte.'}</p>}
      {Number(data.mfa)?!Number(data.mfa_required)&&<Form fields={[password,otp]} button="Désactiver avec confirmation" submit={apply('disable')}/>:
        setup?<><p>Scannez le QR ou saisissez la clé dans votre application.</p>
          {qr&&<img src={qr} alt="QR d’activation de la double authentification" width="180" height="180"/>}
          <p><code>{setup.secret}</code></p>
          <Form fields={[password,otp]} button="Confirmer l’activation" submit={apply('confirm')}>
            <Button type="button" className="secondary" onClick={()=>{setSetup(null);setQr('')}}>Annuler</Button>
          </Form></>:
          <Form fields={[password]} button="Générer la clé TOTP" submit={apply('enroll')}/>}
    </Panel>
    </>}
    {section!=='sessions'&&<Panel title="Code PIN du poste" wide action={<span className="rb-badge" data-tone={Number(data.pin)?'success':'neutral'}>{Number(data.pin)?'PIN défini':'Aucun PIN'}</span>}>
      <p>Le code PIN déverrouille votre poste après une pause, sans retaper le mot de passe. Après 5 erreurs, la session est fermée.</p>
      <Form key={'pin'+data.pin} fields={[password,text('pin','Nouveau code PIN (4 à 6 chiffres)',{type:'password',inputMode:'numeric',pattern:'[0-9]{4,6}',autoComplete:'off'})]}
        button={Number(data.pin)?'Changer le code PIN':'Définir le code PIN'} submit={async d=>{await apply('pin')(d);await onProfile?.()}}/>
      {!!Number(data.pin)&&<Form key="clear-pin" fields={[password]} button="Supprimer le code PIN" submit={async d=>{await apply('clear_pin')(d);await onProfile?.()}}/>}
    </Panel>}
    {section!=='security'&&<Panel title="Sessions actives" wide action={<Button onClick={()=>apply('revoke_others')({})}>Révoquer les autres sessions</Button>}>
      <DataTable data={data.sessions} columns={['created_at','last_seen','ip']}
        actions={s=>s.id===data.current?'Cette session':<Button onClick={()=>apply('revoke')({id:s.id})}>Révoquer</Button>}/>
    </Panel>}
  </Grid>
}

const campaignStates={counting:'Comptage',submitted:'En validation',posted:'Ajusté',cancelled:'Annulé'}
const countStates={to_count:'À compter',first_count:'1er comptage fait',mismatch:'Écart à arbitrer',counted:'Compté',arbitrated:'Arbitré'}
export function Inventory({data,mutate,request,can}) {
  const [id,setId]=useState('')
  const [detail,setDetail]=useState({lines:[]})
  const [report,setReport]=useState(null)
  const lines=detail.lines
  const selected=data.campaigns.find(c=>String(c.id)===String(id))
  const [scanned,setScanned]=useState('')
  const [error,setError]=useState('')
  useEffect(()=>{
    let active=true
    if(id)request('inventory?id='+id).then(x=>{if(active){setDetail(x);setError('')}}).catch(e=>{if(active)setError(e.message)})
    return()=>{active=false}
  },[id,data,request])
  const double=Number(selected?.double_count)
  const blind=selected?.state==='counting'
  const remaining=lines.filter(l=>!['counted','arbitrated'].includes(l.count_status)).length
  const rows=lines.map(l=>({...l,count_status:countStates[l.count_status]||l.count_status}))
  const columns=blind?['sku','name','base_unit','count_status',double?'my_count':'counted']
    :['sku','name','base_unit',...(double?['count1','count2']:[]),'counted','expected','difference','unit_cost','value']
  const values=blind?null:lines.reduce((t,l)=>{const v=Number(l.value||0);return v>0?{...t,gain:t.gain+v}:{...t,loss:t.loss+v}},{gain:0,loss:0})
  async function openReport(){try{setReport(await request('inventory/report?id='+id))}catch(e){setError(e.message)}}
  return <Grid>
    <Panel title="Ouvrir une campagne" wide>
      <Form fields={[text('title','Intitulé'),select('warehouse_id','Dépôt',options(data.warehouses)),
        select('product_id','Article ciblé (vide pour tous les articles suivis)',options(data.products,p=>p.sku+' · '+p.name),true),
        {...select('double_count','Double comptage (deux personnes, arbitrage en cas d’écart)',[['0','Non'],['1','Oui']]),value:'0'}]}
        submit={async d=>setId((await mutate('inventory',{action:'create',...d})).id)}/>
      {data.second_approval&&<p>Les écarts sont approuvés par un autre utilisateur que celui qui a compté ou soumis (Paramètres → Général).</p>}
    </Panel>
    <Panel title="Campagnes" wide>
      <DataTable data={data.campaigns.map(c=>({...c,status:campaignStates[c.state],gain_value:c.gain_value??'—',loss_value:c.loss_value??'—'}))}
        columns={['id','title','warehouse','status','created_email','submitted_email','posted_email','gain_value','loss_value']}
        actions={c=><Button onClick={()=>{setDetail({lines:[]});setReport(null);setId(c.id);setScanned('')}}>Ouvrir</Button>}/>
    </Panel>
    {selected&&<Panel title={selected.title+(double?' · double comptage':'')} wide action={<>
      {!blind&&<Button onClick={openReport}>Rapport imprimable</Button>}
      <Button onClick={()=>csv('inventaire-'+id,rows,columns)}>Exporter CSV</Button></>}>
      {error&&<ErrorToast message={error}/>}
      {blind&&<>
        <p>{remaining} ligne(s) à terminer. Le stock théorique{double?' et les comptages des autres':''} restent masqués pendant le comptage.</p>
        <Form fields={[text('sku','Code article (scanner ou saisir)')]} button="Trouver l’article"
          submit={d=>{const l=lines.find(r=>r.sku===d.sku.trim());if(!l)throw Error('Article absent de cette campagne.');setScanned(l.product_id)}}/>
        <Form key={String(scanned)} fields={[{...select('product_id','Article',options(lines,l=>l.name+' · '+l.base_unit+(double?' · '+countStates[l.count_status]:''),'product_id')),value:scanned},num('counted','Quantité comptée','',0.001)]}
          button={double?'Enregistrer mon comptage':'Saisir le comptage'} submit={d=>mutate('inventory',{action:'count',id,...d})}/>
        <Button className="primary" disabled={remaining>0||!lines.length} onClick={()=>mutate('inventory',{action:'submit',id})}>Soumettre à validation</Button>
      </>}
      {!blind&&values&&<div className="metrics">
        <Summary label="Excédents" value={usd(values.gain)} caption="Valeur au coût moyen"/>
        <Summary label="Manquants" value={usd(values.loss)} caption="Valeur au coût moyen"/>
        <Summary label="Écart net" value={usd(values.gain+values.loss)} caption={selected.state==='posted'?'Ajustement enregistré':'À approuver'}/>
      </div>}
      {selected.state==='submitted'&&can('stock.validate')&&<div className="actions">
        <Button className="primary" onClick={async()=>{if(await requestConfirmation('Approuver et enregistrer les écarts dans le stock ?'))mutate('inventory',{action:'post',id})}}>Approuver et ajuster</Button>
        <Button onClick={()=>mutate('inventory',{action:'reopen',id})}>Rouvrir pour recompter</Button>
      </div>}
      {['counting','submitted'].includes(selected.state)&&can('stock.validate')&&<p><Button onClick={async()=>{if(await requestConfirmation('Annuler cette campagne ?'))mutate('inventory',{action:'cancel',id})}}>Annuler la campagne</Button></p>}
      <DataTable data={rows} columns={columns}/>
    </Panel>}
    {report&&<section className="panel wide invoice receipt inventory-report">
      <header className="panel-head"><h2>Rapport d’inventaire CAMP-{report.campaign.id}</h2><div className="actions no-print">
        <Button onClick={()=>window.print()}>Imprimer / PDF</Button><Button onClick={()=>setReport(null)}>Fermer</Button></div></header>
      <p><strong>{report.establishment}</strong> · {report.campaign.warehouse}<br/>{report.campaign.title}{Number(report.campaign.double_count)?' · double comptage':''}</p>
      <p>Ouverte le {report.campaign.created_at} par {report.people.created}<br/>Soumise le {report.campaign.submitted_at||'—'} par {report.people.submitted||'—'}<br/>
        {report.campaign.state==='posted'?<>Approuvée le {report.campaign.posted_at} par {report.people.posted}</>:'En attente d’approbation'}</p>
      <DataTable data={report.lines} columns={['sku','name','base_unit',...(Number(report.campaign.double_count)?['count1','count2']:[]),'counted','expected','difference','unit_cost','value']}/>
      <p>Excédents {usd(report.gain)} · Manquants {usd(report.loss)} · <strong>Écart net {usd(report.net)}</strong></p>
      <p className="signatures">Compteur(s) : ____________ &nbsp; Approbateur : ____________</p>
    </section>}
  </Grid>
}

const classes=[['asset','Actif'],['liability','Passif'],['equity','Capitaux propres'],['income','Produit'],['expense','Charge']]
const journals=[['VE','Ventes'],['CA','Caisse'],['BQ','Banque'],['AC','Achats'],['OD','Opérations diverses'],['AN','À-nouveaux']]
const yesNo=[['1','Oui'],['0','Non']]
function csv(name,records,columns) {
  const cell=value=>'"'+String(value??'').replace(/^[\t\r ]*[=@+\-](?![0-9]+(?:\.\d+)?$)/,"'$&").replaceAll('"','""')+'"'
  const content= [columns.map(cell).join(';'),...records.map(row=>columns.map(c=>cell(row[c])).join(';'))].join('\r\n')
  const url=URL.createObjectURL(new Blob(['\uFEFF',content],{type:'text/csv;charset=utf-8'}))
  const link=document.createElement('a');link.href=url;link.download=name+'.csv';link.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
export function Accounting({data,mutate,request}) {
  const [period,setPeriod]=useState(null)
  const [filtered,setFiltered]=useState(null)
  const [lines,setLines]=useState([])
  const [account,setAccount]=useState(null)
  const [reverse,setReverse]=useState(null)
  const [journal,setJournal]=useState('')
  const [accountFilter,setAccountFilter]=useState('')
  useEffect(()=>{let active=true;if(period)request('accounting?'+new URLSearchParams(period)).then(d=>{if(active)setFiltered(d)}).catch(()=>setFiltered(null));return()=>{active=false}},[period,data,request])
  const d=filtered||data
  const accounts=options(data.accounts.filter(a=>Number(a.active)),a=>a.account+' · '+a.label,'account')
  const entries=d.entries.filter(e=>(!journal||e.journal===journal)&&(!accountFilter||e.account===accountFilter))
  const total=(klass,periodOnly=false)=>d.balances.filter(r=>r.class===klass).reduce((n,r)=>n+(periodOnly?Number(r.debit)-Number(r.credit):Number(r.balance)),0)
  const profit=-total('income',true)-total('expense',true)
  const c=['id','journal','booked_on','label','source','account','debit','credit']
  const b=['account','label','class','opening','debit','credit','balance']
  const submit=(action)=>d=>mutate('accounting',{...d,action})
  const funds=[['521','Banque'],['55','Mobile Money'],['57','Caisse comptable']]
  const datedFields=[select('fund','Compte de trésorerie',funds),{...date('booked_on','Date comptable'),value:isoDay()},text('reference','Référence')]
  const payables=data.suppliers.map(r=>({...r,balance:(Number(r.booked)-Number(r.settled)).toFixed(2)}))
  return <>
    <div className="metrics">
      <Summary label="Produits" value={usd(-total('income',true))} caption="Période filtrée"/>
      <Summary label="Charges" value={usd(total('expense',true))} caption="Période filtrée"/>
      <Summary label="Résultat" value={usd(profit)} caption="Produits moins charges"/>
      <Summary label="Actif net comptable" value={usd(total('asset'))} caption={'Au '+d.to}/>
    </div>
    <Grid>
      <Panel title="Périodes comptables">
        <Form fields={[text('title','Intitulé'),date('starts_on','Début'),date('ends_on','Fin')]} submit={submit('period')}/>
        <DataTable data={data.periods} columns={['title','starts_on','ends_on','closed_at']} actions={r=>!r.closed_at&&<Button onClick={async()=>{if(await requestConfirmation('Clôturer définitivement cette période ?'))submit('close')({id:r.id})}}>Clôturer</Button>}/>
      </Panel>
      <Panel title="Plan comptable">
        <Form key={account?.account||'new'} initial={account||{active:'1'}} button={account?'Modifier':'Ajouter un compte'}
          fields={[text('account','Code du compte'),text('label','Libellé'),select('class','Classe',classes),select('active','Actif',yesNo)]}
          submit={async d=>{await submit('account')(d);setAccount(null)}}/>
        <DataTable data={data.accounts} columns={['account','label','class','active']} actions={a=><Button onClick={()=>setAccount(a)}>Modifier</Button>}/>
      </Panel>
      <Panel title="Dettes fournisseurs et règlements">
        <Form fields={[select('id','Bon fournisseur',options(payables.filter(r=>Number(r.balance)>0),r=>'BC-'+r.id+' · '+r.supplier+' · '+usd(r.balance))),
          num('amount','Montant réglé (USD)'),...datedFields]} button="Comptabiliser le règlement" submit={submit('settle_supplier')}/>
        <DataTable data={payables} columns={['id','supplier','booked','settled','balance']}/>
      </Panel>
      <Panel title="Comptabiliser une dépense réglée">
        <Form fields={[select('id','Dépense',options(data.expenses,r=>r.label+' · '+usd(r.amount))),
          select('account','Compte de charge',options(data.accounts.filter(a=>a.class==='expense'&&Number(a.active)),a=>a.account+' · '+a.label,'account')),
          ...datedFields]} button="Comptabiliser" submit={submit('book_expense')}/>
      </Panel>
      <Panel title="Nouvelle écriture" wide>
        <Form fields={[select('account','Compte',accounts),num('debit','Débit USD',0),num('credit','Crédit USD',0)]} button="Ajouter la ligne"
          submit={l=>{if((Number(l.debit)>0)===(Number(l.credit)>0))throw Error('Saisissez un débit ou un crédit.');setLines([...lines,l])}}/>
        {!!lines.length&&<>
          <DataTable data={lines.map((l,i)=>({...l,i}))} columns={['account','debit','credit']}
            actions={r=><Button onClick={()=>setLines(lines.filter((_,i)=>i!==r.i))}>Retirer</Button>}/>
          <p>Total débit {usd(lines.reduce((s,l)=>s+Number(l.debit),0))} · Total crédit {usd(lines.reduce((s,l)=>s+Number(l.credit),0))}</p>
          <Form fields={[select('journal','Journal',journals),{...date('booked_on','Date comptable'),value:isoDay()},text('label','Libellé de l’écriture')]}
            submit={async d=>{await submit('entry')({...d,lines});setLines([])}} button="Comptabiliser"/>
        </>}
      </Panel>
      <Panel title="Période de consultation" wide>
        <Form fields={[{...date('from','Du'),value:d.from},{...date('to','Au'),value:d.to}]} button="Filtrer"
          submit={async p=>{setFiltered(await request('accounting?'+new URLSearchParams(p)));setPeriod(p)}}/>
      </Panel>
      <Panel title="Balance générale" wide action={<Button onClick={()=>csv('balance',d.balances,b)}>Exporter CSV</Button>}>
        <DataTable data={d.balances} columns={b}/>
        <p>Passif {usd(-total('liability'))} · Capitaux propres {usd(-total('equity'))} · Résultat cumulé {usd(-total('income')-total('expense'))}</p>
      </Panel>
      <Panel title="Journaux et grand livre" wide action={<Button onClick={()=>csv('grand-livre',entries,c)}>Exporter CSV</Button>}>
        <div className="fields">
          <label><span>Journal</span><select className="form-control form-control-sm" value={journal} onChange={e=>setJournal(e.target.value)}><option value="">Tous les journaux</option>
            {journals.map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>
          <label><span>Compte</span><select className="form-control form-control-sm" value={accountFilter} onChange={e=>setAccountFilter(e.target.value)}><option value="">Tous les comptes</option>
            {data.accounts.map(a=><option key={a.account} value={a.account}>{a.account} · {a.label}</option>)}</select></label>
        </div>
        <DataTable data={entries} columns={c}
          actions={r=>!r.reversed_id&&<Button onClick={()=>setReverse(r)}>Contrepasser</Button>}/>
        {reverse&&<Form key={reverse.id} fields={[{...date('booked_on','Date de contrepassation'),value:isoDay()},text('label','Motif pour l’écriture #'+reverse.id)]}
          submit={async d=>{await submit('reverse')({...d,id:reverse.id});setReverse(null)}} button="Confirmer la contrepassation">
          <Button type="button" className="secondary" onClick={()=>setReverse(null)}>Annuler</Button>
        </Form>}
      </Panel>
    </Grid>
  </>
}
