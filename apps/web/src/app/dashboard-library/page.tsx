import { PageFrame } from "@/components/page-frame";
import { DashboardLibrary } from "@/components/dashboard-library";

export const metadata = { title: "Dashboard library" };

export default function DashboardLibraryPage() {
  return (
    <PageFrame title="Dashboard library">
      <DashboardLibrary />
    </PageFrame>
  );
}
