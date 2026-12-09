import { PageFrame } from "@/components/page-frame";
import { WorkspaceDirectory } from "@/components/workspace-directory";

export const metadata = { title: "Workspaces" };

export default function WorkspacesPage() {
  return <PageFrame title="Workspaces" description="Share dashboards and manage who can access them.">
    <WorkspaceDirectory />
  </PageFrame>;
}
