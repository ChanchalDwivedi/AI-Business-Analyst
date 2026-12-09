"use client";

import { PageFrame } from "@/components/page-frame";

export default function RouteError({ reset }: { reset: () => void }) {
  return (
    <PageFrame title="Page unavailable">
      <p className="feedback mb-4" data-tone="error" role="alert">Try loading this page again.</p>
      <button type="button" className="primary-action" onClick={reset}>Try again</button>
    </PageFrame>
  );
}
