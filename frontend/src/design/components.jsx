import React,{useEffect,useId,useMemo,useRef,useState} from 'react'
import {formatAmount,parseAmount,decimalsOf} from './money'
import {toBaseQuantity} from './quantity'
import './ds.css'

// Badge de statut : la couleur n'est jamais seule, le texte porte le sens.
export function StatusBadge({tone='neutral',children}) {
  return <span className="rb-badge" data-tone={tone}>{children}</span>
}

export function EmptyState({icon='inbox',title,children,action}) {
  return <div className="rb-state" role="status">
    <span className="rb-state-icon" aria-hidden="true"><i className={'fa-solid fa-'+icon}/></span>
    <strong>{title}</strong>{children&&<p>{children}</p>}{action}
  </div>
}

export function ErrorState({title='Une erreur est survenue',children,onRetry}) {
  return <div className="rb-state" data-tone="danger" role="alert">
    <span className="rb-state-icon" aria-hidden="true"><i className="fa-solid fa-triangle-exclamation"/></span>
    <strong>{title}</strong>{children&&<p>{children}</p>}
    {onRetry&&<button type="button" className="rb-btn" data-variant="secondary" onClick={onRetry}>Réessayer</button>}
  </div>
}

export function Skeleton({lines=3,label='Chargement'}) {
  return <div className="rb-skeleton" role="status" aria-label={label}>
    {Array.from({length:lines},(_,i)=><span key={i} style={{width:(100-i*15)+'%'}}/>)}
  </div>
}

// Bouton du design system : variantes primary, secondary, ghost, danger ; état de chargement.
export function DsButton({variant='primary',size='md',busy=false,icon,children,type='button',...props}) {
  return <button {...props} type={type} className="rb-btn" data-variant={variant} data-size={size}
    disabled={busy||props.disabled} aria-busy={busy||undefined}>
    {busy?<span className="rb-spinner" aria-hidden="true"/>:icon&&<i className={'fa-solid fa-'+icon} aria-hidden="true"/>}
    {children}
  </button>
}

// Fenêtre modale accessible basée sur <dialog> (focus piégé et Échap natifs).
export function Modal({open,title,onClose,children,footer,side=false}) {
  const ref=useRef(null)
  const titleId=useId()
  useEffect(()=>{
    const dialog=ref.current
    if(!dialog)return
    if(open&&!dialog.open)dialog.showModal()
    if(!open&&dialog.open)dialog.close()
  },[open])
  return <dialog ref={ref} className="rb-modal" data-side={side||undefined} aria-labelledby={titleId}
    onCancel={event=>{event.preventDefault();onClose()}}
    onClick={event=>{if(event.target===ref.current)onClose()}}>
    <header><h2 id={titleId}>{title}</h2>
      <button type="button" className="rb-icon-btn" aria-label="Fermer" onClick={onClose}><i className="fa-solid fa-xmark" aria-hidden="true"/></button>
    </header>
    <div className="rb-modal-body">{children}</div>
    {footer&&<footer>{footer}</footer>}
  </dialog>
}

export function Drawer(props) { return <Modal {...props} side/> }

// Confirmation d'action sensible. confirmText impose une saisie (ex. "ANNULER") pour les opérations destructives.
export function ConfirmDialog({open,title,children,confirmLabel='Confirmer',tone='danger',confirmText,onConfirm,onClose,busy=false}) {
  const [typed,setTyped]=useState('')
  const inputId=useId()
  useEffect(()=>{if(!open)setTyped('')},[open])
  const blocked=Boolean(confirmText)&&typed.trim()!==confirmText
  return <Modal open={open} title={title} onClose={onClose} footer={<>
    <DsButton variant="secondary" onClick={onClose}>Annuler</DsButton>
    <DsButton variant={tone==='danger'?'danger':'primary'} busy={busy} disabled={blocked} onClick={onConfirm}>{confirmLabel}</DsButton>
  </>}>
    {children}
    {confirmText&&<label htmlFor={inputId} className="rb-field">
      <span>Saisissez <code>{confirmText}</code> pour confirmer</span>
      <input id={inputId} className="rb-input" value={typed} onChange={event=>setTyped(event.target.value)} autoComplete="off"/>
    </label>}
  </Modal>
}

// Saisie de montant : valeur exposée en chaîne décimale normalisée selon la devise.
export function CurrencyInput({label,currency='CDF',value,onChange,name,required=false,hint}) {
  const id=useId()
  const [text,setText]=useState(value??'')
  const [error,setError]=useState('')
  useEffect(()=>{setText(value??'')},[value])
  function commit() {
    if(text===''){setError(required?'Montant requis':'');onChange?.(null);return}
    const parsed=parseAmount(text,currency)
    if(parsed===null){setError('Montant invalide');return}
    setError('');setText(parsed);onChange?.(parsed)
  }
  return <label htmlFor={id} className="rb-field">
    <span>{label}{required&&<abbr title="obligatoire"> *</abbr>}</span>
    <span className="rb-input-group">
      <input id={id} name={name} className="rb-input rb-numeric" inputMode="decimal" value={text}
        aria-invalid={Boolean(error)||undefined} aria-describedby={id+'-help'}
        onChange={event=>setText(event.target.value)} onBlur={commit}/>
      <span className="rb-addon">{currency}</span>
    </span>
    <small id={id+'-help'} className={error?'rb-help rb-help-error':'rb-help'}>
      {error||hint||(text&&parseAmount(text,currency)!==null?formatAmount(parseAmount(text,currency),currency):decimalsOf(currency)===0?'Sans décimales':'2 décimales')}
    </small>
  </label>
}

// Saisie de quantité avec unité de conditionnement : affiche l'équivalent en unité de base.
export function QuantityInput({label,units,value='',unit,onChange,baseLabel}) {
  const id=useId()
  const selected=units.find(item=>item.code===unit)??units[0]
  const base=toBaseQuantity(value,selected?.factor)
  return <div className="rb-field">
    <label htmlFor={id}>{label}</label>
    <span className="rb-input-group">
      <input id={id} className="rb-input rb-numeric" inputMode="decimal" value={value}
        onChange={event=>onChange?.({value:event.target.value,unit:selected?.code})}/>
      <select className="rb-input rb-addon-select" aria-label="Unité" value={selected?.code}
        onChange={event=>onChange?.({value,unit:event.target.value})}>
        {units.map(item=><option key={item.code} value={item.code}>{item.label}</option>)}
      </select>
    </span>
    <small className="rb-help">{base===null||value===''?'Saisissez une quantité':`= ${base.toLocaleString('fr-FR')} ${baseLabel}`}</small>
  </div>
}

// Palette de commandes (Ctrl+K / ⌘K) : navigation clavier entre les modules autorisés.
export function CommandPalette({items,onSelect}) {
  const [open,setOpen]=useState(false)
  const [query,setQuery]=useState('')
  const [index,setIndex]=useState(0)
  const listId=useId()
  useEffect(()=>{
    const onKey=event=>{
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();setOpen(value=>!value)}
    }
    window.addEventListener('keydown',onKey)
    return()=>window.removeEventListener('keydown',onKey)
  },[])
  useEffect(()=>{if(open){setQuery('');setIndex(0)}},[open])
  const results=useMemo(()=>{
    const q=query.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim()
    return items.filter(item=>!q||item.label.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().includes(q)).slice(0,12)
  },[items,query])
  function choose(item) {setOpen(false);onSelect(item)}
  return <Modal open={open} title="Aller à…" onClose={()=>setOpen(false)}>
    <input className="rb-input" autoFocus placeholder="Rechercher un module" value={query} role="combobox"
      aria-expanded="true" aria-controls={listId} aria-activedescendant={results[index]?listId+'-'+index:undefined}
      onChange={event=>{setQuery(event.target.value);setIndex(0)}}
      onKeyDown={event=>{
        if(event.key==='ArrowDown'){event.preventDefault();setIndex(i=>Math.min(i+1,results.length-1))}
        if(event.key==='ArrowUp'){event.preventDefault();setIndex(i=>Math.max(i-1,0))}
        if(event.key==='Enter'&&results[index]){event.preventDefault();choose(results[index])}
      }}/>
    <ul id={listId} role="listbox" className="rb-command-list">
      {results.map((item,i)=><li key={item.id} id={listId+'-'+i} role="option" aria-selected={i===index}
        onMouseEnter={()=>setIndex(i)} onClick={()=>choose(item)}>
        <i className={'fa-solid fa-'+(item.icon||'arrow-right')} aria-hidden="true"/>{item.label}
        {item.group&&<small>{item.group}</small>}
      </li>)}
      {!results.length&&<li className="rb-command-empty">Aucun module ne correspond</li>}
    </ul>
  </Modal>
}
