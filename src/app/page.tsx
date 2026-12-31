import { BackToTop } from "@/components/back-to-top";
import { LandingExperience } from "@/components/landing/landing-experience";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { findActiveTemplates } from "@/lib/repositories/templates";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const templates = await findActiveTemplates();

  return (
    <>
      <SiteHeader />
      <main>
        <LandingExperience templates={templates} />
      </main>
      <BackToTop />
      <SiteFooter />
    </>
  );
}
