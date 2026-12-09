import { PageFrame } from "@/components/page-frame";
import { ActionLink } from "@/components/ui/action-link";

export default function NotFound() {
  return (
    <PageFrame title="Page not found" description="Check the address or return to your workspace.">
      <ActionLink href="/workspace">Open workspace</ActionLink>
    </PageFrame>
  );
}
