import React from 'react'
import toast from 'react-hot-toast'
import {CircleCheck,CircleX,TriangleAlert,Info,LoaderCircle,X} from 'lucide-react'

const styles={
  success:[CircleCheck,3000],error:[CircleX,6000],warning:[TriangleAlert,5000],
  info:[Info,4000],loading:[LoaderCircle,Infinity],
}
const message=value=>value instanceof Error ? value.message : String(value ?? '')
function show(kind,value) {
  const text=message(value).trim()
  if(!text)return
  const [Icon,duration]=styles[kind]
  return toast.custom(item=>React.createElement('div',{
    className:'rb-toast rb-toast-'+kind,hidden:!item.visible,
    role:kind==='error'?'alert':'status',
  },
    React.createElement(Icon,{size:19,'aria-hidden':true}),
    React.createElement('span',null,text),
    React.createElement('button',{type:'button','aria-label':'Fermer la notification',onClick:()=>toast.dismiss(item.id)},
      React.createElement(X,{size:16,'aria-hidden':true})),
  ),{id:kind+':'+text,duration})
}

const pendingMessages=new Map()
export const notify={
  success:msg=>show('success',msg),
  error:msg=>show('error',msg),
  warning:msg=>show('warning',msg),
  info:msg=>show('info',msg),
  loading:msg=>show('loading',msg),
  async promise(promise,{loading,success,error}) {
    const id=notify.loading(loading)
    if(id)pendingMessages.set(id,(pendingMessages.get(id)??0)+1)
    try {
      const value=await promise
      notify.success(typeof success==='function'?success(value):success)
      return value
    } catch(reason) {
      notify.error(typeof error==='function'?error(reason):error??reason)
      throw reason
    } finally {
      if(id){
        const remaining=pendingMessages.get(id)-1
        if(remaining)pendingMessages.set(id,remaining)
        else {pendingMessages.delete(id);toast.dismiss(id)}
      }
    }
  },
}

let confirmation
export function requestConfirmation(text) {
  return confirmation ? confirmation(text) : Promise.resolve(false)
}
export function registerConfirmation(handler) {
  confirmation=handler
  return ()=>{if(confirmation===handler)confirmation=undefined}
}
