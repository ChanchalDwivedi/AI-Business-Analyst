"use client";

import { useEffect, useState } from "react";
import { SharedDashboard } from "@/components/shared-dashboard";

export default function SharedDashboardPage() {
  const [token, setToken] = useState<string>();
  useEffect(() => {
    const value = window.location.hash.slice(1);
    window.history.replaceState(null, "", "/shared");
    if (value && value.length <= 100) setToken(value);
  }, []);
  return <main className="page-frame"><h1>Shared dashboard</h1>{token ? <SharedDashboard token={token} /> : <p role="status">This share link is invalid or expired.</p>}</main>;
}
