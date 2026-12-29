"use client";

import { useEffect, useRef, useState } from "react";

const CODE = [
  "GET / HTTP/2", "host: target", "accept: text/html", "", "strict-transport-security", "  max-age=31536000", "content-security-policy",
  "  default-src 'self'", "x-frame-options: DENY", "", "tls.version = 1.3", "cert.verify(chain)", "cert.daysRemaining", "", "dns.resolve(MX)",
  "v=spf1 -all", "v=DMARC1; p=reject", "", "for (const page of site)", "  audit(page.title)", "  audit(page.links)", "", "robots.allows('/')", "sitemap.parse()", "",
];

function noise(x: number, y: number): number {
  const hash = (a: number, b: number) => {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const xi = Math.floor(x), yi = Math.floor(y);
  const u = (x - xi) ** 2 * (3 - 2 * (x - xi)), v = (y - yi) ** 2 * (3 - 2 * (y - yi));
  const top = hash(xi, yi) * (1 - u) + hash(xi + 1, yi) * u;
  return top * (1 - v) + (hash(xi, yi + 1) * (1 - u) + hash(xi + 1, yi + 1) * u) * v;
}

/** A synthetic whorl fingerprint: ridges are the level lines of a warped spiral, so it belongs to nobody. */
function drawFingerprint(): HTMLCanvasElement {
  const w = 440, h = 580;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(w, h);
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const x = (px - w / 2) / (w / 2), y = (py - h / 2) / (h / 2);
      const edge = 1 - (Math.abs(x / 0.97) ** 2.3 + Math.abs(y / 0.97) ** 2.5) - noise(x * 9 + 40, y * 9) * 0.13;
      if (edge <= 0) continue;
      const wx = x * 1.04 + (noise(x * 2.6 + 5, y * 2.6) - 0.5) * 0.2;
      const wy = y * 1.12 - 0.12 + (noise(x * 2.6, y * 2.6 + 9) - 0.5) * 0.2;
      const spiral = Math.hypot(wx, wy) * 21 + Math.atan2(wy, wx) / (Math.PI * 2);
      // Lower ridges flatten into arches, as they do on a real finger.
      const arch = 21 * (wy + 0.3 * wx * wx) + 1;
      const t = Math.min(1, Math.max(0, (wy - 0.42) / 0.3));
      const ridge = Math.sin((spiral * (1 - t) + arch * t) * Math.PI * 2);
      const broken = noise(px / 5, py / 5) * 0.75 + noise(px / 34 + 70, py / 34) * 0.35;
      const alpha = Math.min(1, Math.max(0, (ridge + 0.32 - (broken > 0.8 ? 1.6 : 0)) * 2.2)) * Math.min(1, edge * 9);
      const i = (py * w + px) * 4;
      image.data[i] = 214;
      image.data[i + 1] = 236;
      image.data[i + 2] = 255;
      image.data[i + 3] = alpha * 240;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** Out-of-focus monitors and the hooded figure. Painted once, then only moved. */
function drawBackdrop(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 1500;
  canvas.height = 900;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#020509";
  ctx.fillRect(0, 0, 1500, 900);
  const blurred = document.createElement("canvas");
  blurred.width = 300;
  blurred.height = 180;
  const b = blurred.getContext("2d")!;
  const screens: [number, number, number, number, string][] = [
    [0, 4, 58, 50, "70,120,170"], [64, 0, 62, 44, "40,130,190"], [132, 6, 66, 42, "30,110,230"], [0, 68, 70, 48, "30,150,170"],
    [78, 62, 60, 50, "50,190,110"], [236, 0, 64, 56, "60,200,90"], [240, 66, 60, 52, "30,120,220"], [146, 60, 50, 40, "20,90,200"],
  ];
  screens.forEach(([x, y, w, h, rgb], s) => {
    b.fillStyle = `rgba(${rgb},0.12)`;
    b.fillRect(x, y, w, h);
    for (let line = 0; line < h / 3; line++) {
      b.fillStyle = `rgba(${rgb},${0.2 + noise(s * 7, line) * 0.6})`;
      b.fillRect(x + 3, y + 2 + line * 3, noise(line * 3.7, s * 5) * (w - 8), 1.6);
    }
  });
  // Upscaling a tiny image gives the soft focus without relying on canvas filters, which Safari lacks.
  ctx.imageSmoothingQuality = "high";
  ctx.globalAlpha = 0.75;
  for (const [dx, dy] of [[-5, -4], [5, 4], [5, -4], [-5, 4]]) {
    ctx.globalAlpha = 0.3;
    ctx.drawImage(blurred, dx, dy, 1500, 900);
  }
  ctx.globalAlpha = 1;

  const figure = new Path2D(
    "M1112 48 C1040 62 975 128 958 236 C950 300 936 344 884 374 C786 412 720 470 690 610 C672 720 664 800 660 900 L1500 900 C1500 760 1494 640 1470 560 C1440 456 1376 404 1290 372 C1250 352 1240 300 1232 236 C1220 140 1180 72 1112 48 Z"
  );
  const body = ctx.createLinearGradient(700, 0, 1500, 0);
  body.addColorStop(0, "#12304d");
  body.addColorStop(0.3, "#0b1828");
  body.addColorStop(0.6, "#060b13");
  body.addColorStop(1, "#0d2b2b");
  ctx.fillStyle = body;
  ctx.fill(figure);
  for (const [width, alpha] of [[16, 0.05], [7, 0.1], [2, 0.38]]) {
    ctx.strokeStyle = `rgba(90,175,255,${alpha})`;
    ctx.lineWidth = width;
    ctx.stroke(figure);
  }
  // The hood's opening: an empty black face with light catching the cloth around it.
  const opening = new Path2D("M1104 112 C1040 130 1012 200 1014 268 C1018 330 1056 380 1100 398 C1146 378 1178 328 1180 266 C1180 196 1158 132 1104 112 Z");
  const cloth = ctx.createRadialGradient(1100, 255, 90, 1100, 255, 190);
  cloth.addColorStop(0, "rgba(70,130,200,0.32)");
  cloth.addColorStop(1, "rgba(70,130,200,0)");
  ctx.save();
  ctx.clip(figure);
  ctx.fillStyle = cloth;
  ctx.fillRect(880, 40, 440, 440);
  ctx.restore();
  ctx.fillStyle = "#000204";
  ctx.fill(opening);
  ctx.strokeStyle = "rgba(130,195,255,0.28)";
  ctx.lineWidth = 3;
  ctx.stroke(opening);
  ctx.strokeStyle = "rgba(120,190,255,0.15)";
  ctx.lineWidth = 3;
  for (const fold of ["M962 330 C1000 400 1050 430 1094 440 C1150 430 1200 396 1238 326", "M1070 440 C1064 520 1070 600 1062 690", "M1124 440 C1130 520 1126 600 1134 690", "M1098 450 L1098 900", "M812 520 C840 640 822 760 806 900", "M1384 520 C1360 640 1378 760 1396 900", "M900 420 C930 480 950 560 948 640", "M1290 416 C1264 480 1250 560 1252 640"]) ctx.stroke(new Path2D(fold));
  return canvas;
}

function drawFrame(ctx: CanvasRenderingContext2D, width: number, height: number, t: number, print: HTMLCanvasElement, backdrop: HTMLCanvasElement | null) {
  const wide = width >= 768;
  const drift = Math.sin(t * 0.22);
  const scale = Math.max(width / 1360, height / 820);
  ctx.clearRect(0, 0, width, height);
  if (backdrop) ctx.drawImage(backdrop, (width - 1500 * scale) * (wide ? 0.6 : 0.82) + drift * 14, (height - 900 * scale) / 2, 1500 * scale, 900 * scale);

  const size = wide ? Math.min(height * 0.52, width * 0.31) : Math.min(width * 0.72, height * 0.4);
  const x = (wide ? width * 0.45 : (width - size) / 2) - drift * 24;
  const y = wide ? (height - size) * 0.52 : height * 0.1;

  // Glass grid
  ctx.fillStyle = "rgba(170,215,255,0.35)";
  const gap = size / 7.5;
  for (let gx = x - gap * 0.8; gx < width; gx += gap) for (let gy = (y % gap) - gap; gy < height; gy += gap) ctx.fillRect(gx, gy, 2, 2);
  ctx.strokeStyle = "rgba(120,180,240,0.07)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = x - gap * 0.8; gx < width; gx += gap) {
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, height);
  }
  ctx.stroke();
  ctx.strokeStyle = "rgba(96,165,250,0.65)";
  ctx.lineWidth = 2;
  ctx.strokeRect(x - size * 0.2, y - size * 0.2, width * 1.3, height * 1.2);

  // Code panels
  const panel = (px: number, py: number, pw: number, ph: number, speed: number, offset: number) => {
    ctx.save();
    ctx.fillStyle = "rgba(2,8,16,0.6)";
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = "rgba(96,165,250,0.9)";
    ctx.strokeRect(px, py, pw, ph);
    ctx.beginPath();
    ctx.rect(px, py, pw, ph);
    ctx.clip();
    const row = Math.max(12, size / 28);
    ctx.font = `${row * 0.72}px ui-monospace, Menlo, monospace`;
    const shift = t * speed;
    for (let i = -1; i < ph / row + 1; i++) {
      const index = Math.floor(shift / row) + i + offset;
      ctx.fillStyle = noise(index * 3.1, offset) > 0.8 ? "rgba(77,255,235,0.95)" : "rgba(200,225,250,0.6)";
      ctx.fillText(CODE[((index % CODE.length) + CODE.length) % CODE.length], px + row * 0.8, py + (i + 1) * row - (shift % row));
    }
    ctx.restore();
  };
  if (wide) {
    panel(x + size * 1.12, y - size * 0.08, size * 0.56, size * 1.2, 20, 3);
    panel(x + size * 1.76, y - size * 0.13, size * 0.8, size * 1.36, 13, 11);
  }

  // Fingerprint and its frame
  const pw = size * 0.62, ph = pw * (580 / 440);
  const fx = x + (size - pw) / 2, fy = y + (size - ph) / 2;
  const sweep = (Math.sin(t * 0.9) + 1) / 2;
  const lineY = fy + ph * sweep;
  ctx.fillStyle = "rgba(2,8,18,0.5)";
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = "rgba(59,130,246,0.3)";
  ctx.fillRect(fx - size * 0.03, fy, pw + size * 0.06, ph * sweep);
  ctx.globalAlpha = 0.55;
  ctx.drawImage(print, fx, fy, pw, ph);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, fy, size, ph * sweep);
  ctx.clip();
  ctx.globalAlpha = 1;
  ctx.drawImage(print, fx, fy, pw, ph);
  ctx.restore();
  ctx.globalAlpha = 1;

  const glow = ctx.createLinearGradient(0, lineY - size * 0.08, 0, lineY + size * 0.03);
  glow.addColorStop(0, "rgba(77,255,235,0)");
  glow.addColorStop(0.72, "rgba(77,255,235,0.4)");
  glow.addColorStop(1, "rgba(77,255,235,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(x + size * 0.06, lineY - size * 0.08, size * 0.88, size * 0.11);
  ctx.fillStyle = "#c8fff8";
  ctx.fillRect(x + size * 0.06, lineY, size * 0.88, 1.5);

  ctx.save();
  ctx.translate(x + size / 2, y + size / 2);
  ctx.rotate(t * 0.12);
  ctx.setLineDash([2, 6]);
  ctx.strokeStyle = "rgba(210,232,255,0.75)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.465, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = "#4dffeb";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.465, 0, 0.5);
  ctx.stroke();
  ctx.restore();

  ctx.shadowColor = "rgba(150,210,255,0.8)";
  ctx.shadowBlur = 14;
  ctx.strokeStyle = "rgba(235,246,255,0.95)";
  ctx.lineWidth = Math.max(2.5, size / 100);
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, size * 0.05);
  ctx.stroke();
  ctx.shadowBlur = 0;
}

// Footage: Mixkit clip 31378, Mixkit Stock Video Free License (commercial use, no attribution required).
const VIDEO = process.env.NEXT_PUBLIC_HERO_VIDEO || "/videos/hero.mp4";
const POSTER = process.env.NEXT_PUBLIC_HERO_VIDEO ? undefined : "/videos/hero-poster.jpg";

/** Decorative hero background: footage under a drawn scanner overlay. A drawn backdrop replaces footage that fails to load. */
export function CyberScene() {
  const ref = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const print = drawFingerprint();
    const backdrop = videoFailed ? drawBackdrop() : null;
    let frame = 0;
    let visible = true;
    let last = 0;

    const paint = (ms: number) => {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      const { clientWidth: w, clientHeight: h } = canvas;
      if (!w || !h) return;
      if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
        canvas.width = Math.round(w * ratio);
        canvas.height = Math.round(h * ratio);
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      drawFrame(ctx, w, h, ms / 1000, print, backdrop);
    };
    const loop = (ms: number) => {
      // 30 frames a second is smooth enough for slow motion and halves the work.
      if (ms - last > 30) {
        last = ms;
        paint(ms);
      }
      frame = requestAnimationFrame(loop);
    };
    const restart = () => {
      cancelAnimationFrame(frame);
      const video = videoRef.current;
      if (still.matches || !visible) video?.pause();
      // Browsers in low-power mode refuse autoplay; the poster frame stays in that case.
      else video?.play().catch(() => {});
      if (still.matches) paint(1200);
      else if (visible) frame = requestAnimationFrame(loop);
    };
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      restart();
    });
    const resized = new ResizeObserver(restart);
    seen.observe(canvas);
    resized.observe(canvas);
    still.addEventListener("change", restart);
    return () => {
      cancelAnimationFrame(frame);
      seen.disconnect();
      resized.disconnect();
      still.removeEventListener("change", restart);
    };
  }, [videoFailed]);

  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden bg-[#020509]">
      {!videoFailed && (
        <video ref={videoRef} src={VIDEO} poster={POSTER} loop muted playsInline preload="auto" onError={() => setVideoFailed(true)} className="absolute inset-0 w-full h-full object-cover object-[72%_50%]" />
      )}
      <canvas ref={ref} className="absolute inset-0 w-full h-full" />
      <div className="absolute inset-0 bg-linear-to-b from-black/30 via-black/60 to-black/95 md:bg-linear-to-r md:from-black/85 md:via-black/30 md:to-transparent" />
    </div>
  );
}
