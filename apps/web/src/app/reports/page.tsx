import { LocalizedPageFrame } from "@/components/localized-page-frame";
import { ReportsWorkspace } from "@/components/reports-workspace";

export default function ReportsPage() {
  return <LocalizedPageFrame page="reports">
    <ReportsWorkspace />
  </LocalizedPageFrame>;
}
