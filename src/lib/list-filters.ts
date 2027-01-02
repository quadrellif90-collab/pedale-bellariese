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
