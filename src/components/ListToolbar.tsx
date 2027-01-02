import Link from "next/link";
import { Icon, SubmitButton } from "@/components/ui";
export type FilterField={name:string;label:string;value:string;options:readonly {value:string;label:string}[]};
export function ListToolbar({action,q,placeholder,fields,sort,dir,sortOptions,total,shown,extra,qName="q",sortName="sort",dirName="dir"}:{action:string;q?:string;placeholder?:string;fields?:FilterField[];sort:string;dir:string;sortOptions:{value:string;label:string}[];total:number;shown:number;extra?:Record<string,string>;qName?:string;sortName?:string;dirName?:string}){
 return <form method="get" action={action} className="card-flat mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Filtri e ordinamento">
  {Object.entries(extra||{}).map(([k,v])=><input key={k} type="hidden" name={k} value={v}/>)}
  <div className="sm:col-span-2"><label className="label" htmlFor={`${action}-q`}>Cerca</label><input id={`${action}-q`} name={qName} defaultValue={q||""} className="input" placeholder={placeholder||"Cerca…"}/></div>
  {(fields||[]).map(f=><div key={f.name}><label className="label" htmlFor={`${action}-${f.name}`}>{f.label}</label><select id={`${action}-${f.name}`} name={f.name} defaultValue={f.value} className="select"><option value="">Tutti</option>{f.options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></div>)}
  <div><label className="label" htmlFor={`${action}-sort`}>Ordina per</label><select id={`${action}-sort`} name={sortName} defaultValue={sort} className="select">{sortOptions.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
  <div><label className="label" htmlFor={`${action}-dir`}>Direzione</label><select id={`${action}-dir`} name={dirName} defaultValue={dir} className="select"><option value="asc">Crescente ↑</option><option value="desc">Decrescente ↓</option></select></div>
  <div className="flex flex-wrap items-end gap-2 sm:col-span-2 xl:col-span-4">
   <SubmitButton variant="dark"><Icon name="search"/> Applica</SubmitButton>
   <Link href={action} className="btn-outline">Azzera filtri</Link>
   <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/60" aria-live="polite">{shown} di {total} risultati</span>
  </div>
 </form>;
}
