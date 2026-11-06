import { ExternalLink } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/layout/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { PUBLIC_SITE_URL } from "@/api/websiteApi";
import { useAuth } from "@/context/AuthContext";
import { ContentTab } from "@/features/website/ContentTab";
import { EnquiriesTab } from "@/features/website/EnquiriesTab";
import { useEnquiries } from "@/features/website/hooks";
import { NewsTab } from "@/features/website/NewsTab";
import { PhotosTab } from "@/features/website/PhotosTab";
import { ROLES } from "@/utils/roles";

export default function WebsitePage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const officer = user?.role === ROLES.ADMISSIONS_OFFICER; // handles enquiries, doesn't edit the site
  const fresh = useEnquiries("new", 1).data?.newCount ?? 0;
  const tabs = [...(officer ? [] : [{ value: "content", label: "Pages" }, { value: "news", label: "News & events" }, { value: "photos", label: "Photos" }]), { value: "enquiries", label: fresh ? `Enquiries (${fresh})` : "Enquiries" }];
  const wanted = params.get("tab") ?? tabs[0]!.value;
  const active = tabs.some((t) => t.value === wanted) ? wanted : tabs[0]!.value;
  return (
    <>
      <PageHeader title="Website" description="The public site families see before they apply."
        actions={<a href={PUBLIC_SITE_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-control border border-line bg-surface px-4 py-2 text-sm font-medium text-fg shadow-soft hover:bg-sunken">View website <ExternalLink className="h-4 w-4" aria-hidden="true" /></a>} />
      <Tabs tabs={tabs} active={active} onChange={(v) => setParams({ tab: v })} className="mb-6" />
      {active === "content" && <ContentTab />}
      {active === "news" && <NewsTab />}
      {active === "photos" && <PhotosTab />}
      {active === "enquiries" && <EnquiriesTab />}
    </>
  );
}
