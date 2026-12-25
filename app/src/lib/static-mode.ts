export function isStaticMode(): boolean {
  return process.env.NEXT_PUBLIC_STATIC_MODE === "1";
}

export function getBasePath(): string {
  return process.env.NEXT_PUBLIC_BASE_PATH || "";
}

export function entityHref(id: string): string {
  if (isStaticMode()) {
    return `/entity?id=${encodeURIComponent(id)}`;
  }
  return `/entity/${encodeURIComponent(id)}`;
}
