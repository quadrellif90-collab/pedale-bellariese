export type SearchParams=Record<string,string|string[]|undefined>;
export const param=(sp:SearchParams,k:string)=>typeof sp[k]==="string"?(sp[k] as string).trim():"";
export const norm=(v:unknown)=>String(v??"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
export const matches=(q:string,...vals:unknown[])=>!q||norm(vals.join(" ")).includes(norm(q));
export type SortDir="asc"|"desc";
export function sortRows<T>(rows:T[],key:string,dir:string,get:(r:T,k:string)=>unknown,allowed:string[],fallback:string){
 const k=allowed.includes(key)?key:fallback; const m=dir==="desc"?-1:1;
 return [...rows].sort((a,b)=>{const x=get(a,k),y=get(b,k);const nx=Number(x),ny=Number(y);
  const c=(x!==""&&y!==""&&Number.isFinite(nx)&&Number.isFinite(ny))?nx-ny:norm(x).localeCompare(norm(y),"it",{numeric:true});
  return c*m;});
}
export const sortLabel=(k:string,dir:string)=>`${k}:${dir==="desc"?"desc":"asc"}`;

export type Page<T>={rows:T[];page:number;totalPages:number;total:number;pageSize:number;from:number;to:number};
/** Pagina richiesta dai parametri URL: intero >=1, altrimenti 1. */
export const pageParam=(sp:SearchParams,k="pagina")=>{const n=Number.parseInt(param(sp,k),10);return Number.isFinite(n)&&n>0?n:1;};
/**
 * Paginazione lato presentazione per le liste già filtrate/ordinate: pagina
 * fuori range riportata all'ultima valida, mai righe perse in silenzio
 * (prima alcune liste tagliavano a 300 senza modo di vedere il resto).
 */
export function paginate<T>(rows:T[],page:number,pageSize=50):Page<T>{
 const total=rows.length; const size=Math.max(1,Math.floor(pageSize)||50);
 const totalPages=Math.max(1,Math.ceil(total/size));
 const current=Math.min(Math.max(1,Math.floor(page)||1),totalPages);
 const start=(current-1)*size; const slice=rows.slice(start,start+size);
 return {rows:slice,page:current,totalPages,total,pageSize:size,from:total?start+1:0,to:start+slice.length};
}
