import React,{useState} from 'react'
import {Button,DataTable,Panel,cdf} from './ui'

function SalesChart({daily}) {
  const [active,setActive]=useState('')
  const latest=daily.at(-1)?.day
  const focus=daily.find(row=>row.day===active) || daily.at(-1)
  const peak=Math.max(1,...daily.map(row=>Number(row.total_cdf)))
  if (!latest) return <p className="empty">Les ventes s’afficheront après le premier encaissement.</p>
  return <>
    <div className="chart-value" aria-live="polite"><strong>{cdf(focus.total_cdf)}</strong><span>{focus.day}</span></div>
    <div className="sales-chart" aria-label="Ventes en CDF par jour">
      {daily.map(row=><Button type="button" key={row.day} onClick={()=>setActive(row.day)}
        aria-pressed={focus.day===row.day} aria-label={row.day+' · '+cdf(row.total_cdf)}>
        <span className="plot-track"><span style={{height:Math.max(2,Number(row.total_cdf)/peak*100)+'%'}}/></span>
        <time dateTime={row.day}>{row.day.slice(8)}/{row.day.slice(5,7)}</time>
      </Button>)}
    </div>
  </>
}

const shortcutOptions=[
  ['pos','Point de vente','cash-register'],['cash','Caisse','receipt'],
  ['catalog','Produits','book-open'],['stock','Stocks','boxes-stacked'],
  ['purchase','Achats','truck-ramp-box'],['reports','Rapports','chart-column'],
]

export function Dashboard({data,can}) {
  const shortcuts=shortcutOptions.filter(([page])=>can(page))
  const metrics=data.totals&&[
    ['Ventes du jour',cdf(data.totals.today_cdf),'Tickets libellés en CDF','cash-register','teal'],
    ['Ventes sur 7 jours',cdf(data.totals.week_cdf),'Jour courant inclus','chart-line','green'],
    ['Ventes du mois',cdf(data.totals.month_cdf),'Depuis le début du mois','calendar-days','blue'],
    ['Stocks sous le seuil',data.alerts.length,'Produits par dépôt','triangle-exclamation','amber'],
  ]
  return <div className="dashboard-overview">
    {metrics&&<div className="dashboard-metrics" aria-label="Indicateurs">
      {metrics.map(([label,value,caption,icon,tone])=><article className="metric dashboard-stat" key={label} data-tone={tone}>
        <span className="dashboard-icon" aria-hidden="true"><i className={'fa-solid fa-'+icon}/></span>
        <div><strong>{value}</strong><span>{label}</span><small>{caption}</small></div>
      </article>)}
    </div>}
    {metrics&&<Panel title="Ventes des 7 derniers jours"><SalesChart daily={data.daily}/></Panel>}
    {shortcuts.length>0&&<Panel title="Actions rapides">
      <nav className="dashboard-shortcuts" aria-label="Actions rapides">
        {shortcuts.map(([page,label,icon])=><a key={page} href={'#'+page}>
          <i className={'fa-solid fa-'+icon} aria-hidden="true"/><span>{label}</span>
        </a>)}
      </nav>
    </Panel>}
    {metrics&&<div className="dashboard-tables">
      <Panel title="Alertes de stock"><DataTable data={data.alerts} columns={['name','warehouse','qty','min_stock']}/></Panel>
      <Panel title="Lots à surveiller · 30 jours"><DataTable data={data.expiring} columns={['name','lot','qty','expires_on']}/></Panel>
    </div>}
  </div>
}
