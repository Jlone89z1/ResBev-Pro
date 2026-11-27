import React,{useEffect,useState} from 'react'
import {Button,cdf,usd} from './ui'

const labels={sku:'Code article',name:'Produit',category:'Catégorie',qty:'Stock',cost:'Coût moy. (USD)',min:'Prix de vente TTC'}
const collator=new Intl.Collator('fr',{numeric:true,sensitivity:'base'})
const quantity=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:3})

export function ProductList({rows,canStock,actions}) {
  const [size,setSize]=useState(10)
  const [position,setPosition]=useState(0)
  const [sort,setSort]=useState({key:'name',direction:1})
  useEffect(()=>setPosition(0),[rows.map(row=>row.id).join(',')])
  const sorted=[...rows].sort((a,b)=>{
    const x=a[sort.key],y=b[sort.key]
    if(x==null || y==null) return x==null&&y!=null?1:y==null&&x!=null?-1:0
    return (typeof x==='number'?x-y:collator.compare(x,y))*sort.direction
  })
  const pages=Math.max(1,Math.ceil(sorted.length/size))
  const page=Math.min(position,pages-1)
  const columns=Object.keys(labels).filter(key=>canStock || !['qty','cost'].includes(key))
  return <>
    <div className="table-responsive rb-product-table">
      <table className="table align-middle">
        <thead><tr>{columns.map(key=><th scope="col" key={key} aria-sort={sort.key===key?(sort.direction===1?'ascending':'descending'):'none'}>
          <Button type="button" onClick={()=>{setSort({key,direction:sort.key===key?-sort.direction:1});setPosition(0)}}>
            {labels[key]} <i className={'fa-solid fa-'+(sort.key===key?(sort.direction===1?'arrow-up':'arrow-down'):'sort')} aria-hidden="true"/>
          </Button>
        </th>)}<th scope="col" className="text-end">Actions</th></tr></thead>
        <tbody>{sorted.slice(page*size,(page+1)*size).map(row=><tr key={row.id}>
          <td><code>{row.sku}</code></td>
          <td><strong>{row.name}</strong><small>{[row.brand,row.base_unit,row.supplier_barcode].filter(Boolean).join(' · ')}</small></td>
          <td><span className="rb-product-tag">{row.category}</span>{!Number(row.active)&&<small>Archivé</small>}</td>
          {canStock&&<><td><span className={'rb-product-tag '+(row.qty<=row.min_stock?'rb-stock-low':'rb-stock-ok')}>
            {quantity.format(row.qty)} · {row.qty<=0?'Rupture':row.qty<=row.min_stock?'Sous le seuil':'En stock'}</span></td>
            <td>{row.cost==null?'—':usd(row.cost)}</td></>}
          <td>{row.min==null?'—':row.min===row.max?cdf(row.min):cdf(row.min)+' – '+cdf(row.max)}</td>
          <td><div className="rb-product-actions">{actions(row)}</div></td>
        </tr>)}</tbody>
      </table>
      {!rows.length&&<p className="empty">Aucun produit ne correspond aux filtres.</p>}
    </div>
    <div className="rb-product-pagination" aria-label="Pagination des produits">
      <span>{rows.length?page*size+1:0}–{Math.min((page+1)*size,rows.length)} sur {rows.length} produits</span>
      <div className="d-flex align-items-center gap-2 flex-wrap">
        <select className="form-select form-select-sm w-auto" aria-label="Produits par page" value={size} onChange={e=>{setSize(Number(e.target.value));setPosition(0)}}>
          {[10,25,50].map(value=><option key={value} value={value}>{value} / page</option>)}
        </select>
        <Button type="button" aria-label="Première page" disabled={page===0} onClick={()=>setPosition(0)}>«</Button>
        <Button type="button" aria-label="Page précédente" disabled={page===0} onClick={()=>setPosition(page-1)}>‹</Button>
        <span>{page+1} / {pages}</span>
        <Button type="button" aria-label="Page suivante" disabled={page===pages-1} onClick={()=>setPosition(page+1)}>›</Button>
        <Button type="button" aria-label="Dernière page" disabled={page===pages-1} onClick={()=>setPosition(pages-1)}>»</Button>
      </div>
    </div>
  </>
}