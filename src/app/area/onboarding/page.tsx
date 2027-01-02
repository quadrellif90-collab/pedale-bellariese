import { requireMemberPage } from "@/lib/auth";
import { OnboardingHub } from "@/components/OnboardingHub";
export const dynamic="force-dynamic"; export const metadata={title:"Onboarding guidato"};
export default async function Page(){const session=await requireMemberPage();return <OnboardingHub session={session} audience="member" back="/area/onboarding"/>;}
