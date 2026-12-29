"use client";

import { useSyncExternalStore } from "react";
import {
  clearLocalWorkspace, getSavedTheme, getStorageUsedMb, loadScans, loadVendors, MAX_LOCAL_VENDORS, saveScans, saveTheme, saveVendors,
} from "@/lib/storage";
import type { ScanEvent, ScanMode, ScanResult, StageEvent, VendorRecord } from "@/lib/types";

export interface ActiveScan {
  target: string;
  mode: ScanMode;
  startedAt: number;
  events: StageEvent[];
  error: string | null;
}

export interface Workspace {
  scans: ScanResult[];
  vendors: VendorRecord[];
  theme: "dark" | "light";
  storageMb: number;
  openScanId: string | null;
  running: ActiveScan | null;
}

const SERVER_STATE: Workspace = { scans: [], vendors: [], theme: "dark", storageMb: 0, openScanId: null, running: null };
let state: Workspace | null = null;
const listeners = new Set<() => void>();
let controller: AbortController | null = null;

function get(): Workspace {
  state ??= { ...SERVER_STATE, scans: loadScans(), vendors: loadVendors(), theme: getSavedTheme(), storageMb: getStorageUsedMb() };
  return state;
}

function set(patch: Partial<Workspace>) {
  state = { ...get(), ...patch };
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Browser-local workspace shared by every page. Renders empty on the server, then fills in after hydration. */
export const useWorkspace = () => useSyncExternalStore(subscribe, get, () => SERVER_STATE);

function setScans(scans: ScanResult[], patch: Partial<Workspace> = {}) {
  const kept = saveScans(scans);
  set({ scans: kept, storageMb: getStorageUsedMb(), ...patch });
}

export function openScan(id: string) {
  cancelScan();
  set({ openScanId: id });
}

export function closeScan() {
  cancelScan();
  set({ openScanId: null });
}

export function togglePin(id: string) {
  setScans(get().scans.map((s) => (s.id === id ? { ...s, pinned: !s.pinned } : s)));
}

export function deleteScan(id: string) {
  setScans(get().scans.filter((s) => s.id !== id), get().openScanId === id ? { openScanId: null } : {});
}

export function addVendor(vendor: Omit<VendorRecord, "id" | "addedAt">) {
  const vendors = [...get().vendors, { ...vendor, id: crypto.randomUUID(), addedAt: new Date().toISOString() }].slice(0, MAX_LOCAL_VENDORS);
  saveVendors(vendors);
  set({ vendors, storageMb: getStorageUsedMb() });
}

export function removeVendor(id: string) {
  const vendors = get().vendors.filter((v) => v.id !== id);
  saveVendors(vendors);
  set({ vendors, storageMb: getStorageUsedMb() });
}

export function clearWorkspace() {
  cancelScan();
  clearLocalWorkspace();
  set({ scans: [], vendors: [], openScanId: null, storageMb: 0 });
}

export function toggleTheme() {
  const theme = get().theme === "dark" ? "light" : "dark";
  saveTheme(theme);
  document.documentElement.classList.toggle("dark", theme === "dark");
  set({ theme });
}

export function cancelScan() {
  controller?.abort();
  controller = null;
  if (get().running) set({ running: null });
}

export async function startScan(rawTarget: string, mode: ScanMode): Promise<void> {
  const target = rawTarget.trim();
  if (!target) return;
  cancelScan();
  const own = new AbortController();
  controller = own;
  const update = (patch: Partial<ActiveScan>) => {
    const running = get().running;
    if (controller === own && running) set({ running: { ...running, ...patch } });
  };
  set({ openScanId: null, running: { target, mode, startedAt: Date.now(), events: [], error: null } });

  try {
    const res = await fetch("/api/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target, mode }),
      signal: own.signal,
    });
    if (!res.ok || !res.body) {
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(data?.error ?? `The scanner answered HTTP ${res.status}.`);
    }
    let finished = false;
    const handle = (line: string) => {
      if (!line || controller !== own) return;
      const event = JSON.parse(line) as ScanEvent;
      if (event.type === "stage") update({ events: [...(get().running?.events ?? []), event] });
      else if (event.type === "error") throw new Error(event.message);
      else {
        finished = true;
        finish(event.result);
      }
    };
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    for (;;) {
      const { value, done } = await reader.read();
      buffer += value ?? "";
      const lines = buffer.split("\n");
      buffer = lines.pop()!;
      lines.forEach(handle);
      if (done) break;
    }
    handle(buffer);
    if (!finished && controller === own) throw new Error("The connection closed before the scan finished.");
  } catch (err) {
    if (own.signal.aborted) return;
    update({ error: err instanceof TypeError ? "The scanner could not be reached. Check your connection." : err instanceof Error ? err.message : "The scan failed." });
  }
}

function finish(result: ScanResult) {
  controller = null;
  const previous = get().scans.find((s) => s.target === result.target);
  const scan: ScanResult = { ...result, pinned: previous?.pinned ?? false, previousScore: previous?.score ?? null };
  setScans([scan, ...get().scans.filter((s) => s.target !== scan.target)], { running: null, openScanId: scan.id });
}
