export function formatBytes(bytes: number | null | undefined, digits?: number): string {
  const value = Number(bytes || 0);
  if (value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)));
  const scaled = value / 1024 ** index;
  const fixed = digits ?? (index >= 3 ? 2 : index === 2 ? 1 : 0);
  return `${scaled.toFixed(fixed)} ${units[index]}`;
}

export function formatDate(iso: string | null | undefined, includeTime = true): string {
  if (!iso) return "Never";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const datePart = date.toLocaleDateString(undefined, { month: "numeric", day: "numeric", year: "2-digit" });
  if (!includeTime) return datePart;
  const timePart = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${datePart} ${timePart}`;
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "Never";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return "never";
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return iso;
  const seconds = Math.max(0, Math.round((Date.now() - then) / 1000));
  if (seconds < 45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.round(months / 12)}y ago`;
}

export function basename(path: string | null | undefined): string {
  if (!path) return "";
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

export function shortPath(path: string | null | undefined, max = 42): string {
  if (!path) return "";
  if (path.length <= max) return path;
  return `...${path.slice(path.length - max + 3)}`;
}

export function folderHue(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(hash) % 360;
}

export function plural(count: number, word: string, pluralWord?: string): string {
  return `${count} ${count === 1 ? word : pluralWord || word + "s"}`;
}

export function maskLabel(mask: string): string {
  try {
    const value = Number.parseInt(mask, 0);
    if (!Number.isFinite(value) || value <= 0) return mask;
    return `${mask} · ${value.toString(2).split("1").length - 1} threads`;
  } catch {
    return mask;
  }
}

export function parseMaskThreads(mask: string): number {
  try {
    const value = Number.parseInt(mask, 0);
    if (!Number.isFinite(value) || value <= 0) return 0;
    return value.toString(2).split("1").length - 1;
  } catch {
    return 0;
  }
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
