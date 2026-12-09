import { LocalizedPageFrame } from "@/components/localized-page-frame";
import { DashboardLibrary } from "@/components/dashboard-library";

export const metadata = { title: "Dashboard library" };

export default function DashboardLibraryPage() {
  return (
    <LocalizedPageFrame page="library">
      <DashboardLibrary />
    </LocalizedPageFrame>
  );
}
