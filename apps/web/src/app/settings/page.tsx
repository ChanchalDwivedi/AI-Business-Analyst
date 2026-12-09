import { AppearanceControls } from "@/components/appearance-controls";
import { ContentPanel, PageFrame } from "@/components/page-frame";
import { AccountControls } from "@/components/account-controls";

export const metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <PageFrame title="Settings">
      <ContentPanel title="Appearance">
        <AppearanceControls />
      </ContentPanel>
      <AccountControls />
    </PageFrame>
  );
}
