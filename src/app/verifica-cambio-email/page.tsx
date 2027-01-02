import Link from "next/link";
import { Notice } from "@/components/ui";
import { COLLECTIONS, getDoc, updateDoc } from "@/lib/data/db";
import { verifyAccountToken } from "@/lib/data/auth";
export const dynamic = "force-dynamic";
export const metadata = { title: "Verifica nuova email" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string,string|string[]|undefined>> }) {
  const sp = await searchParams;
  const memberId = typeof sp.memberId === "string" ? sp.memberId : "";
  const token = typeof sp.token === "string" ? sp.token : "";
  let done = false;
  const member:any = memberId ? await getDoc(COLLECTIONS.members, memberId).catch(()=>null) : null;
  const req = member?.emailChangeRequest;
  if (member && req?.status === "in_attesa_verifica" && req.nonce && await verifyAccountToken(`${memberId}:email:${req.nonce}`, token, "verifica-email").catch(()=>false)) {
    await updateDoc(COLLECTIONS.members, memberId, { emailChangeRequest: { ...req, status: "in_attesa_admin", emailVerifiedAt: new Date().toISOString() } });
    done = true;
  }
  return <main className="container-pb py-16"><h1 className="display text-4xl">{done ? "Nuova email verificata." : "Link non valido o scaduto."}</h1>
  {done ? <p className="mt-4 text-nero/70">La segreteria deve approvare il collegamento alla scheda esistente. Dopo l'approvazione riceverai un nuovo invito personale: tessere e certificati restano sulla scheda originale.</p>
  : <Notice tone="error" className="mt-6">Chiedi alla segreteria un nuovo invito personale.</Notice>}
  <Link href="/login" className="btn-primary mt-8 inline-flex">Vai al login</Link></main>;
}
