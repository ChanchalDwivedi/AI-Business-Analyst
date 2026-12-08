import { ContentPanel, PageFrame } from "@/components/page-frame";
import { ActionLink } from "@/components/ui/action-link";

export const metadata = { title: "Dashboard library" };

export default function DashboardLibraryPage() {
  return (
    <PageFrame title="Dashboard library">
      <ContentPanel title="No saved dashboards yet">
        <ActionLink href="/workspace">Open workspace</ActionLink>
      </ContentPanel>
    </PageFrame>
  );
}
