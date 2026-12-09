import { LocalizedPageFrame } from "@/components/localized-page-frame";
import { WorkspaceDirectory } from "@/components/workspace-directory";

export const metadata = { title: "Workspaces" };

export default function WorkspacesPage() {
  return <LocalizedPageFrame page="workspaces">
    <WorkspaceDirectory />
  </LocalizedPageFrame>;
}
