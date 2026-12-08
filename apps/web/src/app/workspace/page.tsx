import { ContentPanel, PageFrame } from "@/components/page-frame";
import { ActionLink } from "@/components/ui/action-link";

export const metadata = { title: "Workspace" };

export default function WorkspacePage() {
  return (
    <PageFrame title="Dashboard workspace" description="Build a dashboard around your data.">
      <ContentPanel title="Start with a dataset">
        <ActionLink href="/data-upload">Go to data upload</ActionLink>
      </ContentPanel>
    </PageFrame>
  );
}
