import React,{useState} from 'react'
import {Button,Card,DataTable,KpiCard,QuickActions,cdf,usd} from './ui'

function SalesChart({rows,periodKey='day'}) {
  const [active,setActive]=useState('')
  if(!rows.length)return <p className="empty">Aucune vente enregistrée pour cette période.</p>
  const focus=rows.find(row=>row[periodKey]===active)||rows.at(-1)
  const peak=Math.max(1,...rows.map(row=>Number(row.total_cdf)))
  return <>
    <div className="chart-value" aria-live="polite"><strong>{cdf(focus.total_cdf)}</strong><span>{focus[periodKey]}</span></div>
    <div className="sales-chart" aria-label="Ventes en CDF">
      {rows.map(row=><Button key={row[periodKey]} onClick={()=>setActive(row[periodKey])}
        aria-pressed={focus===row} aria-label={row[periodKey]+' · '+cdf(row.total_cdf)}>
        <svg className="rb-plot" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <rect x="22" y={100-Math.max(2,Number(row.total_cdf)/peak*100)} width="56" height={Math.max(2,Number(row.total_cdf)/peak*100)} rx="4"/>
        </svg>
        <time dateTime={row[periodKey]}>{periodKey==='day'?row.day.slice(8)+'/'+row.day.slice(5,7):row.month.slice(5)+'/'+row.month.slice(2,4)}</time>
      </Button>)}
    </div>
  </>
}

const shortcutOptions=[
  ['pos','Point de vente','cash-register'],['cash','Caisse','receipt'],
  ['catalog','Produits','book-open'],['stock','Stocks','boxes-stacked'],
  ['purchase','Achats','truck-ramp-box'],['reports','Rapports','chart-column'],
]

function Pilotage({data,can}) {
  const p=data.pilotage
  if(!p||(!p.sales&&p.inventories_pending==null))return null
  const items=[
    p.sales&&['Ventes de la journée',cdf(p.sales.total_cdf),p.sales.tickets+' ticket(s) · journée du '+p.business_day,'cash'],
    p.refunds&&['Remboursements',p.refunds.count,p.refunds.count?cdf(p.refunds.total_cdf)+' rendus':'Aucun aujourd’hui','cash',p.refunds.count>0],
    p.open_sessions!=null&&['Caisses ouvertes',p.open_sessions,'Sessions non clôturées','cash',false],
    p.inventories_pending!=null&&['Inventaires à approuver',p.inventories_pending,'Approbation par un second utilisateur','reconcile',p.inventories_pending>0],
    p.inventories_pending!=null&&['Transferts en transit',p.transfers_in_transit,'Expédiés, non réceptionnés','depot',p.transfers_in_transit>0],
    p.numbering&&['Numérotation',p.numbering.ok?'Continue':p.numbering.missing+' manquant(s)','Factures, avoirs et rapports Z','',!p.numbering.ok],
  ].filter(Boolean)
  return <Card title={'Pilotage · journée du '+p.business_day}>
    <ul className="pilotage">{items.map(([label,value,caption,page,alert])=><li key={label} className={alert?'alert':''}>
      <span>{label}</span><strong>{page&&can(page)?<a href={'#'+page}>{value}</a>:value}</strong><small>{caption}</small></li>)}</ul>
    {p.numbering_series&&<><p><strong>Contrôle de numérotation</strong> : une série présente un trou ou un compteur incohérent. Vérifiez le journal d’audit et la dernière restauration.</p>
      <DataTable data={p.numbering_series.map(r=>({document:r.document,count:r.count,first:r.first,last:r.last,missing:r.missing,gaps:r.gaps.map(g=>g.gap_from===g.gap_to?g.gap_from:g.gap_from+'–'+g.gap_to).join(', ')||'—',sequence_counter:r.counter_ok?'Cohérent':'Incohérent (prochain '+r.next+')'}))}
        columns={['document','count','first','last','missing','gaps','sequence_counter']}/></>}
    {p.cash_gaps?.length>0&&<><p><strong>Écarts de caisse · 7 jours</strong></p>
      <DataTable data={p.cash_gaps.map(g=>({...g,z:'Z-'+g.z_number}))} columns={['z','business_day','email','method','currency','difference','closing_note']}/></>}
  </Card>
}

export function Dashboard({data,can}) {
  const shortcuts=shortcutOptions.filter(([page])=>can(page))
  const more=(permission,page=permission)=>can(permission)?<a href={'#'+page}>Voir tout</a>:null
  const metrics=data.totals&&[
    ['Boissons en stock',data.stock.beverages,'Références disponibles','wine-bottle','teal'],
    ['Ventes du jour',cdf(data.totals.today_cdf),'Tickets libellés en CDF','cash-register','green'],
    ['Commandes en attente',data.pending,'Commandes ouvertes','receipt','amber'],
    ['Stock critique',data.stock.critical,'Couples produit–dépôt au seuil','triangle-exclamation','red'],
    ...(data.expenses==null?[]:[['Dépenses du mois',usd(data.expenses),'Montants saisis en USD','wallet','amber']]),
  ]
  return <div className="dashboard-overview">
    {metrics&&<>
      <div className="dashboard-metrics" aria-label="Indicateurs">
        {metrics.map(([label,value,caption,icon,tone])=><KpiCard key={label} {...{label,value,caption,icon,tone}}/>)}
      </div>
      <div className="dashboard-tables">
        <Card title="Ventes mensuelles" action={more('reports')}><SalesChart rows={data.monthly} periodKey="month"/></Card>
        <Card title="Ventes par catégorie" action={more('reports')}>
          {!data.categories.length&&<p className="empty">Aucun article vendu ce mois-ci.</p>}
          {data.categories.map(row=><div className="rb-category" key={row.category}>
            <label><span>{row.category}</span><progress max={data.categories[0].qty} value={row.qty}/></label>
            <strong>{row.qty} formats</strong>
          </div>)}
        </Card>
      </div>
    </>}
    {metrics&&<Pilotage data={data} can={can}/>}
    <QuickActions items={shortcuts}/>
    {metrics&&<>
      <div className="dashboard-tables">
        <Card title="Produits en rupture" action={more('stock')}><DataTable data={data.outages} columns={['name','warehouse','qty','min_stock']}/></Card>
        {data.recent&&<Card title="Paiements récents" action={more('cash')}><DataTable data={data.recent} columns={['number','method','amount','currency','created_at']}/></Card>}
        <Card title="Lots à surveiller · 30 jours" action={more('stock','expiry')}><DataTable data={data.expiring} columns={['name','lot','qty','expires_on']}/></Card>
        <Card title="Ventes des 7 derniers jours"><SalesChart rows={data.daily}/></Card>
      </div>
      {data.notices&&<Card title="Dernières notices" action={more('master','office')}>
        {data.notices.length?<ul className="rb-notices">{data.notices.map(item=><li key={item.id}><strong>{item.label}</strong><p>{item.detail}</p></li>)}</ul>:
          <p className="empty">Aucune notice active.</p>}
      </Card>}
    </>}
    {!metrics&&!shortcuts.length&&<p className="empty">Aucun indicateur ou raccourci disponible pour votre profil.</p>}
  </div>
}
