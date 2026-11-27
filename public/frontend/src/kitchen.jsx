import React,{useEffect,useState} from 'react'
import {Button,Grid,Panel,pretty} from './ui'

const next={new:'preparing',preparing:'ready',ready:'served'}

export function Kitchen({data,mutate}) {
  const [pending,setPending]=useState({})
  useEffect(()=>{
    setPending(previous=>{
      const remaining=Object.fromEntries(Object.entries(previous).filter(([id,change])=>
        data.tickets.some(ticket=>String(ticket.id)===id&&ticket.state===change.from)))
      return Object.keys(remaining).length===Object.keys(previous).length?previous:remaining
    })
  },[data.tickets])
  async function advance(ticket) {
    const state=next[ticket.state]
    if(!state||pending[ticket.id])return
    setPending(previous=>({...previous,[ticket.id]:{from:ticket.state,to:state}}))
    try {await mutate('tickets',{id:ticket.id,state})}
    catch {
      setPending(previous=>{
        const remaining={...previous}
        delete remaining[ticket.id]
        return remaining
      })
    }
  }
  return <Grid>{data.tickets.length ? data.tickets.map(t=>{
    const change=pending[t.id]
    return <Panel key={t.id} title={'Commande #'+t.order_id} action={<span className={t.minutes>=15?'badge urgent':'badge'}>{t.minutes} min</span>}>
      <p><b>{t.quantity} × {t.description}</b></p><small>{t.table_name||pretty(t.channel)} · {pretty(change?.to??t.state)}</small>
      {t.waiter_name&&<p>Service en salle · {t.waiter_name}</p>}
      {t.note&&<p className="note">{t.note}</p>}
      <p><Button type="button" className="primary" disabled={Boolean(change)} onClick={()=>advance(t)}>{change?'Synchronisation…':pretty(next[t.state])}</Button></p>
    </Panel>
  }) : <Panel title="File de préparation"><p className="empty">Aucune préparation en attente.</p></Panel>}</Grid>
}
