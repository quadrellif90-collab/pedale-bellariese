export type MyAcsiRow={firstName:string;lastName:string;birthDate:string;fiscalCode:string;cardNumber:string;year:string;type:string;category:string;status:string;officialAt:string;certExpiry:string;certStatus:string};
const H:Record<string,keyof MyAcsiRow>={"nome":"firstName","cognome":"lastName","data di nascita":"birthDate","codice fiscale":"fiscalCode","n. tessera":"cardNumber","n tessera":"cardNumber","anno tesseramento":"year","tipologia":"type","categoria":"category","stato":"status","data ufficializzazione":"officialAt","scadenza certificato":"certExpiry","stato certificato":"certStatus"};
const norm=(s:any)=>String(s??"").trim().toLowerCase();
export function parseMyAcsiRows(rows:Record<string,any>[]):MyAcsiRow[]{return rows.map(r=>{const o:any={firstName:"",lastName:"",birthDate:"",fiscalCode:"",cardNumber:"",year:"",type:"",category:"",status:"",officialAt:"",certExpiry:"",certStatus:""};for(const[k,v]of Object.entries(r)){const f=H[norm(k)];if(f)o[f]=String(v??"").trim();}o.fiscalCode=o.fiscalCode.toUpperCase();return o;}).filter(r=>r.firstName||r.lastName||r.cardNumber);}
export function diffMyAcsi(incoming:MyAcsiRow[],existing:any[]){const key=(x:any)=>String(x.fiscalCode||x.codiceFiscale||"").toUpperCase()||String(x.cardNumber||x.membershipNumber||"");const map=new Map(existing.map(e=>[key(e),e]));let nuovi=0,aggiornati=0,invariati=0;const changes:any[]=[];for(const r of incoming){const e=map.get(key(r));if(!e){nuovi++;changes.push({type:"nuovo",cardNumber:r.cardNumber,year:r.year});}else{const diff=["cardNumber","category","status","certExpiry"].filter(f=>String(e[f]??"")!==String((r as any)[f]??""));if(diff.length){aggiornati++;changes.push({type:"aggiorna",cardNumber:r.cardNumber,fields:diff});}else invariati++;}}return{totale:incoming.length,nuovi,aggiornati,invariati,changes};}

/** Anteprima incrocio: duplicati interni, conflitti tessera/persona, categorie, campi mancanti. Nessuna scrittura. */
export function previewMyAcsi(incoming:MyAcsiRow[],existing:any[]=[]){
 const name=(r:any)=>`${r.lastName||""} ${r.firstName||""}`.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
 const groups=(key:(r:MyAcsiRow)=>string)=>{const m=new Map<string,MyAcsiRow[]>();for(const r of incoming){const k=key(r);if(k)m.set(k,[...(m.get(k)||[]),r]);}return[...m.entries()].filter(([,v])=>v.length>1);};
 const dupFiscal=groups(r=>r.fiscalCode),dupCard=groups(r=>r.cardNumber?`${r.year}:${r.cardNumber}`:""),dupName=groups(name);
 const conflicts:any[]=[];
 for(const [k,v] of dupCard) if(new Set(v.map(name)).size>1)conflicts.push({type:"tessera-piu-persone",key:k,names:v.map(name)});
 for(const [k,v] of dupFiscal) if(new Set(v.map(r=>r.cardNumber)).size>1)conflicts.push({type:"persona-piu-tessere",key:k,cards:v.map(r=>r.cardNumber)});
 for(const [k,v] of dupName) if(new Set(v.map(r=>r.fiscalCode||r.cardNumber)).size>1)conflicts.push({type:"omonimi-o-duplicati",key:k,cards:v.map(r=>r.cardNumber)});
 const categories=[...new Set(incoming.map(r=>r.category).filter(Boolean))].sort();
 const missing=incoming.map((r,i)=>({index:i,fields:["firstName","lastName","fiscalCode","cardNumber","year","category","status","certExpiry"].filter(f=>!(r as any)[f])})).filter(x=>x.fields.length);
 const diff=diffMyAcsi(incoming,existing);
 return {...diff,categories,missing,conflicts,duplicates:{fiscalCode:dupFiscal.length,card:dupCard.length,name:dupName.length},ready:conflicts.length===0&&missing.length===0};
}
