/** Chiave dello schermo dall'URL `/play/<chiave>`. */
export function screenKeyFromPath(pathname: string): string | null {
  const match = /^\/play\/([A-Za-z0-9_-]+)\/?$/.exec(pathname);
  return match?.[1] ?? null;
}
