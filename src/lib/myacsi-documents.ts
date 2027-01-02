export const MYACSI_DOC_MAX_BYTES = 30 * 1024 * 1024;
export function validateMyAcsiPdf(input:{name?:string;type?:string;size?:number;bytes?:Uint8Array}) {
  const name=String(input.name||""); const size=Number(input.size||0);
  if(!size) return {ok:false,error:"Seleziona un file PDF."};
  if(size>MYACSI_DOC_MAX_BYTES) return {ok:false,error:`Il PDF è ${(size/(1024*1024)).toFixed(1)} MB: il limite è 30 MB. Comprimilo e riprova.`};
  if(!/\.pdf$/i.test(name) && input.type!=="application/pdf") return {ok:false,error:"Carica solo PDF."};
  if(input.bytes && !(input.bytes[0]===0x25&&input.bytes[1]===0x50&&input.bytes[2]===0x44&&input.bytes[3]===0x46)) return {ok:false,error:"Il file non è un PDF valido."};
  return {ok:true,error:""};
}
export function myAcsiDocPatch(fileId:string,fileName:string,size:number,uid:string,at:string){
 return {fileId,fileName,mimeType:"application/pdf",fileSize:size,status:"archiviato",uploadedBy:uid,uploadedAt:at,updatedAt:at};
}
