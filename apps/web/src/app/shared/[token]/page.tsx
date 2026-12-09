import { SharedDashboard } from "@/components/shared-dashboard";

export default async function SharedPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <main className="page-frame"><h1>Shared dashboard</h1><SharedDashboard token={token} /></main>;
}
