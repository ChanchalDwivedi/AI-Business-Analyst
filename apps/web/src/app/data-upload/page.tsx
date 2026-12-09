import { PageFrame } from "@/components/page-frame";
import { DashboardUpload } from "@/components/dashboard-upload";

export const metadata = { title: "Data upload" };

export default function DataUploadPage() {
  return (
    <PageFrame title="Data upload" description="Import files, preview their data, and choose a theme for your dashboard.">
      <DashboardUpload />
    </PageFrame>
  );
}
