import { PageFrame } from "@/components/page-frame";
import { ReportsWorkspace } from "@/components/reports-workspace";

export default function ReportsPage() {
  return <PageFrame title="Reports" description="Turn calculated analytics into evidence-backed reports, then export them or schedule delivery.">
    <ReportsWorkspace />
  </PageFrame>;
}
