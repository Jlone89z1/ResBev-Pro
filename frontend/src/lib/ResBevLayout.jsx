import React,{useEffect,useRef,useState} from 'react'
import {Toaster} from 'react-hot-toast'
import {notify,registerConfirmation} from './notify'
import './notify.css'

export function ErrorToast({message}) {
  useEffect(()=>{if(message)notify.error(message)},[message])
  return null
}

export function ResBevLayout({children}) {
  const [mobile,setMobile]=useState(()=>matchMedia('(max-width: 640px)').matches)
  const [question,setQuestion]=useState('')
  const dialog=useRef(null)
  const resolve=useRef(null)
  useEffect(()=>{
    const query=matchMedia('(max-width: 640px)')
    const resize=()=>setMobile(query.matches)
    query.addEventListener('change',resize)
    return ()=>query.removeEventListener('change',resize)
  },[])
  useEffect(()=>registerConfirmation(text=>new Promise(done=>{
    if(resolve.current){done(false);return}
    resolve.current=done
    setQuestion(text)
  })),[])
  useEffect(()=>{if(question&&!dialog.current.open)dialog.current.showModal()},[question])
  function finish(accepted) {
    dialog.current.close()
    const done=resolve.current
    resolve.current=null
    setQuestion('')
    done?.(accepted)
  }
  return <>
    {children}
    <Toaster position={mobile?'top-center':'top-right'} containerClassName="rb-toaster"/>
    <dialog ref={dialog} className="rb-confirm" aria-labelledby="rb-confirm-title" onCancel={event=>{event.preventDefault();finish(false)}}>
      <h2 id="rb-confirm-title">Confirmer l’action</h2>
      <p>{question}</p>
      <div><button type="button" autoFocus onClick={()=>finish(false)}>Annuler</button>
        <button type="button" onClick={()=>finish(true)}>Confirmer</button></div>
    </dialog>
  </>
}