export const MYACSI_REQUIRED_DOCS=["Atto Costitutivo","Statuto Sociale","Documento Presidente","Certificato Attribuzione Codice Fiscale","Domanda di Affiliazione Firmata","Variazione Statuto Sociale","Variazione Consiglio Direttivo","Verbale Nomina Responsabile","MOG / Codice di condotta"] as const;
export function membershipYear(m:any){return Number(m?.seasonYear??m?.season_year??m?.season??m?.year)||0;}
export function myAcsiYear(param:any,activeSeason:any){const raw=typeof activeSeason==="object"?activeSeason?.activeYear??activeSeason?.active_year??activeSeason?.activeSeason:activeSeason;const y=Number(param)||Number(raw)||new Date().getFullYear();return Math.min(2100,Math.max(2000,y));}
export function ageOn(birthDate:string,on:string){const b=Date.parse(birthDate),o=Date.parse(on);if(!b||!o)return null;const d=new Date(o),x=new Date(b);let a=d.getUTCFullYear()-x.getUTCFullYear();if(d.getUTCMonth()<x.getUTCMonth()||(d.getUTCMonth()===x.getUTCMonth()&&d.getUTCDate()<x.getUTCDate()))a--;return a;}
export function categoryWarning(category:string,birthDate:string,year:number){const age=ageOn(birthDate,`${year}-12-31`);if(age==null||!category)return"";const c=category.toUpperCase();if(c.includes("JUN")&&age>=19)return"Categoria JUN con età ≥19: verificare";if((c.includes("SEN")||c.includes("VET")||c.includes("GENT"))&&age<19)return"Categoria adulti con età <19: verificare";return"";}
export function memberBlocks(m:any,membership:any,cert:any,today:string){
 const blocks:string[]=[];
 if(!m?.fiscalCode&&!m?.codiceFiscale)blocks.push("CF mancante");
 if(!membership)blocks.push("Tesseramento assente");
 else{
  if(!membership.cardNumber&&!membership.membershipNumber)blocks.push("Numero tessera mancante");
  const st=String(membership.status||"").toLowerCase();
  if(st.includes("ufficializzare")||st.includes("bozza")||st.includes("attesa"))blocks.push("Tessera non ufficializzata");
  if(st.includes("rifiut"))blocks.push("Tessera rifiutata");
  if(st.includes("scadut"))blocks.push("Tessera scaduta");
 }
 const exp=String(cert?.expiresOn||cert?.expiryDate||membership?.certExpiry||"");
 if(!exp)blocks.push("Certificato mancante");
 else if(exp<today)blocks.push("Certificato scaduto");
 if(m?.consents&&m.consents.privacy!==true)blocks.push("Consenso privacy mancante");
 const warn=categoryWarning(String(membership?.category||m?.category||""),String(m?.birthDate||""),membershipYear(membership)||Number(today.slice(0,4)));
 if(warn)blocks.push(warn);
 return blocks;
}
export function eventBlock(member:any,membership:any,cert:any,today:string){const b=memberBlocks(member,membership,cert,today);return{allowed:b.length===0,blocks:b};}
export function documentChecklist(docs:any[],year:number){
 return MYACSI_REQUIRED_DOCS.map(title=>{
  const matches=docs.filter(d=>String(d.title||"").toLowerCase().includes(title.toLowerCase().split(" /")[0])&&(!d.year||Number(d.year)===year||title!=="Domanda di Affiliazione Firmata"));
  const latest=matches.sort((a,b)=>String(b.uploadedAt||b.updatedAt||"").localeCompare(String(a.uploadedAt||a.updatedAt||"")))[0];
  return{title,year,status:latest?.fileId?"archiviato":latest?"da-caricare":"mancante",version:latest?.version||(latest?.fileId?1:0),updatedAt:latest?.uploadedAt||latest?.updatedAt||""};
 });
}
export function myAcsiKpis(members:any[],memberships:any[],certs:any[],year:number,today:string){
 const ms=memberships.filter(m=>membershipYear(m)===year);
 const latest=new Map<string,any>();for(const c of certs){const cur=latest.get(c.memberId);if(!cur||String(c.expiresOn||"")>String(cur.expiresOn||""))latest.set(c.memberId,c);}
 let blocked=0,expiring=0,expired=0,missingCert=0;
 for(const m of members){const mem=ms.find(x=>x.memberId===m.id);if(!mem)continue;const cert=latest.get(m.id);const exp=String(cert?.expiresOn||mem.certExpiry||"");if(memberBlocks(m,mem,cert,today).length)blocked++;if(!exp)missingCert++;else if(exp<today)expired++;else if(exp<=new Date(Date.parse(today)+30*86400000).toISOString().slice(0,10))expiring++;}
 const official=ms.filter(m=>/ufficial|attiv|pubblic/i.test(String(m.status||""))&&!/ufficializzare/i.test(String(m.status||""))).length;const withCard=ms.filter(m=>m.cardNumber||m.membershipNumber).length;const memberIds=new Set(ms.map(m=>m.memberId));return{year,memberships:ms.length,members:memberIds.size,active:official,withCard,withoutCard:ms.length-withCard,blocked,expiring,expired,missingCert,official};
}
export function canMyAcsi(permissions:Iterable<string>){const p=new Set(permissions);return p.has("myacsi.manage");}
