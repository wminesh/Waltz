"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { EntityDetailPageClient } from "@/components/entity/EntityDetailPageClient";

function EntityQueryContent() {
  const searchParams = useSearchParams();
  const id = searchParams.get("id") || "";
  if (!id) {
    return (
      <div className="p-8 text-sm text-[var(--muted-foreground)]">
        No entity ID specified.
      </div>
    );
  }
  return <EntityDetailPageClient entityId={id} />;
}

export default function EntityQueryPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-[var(--muted-foreground)]">
          Loading…
        </div>
      }
    >
      <EntityQueryContent />
    </Suspense>
  );
}
