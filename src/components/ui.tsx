import { CircleAlert, CircleCheck, CircleHelp, CircleX, Info } from "lucide-react";
import type { ReactNode } from "react";
import type { Check, TrustGrade } from "@/lib/types";

export const muted = "text-light-on-surface-variant dark:text-dark-on-surface-variant";
export const inset = "rounded-xl bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant/60";
export const ghostButton =
  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-xs font-label hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors cursor-pointer";
export const primaryButton =
  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2563eb] hover:bg-blue-700 text-white text-xs font-label font-medium transition-colors cursor-pointer";
export const field =
  "w-full px-3 py-2 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-sm focus:outline-none focus:border-blue-500";

export const tone = {
  good: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  warn: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  bad: "bg-red-500/15 text-red-700 dark:text-red-300",
  neutral: "bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant",
};

export function gradeTone(grade: TrustGrade): string {
  if (grade === "N/A") return tone.neutral;
  return grade.startsWith("A") ? tone.good : grade === "B" || grade === "C" ? tone.warn : tone.bad;
}

export const scoreTone = (score: number | null) =>
  score === null ? tone.neutral : score >= 85 ? tone.good : score >= 55 ? tone.warn : tone.bad;

export function Card({ title, aside, children, className = "" }: { title?: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-5 min-w-0 ${className}`}>
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="font-headline text-title-md">{title}</h2>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

export function Pill({ className = tone.neutral, children }: { className?: string; children: ReactNode }) {
  return <span className={`font-mono text-[11px] px-2 py-0.5 rounded whitespace-nowrap ${className}`}>{children}</span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className={`text-xs py-3 ${muted}`}>{children}</p>;
}

const STATUS = {
  fail: { icon: CircleX, label: "Failed", tone: tone.bad, color: "text-red-600 dark:text-red-400" },
  warn: { icon: CircleAlert, label: "Improve", tone: tone.warn, color: "text-amber-600 dark:text-amber-400" },
  pass: { icon: CircleCheck, label: "Passed", tone: tone.good, color: "text-emerald-600 dark:text-emerald-400" },
  info: { icon: Info, label: "Info", tone: tone.neutral, color: "text-blue-600 dark:text-blue-400" },
  unknown: { icon: CircleHelp, label: "Not checked", tone: tone.neutral, color: "text-light-outline dark:text-dark-outline" },
};
const ORDER = { fail: 0, warn: 1, info: 2, unknown: 3, pass: 4 };
const SEVERITY = { critical: 0, high: 1, medium: 2, low: 3 };

export const byUrgency = (a: Check, b: Check) => ORDER[a.status] - ORDER[b.status] || SEVERITY[a.severity] - SEVERITY[b.severity];

export function CheckList({ checks }: { checks: Check[] }) {
  if (checks.length === 0) return <Empty>Nothing in this area could be checked on this target.</Empty>;
  return (
    <ul className="space-y-2">
      {[...checks].sort(byUrgency).map((c) => {
        const s = STATUS[c.status];
        const problem = c.status === "fail" || c.status === "warn";
        return (
          <li key={c.id} className={`${inset} p-3 flex items-start gap-3`}>
            <s.icon className={`w-4 h-4 mt-0.5 shrink-0 ${s.color}`} aria-hidden />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-label text-sm font-medium">{c.title}</span>
                <Pill className={s.tone}>{s.label}</Pill>
                {problem && <span className={`text-[11px] ${muted}`}>{c.severity} impact</span>}
              </div>
              <p className={`text-xs mt-1 wrap-anywhere ${muted}`}>{c.detail}</p>
              {c.fix && (problem || c.status === "info") && <p className="text-xs mt-1 wrap-anywhere"><span className="font-semibold">Fix: </span>{c.fix}</p>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
