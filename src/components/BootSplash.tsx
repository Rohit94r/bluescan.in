"use client";

import Image from "next/image";
import { useState } from "react";

export function BootSplash() {
  const [done, setDone] = useState(false);
  if (done) return null;
  // CSS hides the splash, so the page underneath is server-rendered and works even if scripts fail.
  return (
    <div aria-hidden onAnimationEnd={(e) => e.target === e.currentTarget && setDone(true)} className="animate-boot-out fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#090b10] text-[#e1e2ed] select-none">
      <div className="relative flex items-center justify-center w-28 h-28 mb-6">
        {/* Outer dashed rotating ring */}
        <div className="absolute inset-0 rounded-full border border-dashed border-[#353d52] animate-radar-spin-slow" />
        {/* Middle radar arc */}
        <svg
          className="absolute inset-2 w-24 h-24 animate-radar-spin"
          viewBox="0 0 100 100"
        >
          <defs>
            <linearGradient id="boot-sweep" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#2563eb" stopOpacity="0" />
              <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.95" />
            </linearGradient>
          </defs>
          <circle
            cx="50"
            cy="50"
            r="44"
            fill="none"
            stroke="#1b202e"
            strokeWidth="2"
          />
          <path
            d="M 50 6 A 44 44 0 0 1 94 50"
            fill="none"
            stroke="url(#boot-sweep)"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <circle cx="50" cy="14" r="2.5" fill="#93c5fd" />
        </svg>
        {/* Inner circle + star logo */}
        <div className="relative z-10 flex items-center justify-center w-14 h-14 rounded-full bg-[#10131c] border border-[#242a3b]">
          <Image
            src="/bluscan-star-logo.webp"
            alt="Dark Scan"
            width={28}
            height={28}
            className="h-7 w-7 object-contain invert hue-rotate-180"
            priority
          />
        </div>
      </div>

      <p className="font-headline text-sm font-semibold tracking-tight text-[#e1e2ed] mb-1.5">
        Loading Dark Scan...
      </p>
      <p className="font-body text-xs text-[#8d90a0] text-center max-w-xs leading-relaxed">
        Opening your workspace and scan history.
      </p>
    </div>
  );
}
