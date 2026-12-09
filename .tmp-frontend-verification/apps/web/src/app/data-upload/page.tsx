import { LocalizedPageFrame } from "@/components/localized-page-frame";
import { DashboardUpload } from "@/components/dashboard-upload";

export const metadata = { title: "Data upload" };

export default function DataUploadPage() {
  return (
    <LocalizedPageFrame page="upload">
      <DashboardUpload />
    </LocalizedPageFrame>
  );
}
