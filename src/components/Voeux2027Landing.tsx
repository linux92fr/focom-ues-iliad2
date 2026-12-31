import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";

// 01/01/2027 à 00h00 heure de Paris (CET = UTC+1)
const MIDNIGHT_PARIS_MS = Date.parse("2027-01-01T00:00:00+01:00");

const COLORS = ["#fbbf24", "#ef4444", "#38bdf8", "#ffffff", "#a78bfa", "#34d399"];

const WISHES = [
  "« Que 2027 soit une année de paix durable, de respect mutuel et de concorde dans le monde entier. »",
  "« Aux salariées et salariés d’ILIAD, à leurs familles et à tous les peuples : solidarité, santé et espérance pour 2027. »",
  "« Quand une bougie transmet sa flamme à une autre, la lumière grandit sans jamais s’affaiblir. »",
  "« 2027 nous appartient : faisons entendre la voix du travail, de la justice sociale et de la paix. »",
];

function pad(n: number) {
  return String(Math.max(0, Math.floor(n))).padStart(2, "0");
}

interface Voeux2027LandingProps {
  onEnterSite: () => void;
}

export default function Voeux2027Landing({ onEnterSite }: Voeux2027LandingProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [wishIdx, setWishIdx] = useState(0);
  const [relayAnimating, setRelayAnimating] = useState(false);
  const [lit2027, setLit2027] = useState(() => Date.now() >= MIDNIGHT_PARIS_MS);
  const salvoRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    const w = window.setInterval(() => {
      setWishIdx((i) => (i + 1) % WISHES.length);
    }, 5000);
    return () => window.clearInterval(w);
  }, []);

  const diff = MIDNIGHT_PARIS_MS - nowMs;
  const isMidnight = diff <= 0;
  const totalSec = Math.max(0, Math.floor(diff / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  const parisNowLabel = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    dateStyle: "short",
    timeStyle: "medium",
  }).format(new Date(nowMs));

  // Déclenche le passage de flambeau animé lorsque minuit heure de Paris arrive
  useEffect(() => {
    if (isMidnight && !lit2027 && !relayAnimating) {
      setRelayAnimating(true);
      const timer = window.setTimeout(() => {
        setLit2027(true);
        setRelayAnimating(false);
        salvoRef.current?.();
      }, 1250);
      return () => window.clearTimeout(timer);
    }
  }, [isMidnight, lit2027, relayAnimating]);

  // Feux d'artifice plein écran
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let cw = 0;
    let ch = 0;
    let rafId = 0;
    let last = 0;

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

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cw = window.innerWidth;
      ch = window.innerHeight;
      canvas.width = cw * dpr;
      canvas.height = ch * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const launchRocket = (xRatio?: number) => {
      if (!cw || !ch) return;
      rockets.push({
        x: xRatio !== undefined ? cw * xRatio : cw * (0.1 + Math.random() * 0.8),
        y: ch,
        vx: (Math.random() - 0.5) * 1.6,
        vy: -(6 + Math.random() * 3.2),
        targetY: ch * (0.12 + Math.random() * 0.35),
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
      });
    };

    const explode = (x: number, y: number, color: string) => {
      const n = isMidnight ? 80 : 45;
      for (let i = 0; i < n; i++) {
        const a = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.2;
        const sp = 1.4 + Math.random() * 4.5;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          alpha: 1,
          decay: 0.012 + Math.random() * 0.014,
          size: 1.4 + Math.random() * 2,
          color: Math.random() < 0.25 ? "#ffffff" : color,
        });
      }
    };

    const launchSalvo = () => {
      [0.15, 0.32, 0.5, 0.68, 0.85].forEach((r, i) => {
        window.setTimeout(() => launchRocket(r), i * 150);
      });
    };

    salvoRef.current = launchSalvo;
    resize();
    window.addEventListener("resize", resize);

    const loop = (ts: number) => {
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      ctx.fillRect(0, 0, cw, ch);
      ctx.globalCompositeOperation = "lighter";

      const gap = isMidnight ? 420 : 1400;
      if (ts - last > gap) {
        launchRocket();
        last = ts;
      }

      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.x += r.vx;
        r.y += r.vy;
        r.vy += 0.04;

        ctx.beginPath();
        ctx.arc(r.x, r.y, 2, 0, Math.PI * 2);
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
        p.vy += 0.05;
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
      window.removeEventListener("resize", resize);
      window.cancelAnimationFrame(rafId);
      salvoRef.current = null;
    };
  }, [isMidnight]);

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#050A14] text-white antialiased">
      <style>{`
        @keyframes focomFlickerLow {
          0%, 100% { transform: scale(1) rotate(-2deg); opacity: 0.85; }
          25% { transform: scale(0.92, 1.06) rotate(3deg); opacity: 0.72; }
          50% { transform: scale(0.86, 0.95) rotate(-4deg); opacity: 0.9; }
          75% { transform: scale(0.95, 1.02) rotate(2deg); opacity: 0.68; }
        }
        @keyframes focomFlickerBright {
          0%, 100% { transform: scale(1) rotate(-1deg); filter: drop-shadow(0 0 18px rgba(251, 191, 36, 0.95)); }
          33% { transform: scale(1.06, 1.1) rotate(2deg); filter: drop-shadow(0 0 26px rgba(245, 158, 11, 1)); }
          66% { transform: scale(0.97, 1.04) rotate(-2deg); filter: drop-shadow(0 0 20px rgba(253, 224, 71, 0.9)); }
        }
        @keyframes focomRelaySpark {
          0% { transform: translate(0px, 0px) scale(0.6); opacity: 0; }
          15% { opacity: 1; transform: translate(18px, -22px) scale(1.1); }
          50% { transform: translate(78px, -58px) scale(1.3); opacity: 1; }
          85% { transform: translate(136px, -38px) scale(1.05); opacity: 1; }
          100% { transform: translate(152px, -26px) scale(0.4); opacity: 0; }
        }
        @keyframes focomSmokeRise {
          0% { transform: translateY(0) scaleX(1); opacity: 0.65; }
          50% { transform: translateY(-22px) translateX(6px) scaleX(1.3); opacity: 0.35; }
          100% { transform: translateY(-48px) translateX(-4px) scaleX(1.7); opacity: 0; }
        }
        @keyframes focomShimmerGold {
          0% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
          100% { background-position: 0% 50%; }
        }
        .focom-flame-2026 { transform-origin: 50% 90%; animation: focomFlickerLow 1.3s ease-in-out infinite; }
        .focom-flame-2027 { transform-origin: 50% 90%; animation: focomFlickerBright 1.6s ease-in-out infinite; }
        .focom-relay-spark { animation: focomRelaySpark 1.4s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
        .focom-smoke-wisp { animation: focomSmokeRise 2.4s ease-out infinite; }
        .focom-text-shimmer-2027 {
          background: linear-gradient(120deg, #fde68a 0%, #f59e0b 25%, #ffffff 50%, #38bdf8 75%, #fde68a 100%);
          background-size: 240% 240%;
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
          animation: focomShimmerGold 5s ease-in-out infinite;
        }
      `}</style>

      {/* Canvas feux d'artifice */}
      <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-0 h-full w-full" />

      {/* Bouton discret d'accès rapide en haut à droite */}
      <div className="relative z-20 mx-auto flex max-w-5xl items-center justify-end px-4 pt-4">
        <button
          type="button"
          onClick={onEnterSite}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/20"
        >
          <span>Accéder au site</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Contenu principal */}
      <main className="relative z-10 mx-auto flex max-w-4xl flex-col items-center space-y-8 px-4 py-6 text-center sm:py-10">
        {/* Logo officiel FO COM UES ILIAD (fond blanc uniquement dans le cercle du logo) */}
        <div className="flex flex-col items-center space-y-3">
          <div className="relative flex h-24 w-24 items-center justify-center sm:h-28 sm:w-28">
            <div
              className="pointer-events-none absolute -inset-2 rounded-full blur-xl"
              style={{
                background:
                  "radial-gradient(circle, rgba(255,255,255,0.28) 0%, rgba(56,189,248,0.14) 55%, transparent 78%)",
              }}
            />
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
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-1 text-xs text-sky-200">
            <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
            <span>Transition vers la nouvelle année · Heure de Paris</span>
          </div>
        </div>

        {/* Titre principal */}
        <div className="max-w-2xl space-y-2">
          <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
            2026 passe le flambeau à <span className="focom-text-shimmer-2027">2027</span>
          </h1>
          <p className="text-sm text-white/75 sm:text-base">
            Dans quelques instants, une flamme s’éteint pour laisser place à une nouvelle lumière d’espoir et de paix.
          </p>
        </div>

        {/* Scène des deux bougies + compte à rebours */}
        <div className="relative w-full max-w-xl overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.02] p-6 shadow-2xl backdrop-blur-md sm:p-8">
          <div
            className="pointer-events-none absolute inset-0 opacity-60"
            style={{
              background:
                "radial-gradient(circle at 35% 45%, rgba(245,158,11,0.18), transparent 45%), radial-gradient(circle at 68% 35%, rgba(56,189,248,0.12), transparent 45%)",
            }}
          />

          <div className="relative z-10 flex flex-col items-center">
            <svg
              viewBox="0 0 360 210"
              className="h-auto w-full max-w-[360px] overflow-visible"
              aria-label="Bougie 2026 passant la flamme à la bougie 2027"
            >
              <defs>
                <linearGradient id="focomWax2026" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#d6cfc2" />
                  <stop offset="50%" stopColor="#f3eee5" />
                  <stop offset="100%" stopColor="#b8afa0" />
                </linearGradient>
                <linearGradient id="focomWax2027" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#e2e8f0" />
                  <stop offset="45%" stopColor="#ffffff" />
                  <stop offset="100%" stopColor="#cbd5e1" />
                </linearGradient>
                <radialGradient id="focomFlameGrad" cx="50%" cy="60%" r="55%">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="45%" stopColor="#fde047" />
                  <stop offset="85%" stopColor="#f97316" />
                  <stop offset="100%" stopColor="#dc2626" stopOpacity="0" />
                </radialGradient>
              </defs>

              <ellipse cx="180" cy="186" rx="145" ry="12" fill="rgba(255,255,255,0.06)" />

              {/* Bougie 2026 en fin de vie */}
              <g>
                <ellipse cx="95" cy="182" rx="34" ry="7" fill="#d6cfc2" opacity="0.85" />
                <path d="M72 142 Q95 148 118 142 L118 180 Q95 186 72 180 Z" fill="url(#focomWax2026)" />
                <path d="M77 143 Q77 160 81 163 Q84 160 84 144 Z" fill="#f3eee5" opacity="0.9" />
                <path d="M106 144 Q106 166 110 169 Q113 166 113 143 Z" fill="#e5dfd3" opacity="0.85" />
                <line x1="95" y1="143" x2="95" y2="132" stroke="#292524" strokeWidth="2.5" strokeLinecap="round" />

                {!lit2027 ? (
                  <g className="focom-flame-2026">
                    <ellipse cx="95" cy="122" rx="13" ry="16" fill="rgba(251,146,60,0.28)" />
                    <path d="M95 108 C102 117 103 128 95 133 C87 128 88 117 95 108 Z" fill="url(#focomFlameGrad)" />
                    <path d="M95 117 C98 122 98 128 95 131 C92 128 92 122 95 117 Z" fill="#fffbeb" />
                  </g>
                ) : (
                  <g>
                    <path
                      d="M95 130 Q90 116 97 104 Q103 92 94 78"
                      fill="none"
                      stroke="rgba(226,232,240,0.45)"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      className="focom-smoke-wisp"
                    />
                    <path
                      d="M97 128 Q103 114 96 100"
                      fill="none"
                      stroke="rgba(226,232,240,0.3)"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      className="focom-smoke-wisp"
                      style={{ animationDelay: "0.6s" }}
                    />
                  </g>
                )}

                <text x="95" y="168" textAnchor="middle" fill="#475569" fontSize="13" fontWeight="800">
                  2026
                </text>
              </g>

              {/* Arc de passage de flambeau */}
              <path
                d="M 98 116 Q 180 35 262 66"
                fill="none"
                stroke="rgba(251,191,36,0.25)"
                strokeWidth="1.5"
                strokeDasharray="4 5"
              />
              {relayAnimating && (
                <circle
                  cx="95"
                  cy="118"
                  r="6"
                  fill="#fde047"
                  className="focom-relay-spark"
                  style={{ filter: "drop-shadow(0 0 12px #f59e0b)" }}
                />
              )}

              {/* Bougie neuve 2027 */}
              <g>
                <ellipse cx="265" cy="182" rx="30" ry="6" fill="rgba(251,191,36,0.25)" />
                <rect x="240" y="76" width="50" height="106" rx="6" fill="url(#focomWax2027)" />
                <ellipse cx="265" cy="76" rx="25" ry="5" fill="#f8fafc" />
                <rect x="240" y="148" width="50" height="12" fill="#dc2626" opacity="0.9" />
                <rect x="240" y="147" width="50" height="2" fill="#fbbf24" />
                <rect x="240" y="159" width="50" height="2" fill="#fbbf24" />
                <line x1="265" y1="76" x2="265" y2="62" stroke="#334155" strokeWidth="2.5" strokeLinecap="round" />

                {!lit2027 ? (
                  <circle cx="265" cy="62" r="4" fill="#38bdf8" opacity="0.55" />
                ) : (
                  <g className="focom-flame-2027">
                    <ellipse cx="265" cy="44" rx="24" ry="28" fill="rgba(251,191,36,0.35)" />
                    <path d="M265 18 C277 35 278 55 265 63 C252 55 253 35 265 18 Z" fill="url(#focomFlameGrad)" />
                    <path d="M265 34 C270 43 270 55 265 60 C260 55 260 43 265 34 Z" fill="#ffffff" />
                  </g>
                )}

                <text x="265" y="122" textAnchor="middle" fill="#0f172a" fontSize="16" fontWeight="900">
                  2027
                </text>
              </g>
            </svg>

            {/* Compte à rebours jusqu'à 00h00 heure de Paris */}
            <div className="mt-2 w-full max-w-md space-y-3">
              {!isMidnight ? (
                <div>
                  <p className="mb-2.5 text-xs font-semibold uppercase tracking-[0.2em] text-amber-300/90">
                    Passage de flambeau à 00h00 (heure de Paris)
                  </p>
                  <div className="grid grid-cols-4 gap-2 sm:gap-3">
                    <div className="rounded-xl border border-white/10 bg-[#070E1C]/90 py-2.5">
                      <div className="text-2xl font-black tabular-nums text-white sm:text-3xl">{pad(days)}</div>
                      <div className="text-[11px] uppercase text-white/55">Jours</div>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-[#070E1C]/90 py-2.5">
                      <div className="text-2xl font-black tabular-nums text-amber-300 sm:text-3xl">{pad(hours)}</div>
                      <div className="text-[11px] uppercase text-white/55">Heures</div>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-[#070E1C]/90 py-2.5">
                      <div className="text-2xl font-black tabular-nums text-sky-300 sm:text-3xl">{pad(minutes)}</div>
                      <div className="text-[11px] uppercase text-white/55">Minutes</div>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-[#070E1C]/90 py-2.5">
                      <div className="text-2xl font-black tabular-nums text-red-400 sm:text-3xl">{pad(seconds)}</div>
                      <div className="text-[11px] uppercase text-white/55">Secondes</div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5 py-2">
                  <div className="text-2xl font-black text-amber-300 sm:text-3xl">🕊️ BONNE ANNÉE 2027 ! 🎆</div>
                  <p className="text-xs text-white/90 sm:text-sm">
                    La bougie 2027 brille désormais pour la paix, la solidarité et l’avenir de toutes les générations.
                  </p>
                </div>
              )}

              <p className="font-mono text-xs tabular-nums text-white/60">Heure de Paris : {parisNowLabel}</p>
            </div>
          </div>
        </div>

        {/* Vœux pour la paix dans le monde */}
        <section className="w-full max-w-3xl space-y-4">
          <div className="flex items-center justify-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-sky-300">
            <span>🕊️</span>
            <span>Vœux pour la paix dans le monde</span>
            <span>🕊️</span>
          </div>

          <div className="grid grid-cols-1 gap-3 text-left sm:grid-cols-3">
            <div className="space-y-1.5 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <div className="text-lg">🌍</div>
              <h3 className="text-sm font-bold text-amber-200">Paix &amp; Fraternité</h3>
              <p className="text-xs leading-relaxed text-white/75">
                Que 2027 éteigne les fractures et rallume partout le dialogue, la justice et la paix entre les peuples.
              </p>
            </div>
            <div className="space-y-1.5 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <div className="text-lg">🤝</div>
              <h3 className="text-sm font-bold text-sky-200">Solidarité &amp; Dignité</h3>
              <p className="text-xs leading-relaxed text-white/75">
                Pensées fraternelles pour toutes les travailleuses, tous les travailleurs et leurs familles, ici et ailleurs.
              </p>
            </div>
            <div className="space-y-1.5 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <div className="text-lg">✨</div>
              <h3 className="text-sm font-bold text-rose-200">Espoir &amp; Humanité</h3>
              <p className="text-xs leading-relaxed text-white/75">
                Que cette nouvelle flamme porte la santé, la sérénité et la lumière dans chaque foyer à travers le monde.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-amber-400/20 bg-amber-500/10 px-4 py-3 text-xs italic text-amber-100 sm:text-sm">
            {WISHES[wishIdx]}
          </div>
        </section>

        {/* Message historique sur l'importance de 2027 */}
        <section className="w-full max-w-3xl space-y-3 rounded-3xl border border-red-500/30 bg-gradient-to-br from-red-950/40 via-[#0E192E]/80 to-[#091224] p-6 text-left shadow-xl sm:p-8">
          <div className="inline-flex items-center gap-2 rounded-full border border-red-500/40 bg-red-600/20 px-3 py-1 text-xs font-semibold text-red-300">
            <span>🔥</span>
            <span>2027 : une année historique pour toutes les générations</span>
          </div>
          <h2 className="text-lg font-extrabold text-white sm:text-xl">
            L’année la plus importante de toutes générations confondues
          </h2>
          <p className="text-xs leading-relaxed text-white/85 sm:text-sm">
            Au-delà des vœux, <strong>2027</strong> ouvre un chapitre décisif pour notre pays. Avec les{" "}
            <strong>grandes échéances nationales</strong> qui approchent en France, c’est l’avenir de notre modèle social,
            de nos libertés, de notre pouvoir d’achat et de la place de chaque génération — des plus jeunes aux aînés —
            qui va se dessiner.
          </p>
          <p className="text-xs leading-relaxed text-white/75 sm:text-sm">
            Jamais notre vigilance, notre esprit collectif et notre engagement citoyen n’auront autant compté. Ensemble,
            faisons de 2027 l’année du sursaut, de la justice sociale et de la paix.
          </p>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
            <span className="text-xs text-white/60">
              — <strong className="text-white/90">FO COM UES ILIAD</strong> · La force du syndicalisme
            </span>
            <button
              type="button"
              onClick={onEnterSite}
              className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg transition-colors hover:bg-red-700"
            >
              <span>Entrer sur le site</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
