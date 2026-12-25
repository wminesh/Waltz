"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { EntityDetailPageClient } from "@/components/entity/EntityDetailPageClient";
import { getBasePath } from "@/lib/static-mode";

export default function NotFound() {
  const [entityId, setEntityId] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    const base = getBasePath();
    let pathname = window.location.pathname;
    if (base && pathname.startsWith(base)) {
      pathname = pathname.slice(base.length) || "/";
    }
    const match = pathname.match(/^\/entity\/([^/]+)\/?$/);
    if (match?.[1]) {
      setEntityId(decodeURIComponent(match[1]));
    }
    setChecked(true);
  }, []);

  if (!checked) {
    return (
      <div className="p-8 text-sm text-[var(--muted-foreground)]">
        Loading…
      </div>
    );
  }

  if (entityId) {
    return <EntityDetailPageClient entityId={entityId} />;
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center">
      <h1 className="text-xl font-semibold mb-2">Page not found</h1>
      <p className="text-sm text-[var(--muted-foreground)] mb-4">
        The requested page could not be found.
      </p>
      <Link
        href="/"
        className="text-sm font-medium text-[var(--accent)] hover:underline"
      >
        Back to Home
      </Link>
    </div>
  );
}
