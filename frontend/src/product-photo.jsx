import React,{useState} from 'react'

export function ProductPhoto({product,icon='bottle-water'}) {
  const version=product.photo_version
  const [failed,setFailed]=useState('')
  return <span className="rb-product-photo" aria-hidden="true">
    {version && failed!==version
      ? <img src={'./api.php/v1/product/photo?id='+encodeURIComponent(product.product_id??product.id)+'&v='+encodeURIComponent(version)}
          alt="" loading="lazy" decoding="async" onError={()=>setFailed(version)}/>
      : <i className={'fa-solid fa-'+icon}/>}
  </span>
}

export async function encodeProductPhoto(file) {
  if(!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size>12*1024*1024) {
    throw new Error('Choisissez une photo JPEG, PNG ou WebP de 12 Mo maximum.')
  }
  const bitmap=await createImageBitmap(file)
  try {
    const scale=Math.min(1,360/Math.max(bitmap.width,bitmap.height))
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(bitmap.width*scale))
    canvas.height=Math.max(1,Math.round(bitmap.height*scale))
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height)
    const url=canvas.toDataURL('image/webp',.82)
    if(!url.startsWith('data:image/webp;base64,'))throw new Error('Ce navigateur ne peut pas préparer la photo.')
    return url.split(',')[1]
  } finally {bitmap.close()}
}