import { EntityDetailPageClient } from "@/components/entity/EntityDetailPageClient";
import { SEED_ENTITIES } from "@/lib/seed-data";

export function generateStaticParams() {
  return SEED_ENTITIES.map((e) => ({ id: e.id }));
}

export default async function EntityDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <EntityDetailPageClient entityId={id} />;
}
