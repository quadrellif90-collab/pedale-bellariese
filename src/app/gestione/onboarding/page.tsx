import { requireStaffPage } from "@/lib/auth";
import { OnboardingHub } from "@/components/OnboardingHub";
export const dynamic="force-dynamic"; export const metadata={title:"Onboarding guidato"};
export default async function Page(){const session=await requireStaffPage();return <OnboardingHub session={session} audience="staff" back="/gestione/onboarding"/>;}
