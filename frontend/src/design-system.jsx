import React,{useState} from 'react'
import {Card,KpiCard,DataTable} from './ui'
import {ConfirmDialog,CurrencyInput,DsButton,Drawer,EmptyState,ErrorState,Modal,QuantityInput,Skeleton,StatusBadge} from './design/components'

const palette=[
  ['Vert forêt','--rb-brand-forest','#064E3B','Couleur principale, sidebar, boutons'],
  ['Vert émeraude','--rb-brand-emerald','#059669','Graphiques, états actifs'],
  ['Turquoise','--rb-brand-turquoise','#14B8A6','Focus et sélection'],
  ['Or premium','--rb-brand-gold','#D4AF37','Offres premium, VIP, repère actif'],
  ['Bleu nuit','--rb-brand-night','#0F172A','Mode sombre, textes forts'],
  ['Fond clair','--rb-bg','#F8FAFC','Fond des pages'],
  ['Blanc','--rb-paper','#FFFFFF','Cartes et panneaux'],
  ['Texte principal','--rb-ink','#1E293B','Textes'],
  ['Texte secondaire','--rb-muted','#64748B','Légendes, aides'],
  ['Erreur','--rb-status-error','#DC2626','Erreurs, actions destructives'],
  ['Avertissement','--rb-status-warning','#F59E0B','Alertes, seuils'],
  ['Succès','--rb-status-success','#16A34A','Confirmations'],
]

const units=[
  {code:'btl',label:'Bouteille',factor:1},
  {code:'casier',label:'Casier (24)',factor:24},
  {code:'carton',label:'Carton (12)',factor:12},
]

const sampleRows=[
  {ref:'PRD-000124',name:'Primus 72 cl',stock:240},
  {ref:'PRD-000125',name:'Turbo King 65 cl',stock:12},
  {ref:'PRD-000126',name:'Eau Vitale 50 cl',stock:0},
]

export function DesignSystem() {
  const [modal,setModal]=useState(false)
  const [drawer,setDrawer]=useState(false)
  const [confirm,setConfirm]=useState(false)
  const [amount,setAmount]=useState(null)
  const [usd,setUsd]=useState(null)
  const [qty,setQty]=useState({value:'2',unit:'casier'})
  return <div className="ds-page">
    <p className="rb-subtitle">Page de référence interne. Les exemples ci-dessous sont des données d’illustration et ne proviennent pas de la base.</p>

    <Card title="Couleurs">
      <div className="ds-swatches">
        {palette.map(([name,token,hex,use])=><div key={token} className="ds-swatch">
          <span style={{background:hex}} title={token}/>
          <div><strong>{name}</strong><code>{hex}</code><small>{use}</small></div>
        </div>)}
      </div>
    </Card>

    <div className="ds-grid">
      <Card title="Typographies">
        <div className="ds-type">
          <p style={{fontFamily:'var(--rb-font-heading)',fontSize:'1.6rem',fontWeight:700}}>Plus Jakarta Sans — titres</p>
          <p>Inter — interface, formulaires et tableaux. 0123456789</p>
          <p><code className="rb-ref">JetBrains Mono — KIN1-2027-000123</code></p>
        </div>
      </Card>
      <Card title="Badges de statut">
        <div className="ds-row">
          <StatusBadge tone="success">Validé</StatusBadge>
          <StatusBadge tone="warning">En attente</StatusBadge>
          <StatusBadge tone="danger">Rupture</StatusBadge>
          <StatusBadge tone="info">En transit</StatusBadge>
          <StatusBadge tone="premium">VIP</StatusBadge>
          <StatusBadge>Brouillon</StatusBadge>
        </div>
      </Card>
    </div>

    <Card title="Boutons">
      <div className="ds-row">
        <DsButton icon="plus">Principal</DsButton>
        <DsButton variant="secondary">Secondaire</DsButton>
        <DsButton variant="ghost">Discret</DsButton>
        <DsButton variant="danger" icon="trash">Supprimer</DsButton>
        <DsButton variant="premium" icon="crown">Premium</DsButton>
        <DsButton busy>Enregistrement</DsButton>
        <DsButton disabled>Désactivé</DsButton>
        <DsButton size="sm" variant="secondary">Petit</DsButton>
        <DsButton size="lg">Grand (POS)</DsButton>
      </div>
    </Card>

    <div className="ds-grid">
      <Card title="Saisie de montant">
        <CurrencyInput label="Montant encaissé" currency="CDF" value={amount} onChange={setAmount} required hint="CDF : sans décimales"/>
        <CurrencyInput label="Montant en dollars" currency="USD" value={usd} onChange={setUsd}/>
      </Card>
      <Card title="Saisie de quantité">
        <QuantityInput label="Quantité reçue" units={units} value={qty.value} unit={qty.unit} baseLabel="bouteilles" onChange={setQty}/>
      </Card>
    </div>

    <div className="ds-grid">
      <KpiCard label="Ventes du jour" value="1 250 000 CDF" caption="Exemple" icon="cash-register" tone="green"/>
      <KpiCard label="Stock critique" value="4" caption="Exemple" icon="triangle-exclamation" tone="red"/>
      <KpiCard label="Commandes ouvertes" value="7" caption="Exemple" icon="receipt" tone="amber"/>
    </div>

    <Card title="Tableau de données">
      <DataTable data={sampleRows} columns={['ref','name','stock']}/>
    </Card>

    <div className="ds-grid">
      <Card title="État vide"><EmptyState icon="box-open" title="Aucun produit">Ajoutez un premier article pour commencer.</EmptyState></Card>
      <Card title="État d’erreur"><ErrorState onRetry={()=>{}}>Le serveur n’a pas répondu. Vos données locales sont conservées.</ErrorState></Card>
      <Card title="Chargement"><Skeleton lines={4}/></Card>
    </div>

    <Card title="Fenêtres et confirmations">
      <div className="ds-row">
        <DsButton variant="secondary" onClick={()=>setModal(true)}>Ouvrir une modale</DsButton>
        <DsButton variant="secondary" onClick={()=>setDrawer(true)}>Ouvrir un panneau latéral</DsButton>
        <DsButton variant="danger" onClick={()=>setConfirm(true)}>Annuler une vente</DsButton>
        <span className="rb-help">Palette de commandes : <kbd>Ctrl</kbd> + <kbd>K</kbd></span>
      </div>
    </Card>

    <Modal open={modal} title="Exemple de modale" onClose={()=>setModal(false)}
      footer={<DsButton onClick={()=>setModal(false)}>Fermer</DsButton>}>
      <p>Le focus reste dans la fenêtre. Échap ou un clic à l’extérieur la ferme.</p>
    </Modal>
    <Drawer open={drawer} title="Détail de l’article" onClose={()=>setDrawer(false)}
      footer={<DsButton variant="secondary" onClick={()=>setDrawer(false)}>Fermer</DsButton>}>
      <p>Les panneaux latéraux servent aux fiches et aux filtres avancés.</p>
    </Drawer>
    <ConfirmDialog open={confirm} title="Annuler la vente KIN1-2027-000123 ?" confirmLabel="Annuler la vente" confirmText="ANNULER"
      onClose={()=>setConfirm(false)} onConfirm={()=>setConfirm(false)}>
      <p>Un mouvement de stock compensatoire sera créé et l’opération sera inscrite au journal d’audit.</p>
    </ConfirmDialog>
  </div>
}
