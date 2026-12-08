import { AppearanceControls } from "@/components/appearance-controls";
import { ContentPanel, PageFrame } from "@/components/page-frame";

export const metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <PageFrame title="Settings">
      <ContentPanel title="Appearance">
        <AppearanceControls />
        <p className="panel-note">Your theme is saved in this browser.</p>
      </ContentPanel>
    </PageFrame>
  );
}
