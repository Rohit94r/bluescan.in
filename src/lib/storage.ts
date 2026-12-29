import type { ScanResult, VendorRecord } from "@/lib/types";

// v1 reports contained placeholder data, so they are not carried over.
const SCANS_KEY = "bluscan_scans_v2";
const OLD_SCANS_KEY = "bluscan_scans_v1";
const VENDORS_KEY = "bluscan_vendors_v1";
export const THEME_KEY = "bluscan_theme_v1";

export const MAX_LOCAL_VENDORS = 3;
export const MAX_LOCAL_SCANS = 30;
export const MAX_STORAGE_MB = 5;

function read<T>(key: string): T[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(value) ? (value as T[]) : [];
  } catch {
    return [];
  }
}

export const loadScans = () => read<ScanResult>(SCANS_KEY);
export const loadVendors = () => read<VendorRecord>(VENDORS_KEY);

/** Returns the scans that were kept: the oldest unpinned ones are dropped when the browser is full. */
export function saveScans(scans: ScanResult[]): ScanResult[] {
  let kept = scans;
  const dropOldest = () => {
    const index = kept.findLastIndex((s, i) => i > 0 && !s.pinned);
    kept = kept.filter((_, i) => i !== (index === -1 ? kept.length - 1 : index));
  };
  while (kept.length > MAX_LOCAL_SCANS) dropOldest();
  for (;;) {
    try {
      localStorage.setItem(SCANS_KEY, JSON.stringify(kept));
      return kept;
    } catch {
      // Storage can also be disabled entirely; the report then stays in memory only.
      if (kept.length <= 1) return kept;
      dropOldest();
    }
  }
}

export function saveVendors(vendors: VendorRecord[]): void {
  try {
    localStorage.setItem(VENDORS_KEY, JSON.stringify(vendors));
  } catch {}
}

export function clearLocalWorkspace(): void {
  try {
    for (const key of [SCANS_KEY, OLD_SCANS_KEY, VENDORS_KEY]) localStorage.removeItem(key);
  } catch {}
}

export function getStorageUsedMb(): number {
  try {
    const text = (localStorage.getItem(SCANS_KEY) ?? "") + (localStorage.getItem(VENDORS_KEY) ?? "");
    return new Blob([text]).size / (1024 * 1024);
  } catch {
    return 0;
  }
}

export function getSavedTheme(): "dark" | "light" {
  try {
    return localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export function saveTheme(theme: "dark" | "light"): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {}
}
