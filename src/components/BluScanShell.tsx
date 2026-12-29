"use client";

import {
  BookOpen,
  Download,
  Filter,
  HardDrive,
  History,
  Moon,
  Network,
  PanelLeft,
  Plus,
  Scan,
  Sun,
  Users,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { MAX_LOCAL_VENDORS, MAX_STORAGE_MB } from "@/lib/storage";
import { addVendor, closeScan, openScan, removeVendor, startScan, toggleTheme, useWorkspace } from "@/lib/workspace";
import { field, ghostButton, gradeTone, muted, primaryButton } from "@/components/ui";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<unknown>;
}

/** `immersive` starts with the sidebar closed and lays the top bar over a dark full-bleed hero. */
export function BluScanShell({ children, immersive = false }: { children: ReactNode; immersive?: boolean }) {
  const router = useRouter();
  const { scans, vendors, theme, storageMb } = useWorkspace();
  const pathname = usePathname();
  // null: follow the screen size (open on desktop, closed on phones) until the user chooses.
  const [sidebarOpen, setSidebarOpen] = useState<boolean | null>(null);
  const installPrompt = useRef<InstallPromptEvent | null>(null);
  const [scanFilter, setScanFilter] = useState("");
  const [showVendorModal, setShowVendorModal] = useState(false);
  const [showInstallHelp, setShowInstallHelp] = useState(false);
  const [vendorError, setVendorError] = useState<string | null>(null);
  const [vendorName, setVendorName] = useState("");
  const [vendorDomain, setVendorDomain] = useState("");
  const [vendorCategory, setVendorCategory] = useState("Cloud / SaaS");

  const filteredScans = scans.filter((s) =>
    s.target.toLowerCase().includes(scanFilter.trim().toLowerCase())
  );

  const storagePercent = Math.min(100, (storageMb / MAX_STORAGE_MB) * 100);

  useEffect(() => {
    const capture = (e: Event) => {
      e.preventDefault();
      installPrompt.current = e as InstallPromptEvent;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setShowVendorModal(false);
      setShowInstallHelp(false);
    };
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  /** On phones the sidebar covers the page, so it closes after a choice. */
  const closeOnPhone = () => {
    if (window.matchMedia("(max-width: 767px)").matches) setSidebarOpen(false);
  };
  const toggleSidebar = () =>
    setSidebarOpen((open) => !(open ?? (!immersive && window.matchMedia("(min-width: 768px)").matches)));
  const goHome = () => {
    closeOnPhone();
    if (pathname !== "/") router.push("/");
  };

  const handleInstall = async () => {
    if (!installPrompt.current) return setShowInstallHelp(true);
    await installPrompt.current.prompt();
    installPrompt.current = null;
  };

  const handleCreateVendor = (e: React.FormEvent) => {
    e.preventDefault();
    const domain = vendorDomain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/?#].*$/, "");
    if (!/^[^\s.]+(\.[^\s.]+)+$/.test(domain)) return setVendorError("Enter a domain such as example.com.");
    if (vendors.some((v) => v.domain === domain)) return setVendorError("That domain is already in your vendors.");
    addVendor({ name: vendorName.trim(), domain, category: vendorCategory });
    setVendorName("");
    setVendorDomain("");
    setVendorError(null);
    setShowVendorModal(false);
  };

  return (
    <div className="flex min-h-screen w-full bg-light-surface dark:bg-dark-surface-container-lowest text-light-on-surface dark:text-dark-on-surface">
      {/* Left Sidebar */}
      {sidebarOpen !== false && !(immersive && sidebarOpen === null) && (
        <aside className={`${sidebarOpen === null ? "hidden md:flex" : "flex"} fixed inset-y-0 left-0 z-40 overflow-y-auto scrollbar-themed md:sticky md:top-0 md:h-screen w-72 shrink-0 border-r border-light-outline-variant dark:border-dark-outline-variant/60 bg-light-surface dark:bg-dark-surface flex-col justify-between p-gutter-lg gap-gutter-lg`}>
          <div className="flex flex-col gap-gutter-lg">
            {/* Brand Header */}
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  closeScan();
                  goHome();
                }}
                className="flex items-center gap-gutter-sm text-light-on-surface dark:text-dark-on-surface cursor-pointer"
              >
                <span className="font-headline text-headline-md tracking-tight">
                  DARK SCAN
                </span>
                <Image
                  src="/bluscan-star-logo.webp"
                  alt=""
                  width={36}
                  height={36}
                  className="h-9 w-9 shrink-0 object-contain dark:invert dark:hue-rotate-180"
                />
              </button>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label="Collapse sidebar"
                className="inline-flex items-center justify-center w-8 h-8 rounded-[8px] text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Primary Navigation */}
            <nav aria-label="Primary navigation" className="flex flex-col gap-gutter-xs">
              <Link
                href="/"
                onClick={() => {
                  closeScan();
                  closeOnPhone();
                }}
                className={`flex items-center gap-gutter-md px-gutter-md py-gutter-sm rounded-[8px] text-left transition-colors ${
                  pathname === "/"
                    ? "bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface"
                    : "text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
                }`}
              >
                <Scan className="w-[18px] h-[18px] text-light-primary dark:text-dark-primary shrink-0" />
                <span className="font-label text-label-lg">New Scan</span>
              </Link>

              <Link
                href="/workspace"
                className={`flex items-center justify-between gap-gutter-md px-gutter-md py-gutter-sm rounded-[8px] text-left transition-colors ${
                  pathname === "/workspace"
                    ? "bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface"
                    : "text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
                }`}
              >
                <span className="flex items-center gap-gutter-md">
                  <Network className="w-[18px] h-[18px] shrink-0" />
                  <span className="font-label text-label-lg">Work Space</span>
                </span>
              </Link>

              <Link
                href="/blog"
                className="flex items-center gap-gutter-md px-gutter-md py-gutter-sm rounded-[8px] text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors"
              >
                <BookOpen className="w-[18px] h-[18px] shrink-0" />
                <span className="font-label text-label-lg">Guides</span>
              </Link>
            </nav>

            {/* Recent Scans */}
            <section className="flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between px-gutter-xs">
                <h2 className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center gap-gutter-sm">
                  <History className="w-4 h-4 shrink-0" />
                  <span>Recent Scans</span>
                </h2>
              </div>

              <div className="relative flex items-center">
                <Filter className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-3 pointer-events-none" />
                <input
                  type="search"
                  aria-label="Filter recent scans"
                  value={scanFilter}
                  onChange={(e) => setScanFilter(e.target.value)}
                  placeholder={`Filter & Search (${scans.length})`}
                  className="w-full rounded-[8px] bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant pl-9 pr-gutter-md py-gutter-sm font-body text-body-sm text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant focus:outline-none focus:border-dark-primary-container"
                />
              </div>

              {filteredScans.length === 0 ? (
                <p className="px-gutter-xs py-gutter-sm font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {scans.length ? "No matching scans." : "No scans yet."}
                </p>
              ) : (
                <div className="max-h-44 overflow-y-auto space-y-1 scrollbar-themed">
                  {filteredScans.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        openScan(s.id);
                        goHome();
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-[8px] hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-left transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-xs text-light-on-surface dark:text-dark-on-surface truncate">
                          {s.target}
                        </div>
                        <div className={`font-body text-[11px] ${muted}`}>
                          {s.mode}
                        </div>
                      </div>
                      <span className={`font-mono text-[11px] px-1.5 py-0.5 rounded shrink-0 ${gradeTone(s.trustGrade)}`}>
                        {s.trustGrade}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Vendors */}
            <section className="flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between px-gutter-xs">
                <h2 className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center gap-gutter-sm">
                  <Users className="w-4 h-4 shrink-0" />
                  <span>
                    Vendors ({vendors.length}/{MAX_LOCAL_VENDORS})
                  </span>
                </h2>
              </div>

              {vendors.length > 0 && (
                <div className="space-y-1">
                  {vendors.map((v) => (
                    <div key={v.id} className="flex items-center gap-1">
                      <button
                        type="button"
                        title={`Scan ${v.domain}`}
                        onClick={() => {
                          void startScan(v.domain, "Quick Scan");
                          goHome();
                        }}
                        className="min-w-0 flex-1 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[8px] bg-light-surface-container dark:bg-dark-surface-container-low hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container border border-light-outline-variant/50 dark:border-dark-outline-variant/50 text-left cursor-pointer"
                      >
                        <span className="text-xs font-medium truncate">{v.name}</span>
                        <span className="font-mono text-[11px] text-blue-700 dark:text-blue-400 truncate">{v.domain}</span>
                      </button>
                      <button type="button" onClick={() => removeVendor(v.id)} aria-label={`Remove ${v.name}`} className={`p-1.5 rounded cursor-pointer hover:text-red-500 ${muted}`}>
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                disabled={vendors.length >= MAX_LOCAL_VENDORS}
                onClick={() => setShowVendorModal(true)}
                className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded-[8px] bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high disabled:opacity-50 font-label text-label-lg transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add New Vendor</span>
              </button>
            </section>
          </div>

          {/* Sidebar Bottom */}
          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={() => void handleInstall()}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-[10px] bg-[#2563eb] hover:bg-blue-500 text-white font-label text-sm font-medium transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Install App</span>
            </button>

            <div className="px-1">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="flex items-center gap-1.5 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <HardDrive className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Local Storage</span>
                </span>
                <span className="font-mono text-[11px] tabular-nums">
                  {storageMb.toFixed(2)} / {MAX_STORAGE_MB} MB
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high overflow-hidden">
                <div
                  className="h-full bg-emerald-400 transition-all"
                  style={{ width: `${Math.max(2, storagePercent)}%` }}
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle color theme"
                className="w-10 h-10 shrink-0 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors cursor-pointer"
              >
                {theme === "dark" ? (
                  <Moon className="w-4 h-4" />
                ) : (
                  <Sun className="w-4 h-4" />
                )}
              </button>

              <p className={`text-[11px] leading-snug ${muted}`}>Reports are saved in this browser only.</p>
            </div>
          </div>
        </aside>
      )}

      {/* Main Content Area */}
      <div className="relative flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className={`h-14 shrink-0 px-4 md:px-6 flex items-center justify-between ${immersive ? "dark absolute inset-x-0 top-0 z-10" : ""}`}>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Toggle sidebar"
              className="inline-flex items-center justify-center w-8 h-8 rounded-[8px] text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors cursor-pointer"
            >
              <PanelLeft className="w-[18px] h-[18px]" />
            </button>
          </div>
          <nav aria-label="Site" className={`flex items-center gap-4 text-xs ${muted}`}>
            <Link href="/how-it-works" className="hover:underline">How it works</Link>
            <Link href="/blog" className="hover:underline">Guides</Link>
            <Link href="/privacy" className="hover:underline">Privacy</Link>
          </nav>
        </header>

        <main className="flex-1 flex flex-col">{children}</main>
      </div>

      {showVendorModal && (
        <Modal title="Add New Vendor" onClose={() => setShowVendorModal(false)}>
          <form onSubmit={handleCreateVendor} className="space-y-3">
            <label className={`block text-xs font-label ${muted}`}>
              Vendor name
              <input type="text" required autoFocus maxLength={80} value={vendorName} onChange={(e) => setVendorName(e.target.value)} placeholder="e.g., Example Payments" className={`${field} mt-1`} />
            </label>
            <label className={`block text-xs font-label ${muted}`}>
              Primary domain
              <input type="text" required value={vendorDomain} onChange={(e) => setVendorDomain(e.target.value)} placeholder="e.g., example.com" className={`${field} mt-1 font-mono`} />
            </label>
            <label className={`block text-xs font-label ${muted}`}>
              Category
              <select value={vendorCategory} onChange={(e) => setVendorCategory(e.target.value)} className={`${field} mt-1`}>
                {["Cloud / SaaS", "Payments / FinTech", "Identity & Auth", "Infrastructure", "Other"].map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
            {vendorError && <p role="alert" className="text-xs text-red-700 dark:text-red-300">{vendorError}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowVendorModal(false)} className={ghostButton}>Cancel</button>
              <button type="submit" className={primaryButton}>Save vendor</button>
            </div>
          </form>
        </Modal>
      )}

      {showInstallHelp && (
        <Modal title="Install Dark Scan" onClose={() => setShowInstallHelp(false)}>
          <p className={`text-xs leading-relaxed ${muted}`}>
            In Chrome or Edge, use the install icon in the address bar. In Safari, choose Share, then Add to Dock or Add to Home Screen. If you do not see the option, Dark Scan may already be installed.
          </p>
        </Modal>
      )}
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-md rounded-2xl bg-light-surface dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-headline text-lg font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className={`cursor-pointer ${muted}`}><X className="w-4 h-4" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
