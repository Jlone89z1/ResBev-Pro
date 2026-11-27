import React,{useEffect,useRef,useState} from 'react'
import {Button} from '../ui'
import '../resbev-theme.css'

export function Brand({logo}={}) {
  return <div className="brand">{logo?<img className="mark settings-brand-image" src={logo} alt=""/>:
    <span className="mark"><i className="fa-solid fa-utensils" aria-hidden="true"/></span>}<div>ResBev<span> Pro</span></div></div>
}

function webUrl(input) {
  try {
    const url=new URL(input)
    return ['https:','http:'].includes(url.protocol)?url.href:null
  } catch {return null}
}

function Footer({contacts}) {
  const phone=String(contacts.footerPhone??'').trim()
  const phoneLink=/^\+?[0-9(). -]{6,24}$/.test(phone)?'tel:'+phone.replace(/[^+0-9]/g,''):null
  const links=[
    [phoneLink,phone,'phone'],[webUrl(contacts.footerSite),'Site web','globe'],
    [webUrl(contacts.footerSocial),'Réseaux sociaux','share-nodes'],
  ].filter(([href])=>href)
  return <footer className="rb-footer"><span>ResBev Pro</span>
    {links.map(([href,label,icon])=><a key={icon} href={href}><i className={'fa-solid fa-'+icon} aria-hidden="true"/> {label}</a>)}
  </footer>
}

export function ResBevLayout({title,subtitle,active,logo,operator,role,period,navigation,tools,contacts,open,collapsed,onClose,onToggle,onLogout,children}) {
  const toggle=useRef(null)
  const drawer=useRef(null)
  const [compact,setCompact]=useState(()=>window.innerWidth<1024)
  useEffect(()=>{
    const update=()=>setCompact(window.innerWidth<1024)
    window.addEventListener('resize',update)
    return()=>window.removeEventListener('resize',update)
  },[])
  useEffect(()=>{
    if(!open||!compact)return
    drawer.current?.querySelector('input')?.focus()
  },[open,compact])
  function dismiss() {onClose();toggle.current?.focus()}
  return <div className={'layout suite-layout '+(collapsed?'sidebar-collapsed':'')} data-page={active}>
    <a className="skip" href="#resbev-main" onClick={e=>{e.preventDefault();document.getElementById('resbev-main').focus()}}>Aller au contenu</a>
    <aside ref={drawer} id="resbev-sidebar" className={'sidebar w-sidebar '+(open?'visible':'')} onKeyDown={event=>{if(event.key==='Escape'&&open&&compact)dismiss()}}>
      <Brand logo={logo}/>
      <div className="sidebar-identity"><span className="suite-avatar" aria-hidden="true">{operator.slice(0,2).toUpperCase()}</span><div>
        <strong title={operator}>{operator}</strong><small>{role}</small>
      </div></div>
      {navigation}
      <div className="user"><Button onClick={onLogout}><i className="fa-solid fa-right-from-bracket me-2" aria-hidden="true"/>Se déconnecter</Button></div>
    </aside>
    {open&&compact&&<Button className="sidebar-shade" aria-label="Fermer le menu" onClick={dismiss}/>}
    <main className="main" id="resbev-main" tabIndex="-1">
      <header className="top rb-topbar">
        <button ref={toggle} className="btn-solid btn-sm suite-toggle" type="button" onClick={onToggle}
          aria-controls="resbev-sidebar" aria-expanded={compact?open:!collapsed} aria-label="Afficher ou masquer la navigation">
          <i className="fa-solid fa-bars" aria-hidden="true"/>
        </button>
        <div className="rb-page-title"><h1>{title}</h1><p>Bienvenue, {operator}</p></div>
        <div className="rb-top-tools"><span className="rb-period" title={period?'Période comptable active':'Année civile en cours'}><i className="fa-solid fa-calendar-days" aria-hidden="true"/> {period||new Date().getFullYear()}</span>{tools}</div>
      </header>
      <div className="content">{subtitle&&<p className="rb-subtitle">{subtitle}</p>}{children}</div>
    </main>
    <Footer contacts={contacts}/>
  </div>
}
