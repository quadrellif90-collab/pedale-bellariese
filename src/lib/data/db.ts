import "server-only";
import { isDemoData } from "@/lib/backend";
import * as sbReal from "@/lib/supabase/documents";
import * as demo from "@/lib/demo/store";
import { COLLECTIONS } from "./collections";
const sb: typeof sbReal = new Proxy({} as any, { get: (_t, prop) => (isDemoData() ? (demo as any)[prop] : (sbReal as any)[prop]) });
export type DataDoc<T = Record<string, any>> = T & { id: string; createdAt?: any; updatedAt?: any };
export type WhereFilter = sbReal.WhereFilter;
export type DocumentData = Record<string, any>;
export type DocumentReference<T = any> = ReturnType<typeof docRef>;
export type Transaction = ReturnType<typeof txQueue>;
export type WriteBatch = ReturnType<typeof txQueue>;
/** Sentinelle valori speciali risolte dall'adapter Supabase/demo. */
export const FieldValue = {
  serverTimestamp: () => ({ _methodName: "serverTimestamp" }),
  delete: () => ({ _methodName: "delete" }),
  increment: (n: number) => ({ _methodName: "increment", _operand: n }),
  arrayUnion: (...els: any[]) => ({ _methodName: "arrayUnion", _elements: els }),
  arrayRemove: (...els: any[]) => ({ _methodName: "arrayRemove", _elements: els }),
};
export class Timestamp {
  constructor(private seconds: number, private nanos = 0) {}
  static fromDate(d: Date) { return new Timestamp(Math.floor(d.getTime()/1000), (d.getTime()%1000)*1e6); }
  static now() { return Timestamp.fromDate(new Date()); }
  toDate() { return new Date(this.seconds*1000 + this.nanos/1e6); }
  toMillis() { return this.toDate().getTime(); }
  get _seconds() { return this.seconds; }
  get _nanoseconds() { return this.nanos; }
}
export function docRef(path: string, id?: string): any {
  const refId = id || Math.random().toString(36).slice(2, 22);
  return { id: refId, path: `${path}/${refId}`, collection: path,
    async get() { const d = await sb.sbGetDoc(path, refId); return { exists: Boolean(d), id: refId, ref: this, data: () => d ? (({id:_i,...r}:any)=>r)(d) : undefined }; },
    async set(data:any, opts?:any){ await sb.sbSetDoc(path, refId, data, Boolean(opts?.merge)); },
    async update(data:any){ await sb.sbUpdateDoc(path, refId, data); },
    async delete(){ await sb.sbDeleteDoc(path, refId); } };
}
export function col(path: string): any { return { path, doc: (id?:string)=>docRef(path,id) }; }
function txQueue(queue: sbReal.SbOp[] = []): any {
  const tx:any = { async get(ref:any){return ref.get();}, async getAll(...refs:any[]){return Promise.all(refs.map((ref)=>ref.get()));},
    set(ref:any,data:any,opts?:any){queue.push({op:"set",collection:ref.collection,id:ref.id,data,merge:Boolean(opts?.merge),guardUpdatedAt:opts?.guardUpdatedAt});return tx;},
    create(ref:any,data:any){queue.push({op:"create",collection:ref.collection,id:ref.id,data});return tx;},
    update(ref:any,data:any){queue.push({op:"update",collection:ref.collection,id:ref.id,data});return tx;},
    delete(ref:any){queue.push({op:"delete",collection:ref.collection,id:ref.id});return tx;},
    async commit(){await sb.sbApplyOps(queue);} };
  return tx;
}
export const getDoc = <T=any>(p:string,id:string)=>sb.sbGetDoc<T>(p,id) as Promise<DataDoc<T>|null>;
export async function getDocByRef(ref:any){ const s=await ref.get(); return s.exists?{id:s.id,...s.data()}:null; }
export const setDoc=(p:string,id:string,d:any,m=false)=>sb.sbSetDoc(p,id,d,m);
export const createDoc=(p:string,d:any,id?:string)=>sb.sbCreateDoc(p,d,id);
export const updateDoc=(p:string,id:string,d:any)=>sb.sbUpdateDoc(p,id,d);
export const deleteDoc=(p:string,id:string)=>sb.sbDeleteDoc(p,id);
export const upsertDoc=(p:string,id:string,d:any)=>sb.sbUpsertDoc(p,id,d);
export const listDocs=<T=any>(p:string,f:WhereFilter[]=[],o:[string,"asc"|"desc"]|null=null,l:number|null=null)=>sb.sbListDocs<T>(p,f,o,l) as Promise<DataDoc<T>[]>;
export const listAllDocs=<T=any>(p:string,f:WhereFilter[]=[],o:[string,"asc"|"desc"]|null=null,m=5000)=>sb.sbListAllDocs<T>(p,f,o,m) as Promise<DataDoc<T>[]>;
export const countDocs=(p:string,f:WhereFilter[]=[])=>sb.sbCountDocs(p,f);
export const getSetting=<T=any>(p:string,fb:T)=>sb.sbGetSetting<T>(p,fb);
export const setSetting=(p:string,d:any)=>sb.sbSetSetting(p,d);
export const where=(field:string,op:WhereFilter[1],value:any):WhereFilter=>[field,op,value];
export const orderBy=(field:string,dir:"asc"|"desc"="asc"):[string,"asc"|"desc"]=>[field,dir];
export const getBatch=()=>txQueue([]);
export async function runTransaction<T>(fn:(tx:any)=>Promise<T>):Promise<T>{ const q:sbReal.SbOp[]=[]; const r=await fn(txQueue(q)); await sb.sbApplyOps(q); return r; }
export { COLLECTIONS };
