import { PageFrame } from "@/components/page-frame";
import { DashboardUpload } from "@/components/dashboard-upload";
import { ExternalSqlConnections } from "@/components/external-sql-connections";

export const metadata = { title: "Data upload" };

export default function DataUploadPage() {
  return (
    <PageFrame title="Data upload" description="Import files, preview their data, and choose a theme for your dashboard.">
      <DashboardUpload />
      <ExternalSqlConnections />
    </PageFrame>
  );
}
