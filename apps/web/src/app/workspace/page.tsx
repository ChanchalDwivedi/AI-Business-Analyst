import { LocalizedPageFrame } from "@/components/localized-page-frame";
import { DashboardWorkspace } from "@/components/dashboard-workspace";

export const metadata = { title: "Workspace" };

export default function WorkspacePage() {
  return (
    <LocalizedPageFrame page="workspace">
      <DashboardWorkspace />
    </LocalizedPageFrame>
  );
}
