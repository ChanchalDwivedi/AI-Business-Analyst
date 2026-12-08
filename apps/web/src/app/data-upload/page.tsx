import { File, FileText, Table2 } from "lucide-react";
import { ContentPanel, PageFrame } from "@/components/page-frame";

export const metadata = { title: "Data upload" };

const formats = [
  { label: "CSV", Icon: File },
  { label: "Excel", Icon: Table2 },
  { label: "PDF", Icon: FileText },
];

export default function DataUploadPage() {
  return (
    <PageFrame title="Data upload">
      <ContentPanel title="Prepare your data">
        <ul className="format-list" aria-label="Planned file formats">
          {formats.map(({ label, Icon }) => (
            <li key={label}><Icon size={22} strokeWidth={1.7} aria-hidden="true" />{label}</li>
          ))}
        </ul>
        <p className="panel-note">File uploads will be available in a later release.</p>
      </ContentPanel>
    </PageFrame>
  );
}
