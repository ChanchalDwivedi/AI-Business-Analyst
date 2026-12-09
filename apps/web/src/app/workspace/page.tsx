import { PageFrame } from "@/components/page-frame";
import { DashboardWorkspace } from "@/components/dashboard-workspace";

export const metadata = { title: "Workspace" };

export default function WorkspacePage() {
  return (
    <PageFrame title="Dashboard workspace" description="Build a dashboard around your data.">
      <DashboardWorkspace />
    </PageFrame>
  );
}
