import React from 'react'
import {Articles} from './articles'
import {CodeLookup,CsvImportPanel,PackagingsPanel,PriceHistoryPanel,UnitsPanel} from './catalogue-tools'
import {Records} from './records'
import {DataTable,Form,Grid,Panel,date,num,options,select,text} from './ui'

const yesNo=[['0','Non'],['1','Oui']]

export function Catalog({data,mutate,can,request,newKey}) {
  const products=options(data.products)
  const offers=options(data.offers,r=>r.name+' · '+r.label)
  return <Grid>
    <Articles products={data.products} offers={data.offers} stock={data.catalog_stock} units={data.units} packagings={data.packagings} mutate={mutate} can={can}/>
    <CsvImportPanel request={request} mutate={mutate} newKey={newKey}/>
    <PackagingsPanel products={data.products} packagings={data.packagings} mutate={mutate}/>
    <UnitsPanel units={data.units} mutate={mutate}/>
    <CodeLookup request={request}/>
    <Records title="Formats et tarifs du site" table="offers" data={data.offers} columns={['name','label','factor','current_price_cdf','tax_pct','active']} mutate={mutate}
      sections={[
        {title:'Conditionnement',fields:[select('product_id','Produit',products),text('label','Nom du format'),num('factor','Unités par format',1,'0.001',0.001)]},
        {title:'Tarification',fields:[num('price_cdf','Prix HT (CDF)','',0.01,0.01),num('tax_pct','TVA (%)',0),{...select('active','Vendu sur le site',yesNo),value:'1'}]},
      ]}/>
    <PriceHistoryPanel offers={data.offers} request={request}/>
    <Panel title="Fiches techniques">
      <Form sections={[
        {title:'Produit préparé',fields:[select('product_id','Plat ou cocktail',products)]},
        {title:'Composition',help:'Saisissez 0 pour retirer cet ingrédient de la recette.',fields:[
          select('ingredient_id','Ingrédient',products),num('qty','Quantité par portion','',0.001)
        ]},
      ]} submit={d=>mutate('recipe',d)}/>
      <DataTable data={data.recipes} columns={['product','ingredient','quantity']}/>
    </Panel>
    <Panel title="Promotions programmées" wide>
      <Form sections={[
        {title:'Offre',fields:[select('offer_id','Format',offers),num('price_cdf','Prix promotionnel HT (CDF)','',0.01,0.01)]},
        {title:'Période',fields:[date('starts_at','Début',false,true),date('ends_at','Fin',false,true)]},
      ]} submit={d=>mutate('promotion',d)}/>
      <DataTable data={data.promotions} columns={['name','label','price_cdf','starts_at','ends_at']}/>
    </Panel>
  </Grid>
}
