import { useEffect, useRef, useState } from "react";

// 31/12/2026 à 23h59 heure de Paris (CET = UTC+1 en hiver)
const TARGET_PARIS_MS = Date.parse("2026-12-31T23:59:00+01:00");

const PALETTE = [
  "#fbbf24", // Or
  "#ef4444", // Rouge FO COM
  "#38bdf8", // Cyan ILIAD
  "#ffffff", // Blanc étincelle
  "#f472b6", // Rose festif
  "#a78bfa", // Violet
];

function pad(n: number) {
  return String(Math.max(0, Math.floor(n))).padStart(2, "0");
}

export function NouvelAn2027Widget() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  const diff = TARGET_PARIS_MS - nowMs;
  const isFinale = diff <= 0;
  const totalSec = Math.max(0, Math.floor(diff / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  const parisTimeLabel = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    dateStyle: "short",
    timeStyle: "medium",
  }).format(new Date(nowMs));

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let cw = 0;
    let ch = 0;
    let rafId = 0;
    let lastLaunch = 0;

    interface Rocket {
      x: number;
      y: number;
      vx: number;
      vy: number;
      targetY: number;
      color: string;
    }

    interface Particle {
      x: number;
      y: number;
      vx: number;
      vy: number;
      alpha: number;
      decay: number;
      size: number;
      color: string;
    }

    const rockets: Rocket[] = [];
    const particles: Particle[] = [];

    const resizeCanvas = () => {
      const rect = stage.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cw = rect.width;
      ch = rect.height;
      canvas.width = cw * dpr;
      canvas.height = ch * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const launchRocket = (xRatio?: number) => {
      if (!cw || !ch) return;
      const startX = xRatio !== undefined ? cw * xRatio : cw * (0.12 + Math.random() * 0.76);
      const targetY = ch * (0.12 + Math.random() * 0.36);
      rockets.push({
        x: startX,
        y: ch,
        vx: (Math.random() - 0.5) * 1.8,
        vy: -(5.5 + Math.random() * 2.8),
        targetY,
        color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
      });
    };

    const explode = (x: number, y: number, baseColor: string) => {
      const count = isFinale ? 85 : 55;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
        const speed = 1.4 + Math.random() * 4.4;
        particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          alpha: 1,
          decay: 0.012 + Math.random() * 0.014,
          size: 1.5 + Math.random() * 2.2,
          color: Math.random() < 0.25 ? "#ffffff" : baseColor,
        });
      }
    };

    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);

    // Salve d'ouverture
    const salvoTimers = [0.18, 0.35, 0.5, 0.65, 0.82].map((r, idx) =>
      window.setTimeout(() => launchRocket(r), 250 + idx * 140),
    );

    const loop = (ts: number) => {
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
      ctx.fillRect(0, 0, cw, ch);
      ctx.globalCompositeOperation = "lighter";

      const interval = isFinale ? 380 : 950;
      if (ts - lastLaunch > interval) {
        launchRocket();
        if (isFinale && Math.random() < 0.5) launchRocket();
        lastLaunch = ts;
      }

      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.x += r.vx;
        r.y += r.vy;
        r.vy += 0.04;

        ctx.beginPath();
        ctx.arc(r.x, r.y, 2.2, 0, Math.PI * 2);
        ctx.fillStyle = r.color;
        ctx.fill();

        if (r.y <= r.targetY || r.vy >= 0) {
          explode(r.x, r.y, r.color);
          rockets.splice(i, 1);
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.055;
        p.vx *= 0.985;
        p.alpha -= p.decay;

        if (p.alpha <= 0) {
          particles.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = p.alpha;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
      }

      ctx.globalAlpha = 1;
      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.removeEventListener("resize", resizeCanvas);
      window.cancelAnimationFrame(rafId);
      salvoTimers.forEach((t) => window.clearTimeout(t));
    };
  }, [isFinale]);

  return (
    <div
      ref={stageRef}
      className="not-prose relative my-6 w-full overflow-hidden rounded-2xl bg-gradient-to-b from-[#060D1A] via-[#0D1B30] to-[#13233A] px-4 py-8 text-white shadow-xl sm:px-8 sm:py-12"
    >
      <style>{`
        @keyframes focomFloatLogo {
          0%, 100% { transform: translateY(0px) scale(1); }
          50% { transform: translateY(-8px) scale(1.03); }
        }
        @keyframes focomSpinAura {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        @keyframes focomShimmer2027 {
          0% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
          100% { background-position: 0% 50%; }
        }
        @keyframes focomPulseGlow {
          0%, 100% { filter: drop-shadow(0 0 18px rgba(251, 191, 36, 0.45)) drop-shadow(0 0 36px rgba(220, 38, 38, 0.35)); }
          50% { filter: drop-shadow(0 0 28px rgba(251, 191, 36, 0.8)) drop-shadow(0 0 54px rgba(56, 189, 248, 0.5)); }
        }
        .focom-logo-float { animation: focomFloatLogo 3.6s ease-in-out infinite; }
        .focom-aura-spin { animation: focomSpinAura 12s linear infinite; }
        .focom-text-2027 {
          background: linear-gradient(120deg, #fde68a 0%, #f59e0b 25%, #ffffff 50%, #ef4444 75%, #fde68a 100%);
          background-size: 250% 250%;
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
          animation: focomShimmer2027 5s ease-in-out infinite, focomPulseGlow 3s ease-in-out infinite;
        }
      `}</style>

      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" />

      <div className="relative z-10 mx-auto flex max-w-2xl flex-col items-center space-y-6 text-center">
        {/* Logo FO COM UES ILIAD animé (fond blanc uniquement dans le cercle du logo) */}
        <div className="relative flex items-center justify-center">
          <div
            className="focom-aura-spin absolute -inset-3 rounded-full opacity-55 blur-xl"
            style={{ background: "conic-gradient(from 0deg, #dc2626, #f59e0b, #38bdf8, #dc2626)" }}
          />
          <div className="focom-logo-float relative h-24 w-24 sm:h-28 sm:w-28">
            <svg
              viewBox="0 0 100 100"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full"
            >
              <circle cx="50" cy="50" r="40.5" fill="#ffffff" />
              <path d="M 22.08 11.57 A 47.5 47.5 0 0 1 77.92 11.57 L 72.34 19.26 A 38 38 0 0 0 27.66 19.26 Z" fill="#ffffff" />
              <path d="M 89.40 72.75 A 45.5 45.5 0 0 1 10.60 72.75 L 17.09 69.00 A 38 38 0 0 0 82.91 69.00 Z" fill="#ffffff" />
            </svg>
            <img
              src="/logo-focom.png"
              alt="Logo FO COM UES ILIAD"
              className="relative z-10 h-full w-full object-contain"
            />
          </div>
        </div>

        {/* Année 2027 animée */}
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-[0.28em] text-amber-300/90 sm:text-sm">
            Cap sur la nouvelle année
          </p>
          <div className="focom-text-2027 select-none text-6xl font-black leading-none tracking-tight sm:text-8xl">
            2027
          </div>
        </div>

        {/* Compte à rebours jusqu'au 31/12/2026 à 23h59 heure de Paris */}
        <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-white/10 p-4 shadow-xl backdrop-blur-md sm:p-5">
          {!isFinale ? (
            <>
              <p className="mb-3 text-xs font-medium text-sky-200 sm:text-sm">
                Compte à rebours jusqu’au 31/12/2026 à 23h59 (heure de Paris)
              </p>
              <div className="grid grid-cols-4 gap-2 sm:gap-3">
                <div className="rounded-xl border border-white/10 bg-[#091324]/80 px-1 py-3">
                  <div className="text-2xl font-extrabold tabular-nums text-white sm:text-4xl">{pad(days)}</div>
                  <div className="mt-1 text-[11px] uppercase tracking-wider text-white/60 sm:text-xs">Jours</div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#091324]/80 px-1 py-3">
                  <div className="text-2xl font-extrabold tabular-nums text-amber-300 sm:text-4xl">{pad(hours)}</div>
                  <div className="mt-1 text-[11px] uppercase tracking-wider text-white/60 sm:text-xs">Heures</div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#091324]/80 px-1 py-3">
                  <div className="text-2xl font-extrabold tabular-nums text-sky-300 sm:text-4xl">{pad(minutes)}</div>
                  <div className="mt-1 text-[11px] uppercase tracking-wider text-white/60 sm:text-xs">Minutes</div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#091324]/80 px-1 py-3">
                  <div className="text-2xl font-extrabold tabular-nums text-red-400 sm:text-4xl">{pad(seconds)}</div>
                  <div className="mt-1 text-[11px] uppercase tracking-wider text-white/60 sm:text-xs">Secondes</div>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-2 py-2">
              <div className="text-xl font-black tracking-wide text-amber-300 sm:text-3xl">
                🎆 BONNE ANNÉE 2027 ! 🎆
              </div>
              <p className="text-xs text-white/90 sm:text-sm">
                Meilleurs vœux à toutes les équipes de l’UES ILIAD !
              </p>
            </div>
          )}

          <p className="mt-3 font-mono text-xs tabular-nums text-white/65">
            Heure actuelle à Paris : {parisTimeLabel}
          </p>
        </div>
      </div>
    </div>
  );
}
