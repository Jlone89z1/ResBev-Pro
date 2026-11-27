import React from 'react'
import {Records,operationKinds} from './records'
import {DataTable,Form,Grid,Panel,date,options,select,useSectionAnchor} from './ui'

export function Office({data,mutate,route}) {
  useSectionAnchor(route)
  return <Grid>
    <Records id="rb-section-expenses" title="Dépenses" table="expenses" data={data.expenses} columns={['incurred_on','label','category','amount']} mutate={mutate}/>
    <Records id="rb-section-staff" title="Personnel" table="employees" data={data.employees} columns={['name','position','contract']} mutate={mutate}/>
    <Panel title="Planning des équipes" wide>
      <Form fields={[select('employee_id','Employé',options(data.employees)),date('starts_at','Début',false,true),date('ends_at','Fin',false,true)]} submit={d=>mutate('shifts',d)}/>
      <DataTable data={data.shifts} columns={['name','starts_at','ends_at']}/>
    </Panel>
    <Records title="Suivi des opérations" table="operations" data={data.operations.map(o=>({...o,kindLabel:operationKinds.find(([k])=>k===o.kind)?.[1]}))}
      columns={['kindLabel','label','detail','due_on','status']} mutate={mutate} wide/>
  </Grid>
}
