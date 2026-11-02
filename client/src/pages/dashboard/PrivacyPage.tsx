import { useState } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { useAuth } from "@/context/AuthContext";
import { MyData } from "@/features/privacy/MyData";
import { Requests } from "@/features/privacy/Requests";
import { ROLES } from "@/utils/roles";

export default function PrivacyPage() {
  const { user } = useAuth();
  const admin = user?.role === ROLES.ADMIN || user?.role === ROLES.SUPER_ADMIN;
  const [tab, setTab] = useState("requests");
  return (
    <>
      <PageHeader title={admin ? "Data requests" : "My data"} description={admin ? "Export and erase personal data." : "Download your data or ask for it to be erased."} />
      {admin ? (
        <>
          <Tabs tabs={[{ value: "requests", label: "Requests" }, { value: "mine", label: "My own data" }]} active={tab} onChange={setTab} className="mb-6" />
          {tab === "requests" ? <Requests /> : <MyData />}
        </>
      ) : <MyData />}
    </>
  );
}
