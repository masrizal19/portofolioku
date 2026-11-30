import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BgConfig, SiteData, WorkItem } from '../types';
import { isSafeHref, resolveMediaUrl } from '../services/api';

interface PublicPortfolioProps {
  data: SiteData;
  onEnterAdmin?: () => void;
}

const ARROW_SVG = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M7 17 17 7M8 7h9v9" />
  </svg>
);

/**
 * Safely parses *text* tokens into <b> or <em> segments without raw HTML injection.
 */
function parseFormattedSegments(text: string): Array<{ text: string; highlighted: boolean }> {
  const parts: Array<{ text: string; highlighted: boolean }> = [];
  const regex = /\*(.+?)\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ text: text.slice(lastIndex, match.index), highlighted: false });
    }
    parts.push({ text: match[1], highlighted: true });
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) {
    parts.push({ text: text.slice(lastIndex), highlighted: false });
  }
  return parts;
}

function renderBoldText(text: string) {
  return parseFormattedSegments(text || '').map((seg, idx) =>
    seg.highlighted ? <b key={idx}>{seg.text}</b> : <React.Fragment key={idx}>{seg.text}</React.Fragment>
  );
}

function renderScrubWords(text: string) {
  const segments = parseFormattedSegments(text || '');
  const nodes: React.ReactNode[] = [];
  let keyCounter = 0;

  segments.forEach((seg) => {
    const tokens = seg.text.split(/(\s+)/);
    tokens.forEach((token) => {
      if (!token) return;
      if (/^\s+$/.test(token)) {
        nodes.push(<React.Fragment key={`sp-${keyCounter++}`}>{token}</React.Fragment>);
      } else if (seg.highlighted) {
        nodes.push(
          <em key={`em-${keyCounter++}`}>
            <span className="w">{token}</span>
          </em>
        );
      } else {
        nodes.push(
          <span key={`w-${keyCounter++}`} className="w">
            {token}
          </span>
        );
      }
    });
  });

  return nodes;
}

function BgLayer({ bg, fixed = false }: { bg?: BgConfig; fixed?: boolean }) {
  if (!bg || bg.type === 'none') return null;

  const mediaUrl = resolveMediaUrl(bg.url || bg.file);
  const blurVal = bg.blur ? Math.min(30, Number(bg.blur)) : 0;
  const mediaStyle: React.CSSProperties | undefined = blurVal
    ? { filter: `blur(${blurVal}px)`, transform: 'scale(1.1)' }
    : undefined;

  let containerStyle: React.CSSProperties | undefined;
  if (bg.type === 'color') {
    containerStyle = { background: bg.c1 };
  } else if (bg.type === 'gradient') {
    containerStyle = { background: `linear-gradient(${bg.angle || 0}deg, ${bg.c1}, ${bg.c2})` };
  } else if (!mediaUrl) {
    return null;
  }

  return (
    <div className={`bgl${fixed ? ' fix' : ''}`} style={containerStyle} aria-hidden="true">
      {bg.type === 'video' && mediaUrl && (
        <video src={mediaUrl} muted loop autoPlay playsInline style={mediaStyle} />
      )}
      {bg.type === 'image' && mediaUrl && (
        <img src={mediaUrl} alt="" style={mediaStyle} />
      )}
      {Number(bg.dim) > 0 && (
        <i className="dim" style={{ opacity: Math.min(90, Number(bg.dim)) / 100 }} />
      )}
    </div>
  );
}

function renderDefaultWorkSvg(title: string) {
  const norm = title.toLowerCase();
  if (norm.includes('kopi senja')) {
    return (
      <svg viewBox="0 0 400 500" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <rect width="400" height="500" fill="#5ed81a" />
        <g transform="rotate(-10 200 260)">
          <rect x="95" y="60" width="210" height="440" rx="34" fill="#15161b" />
          <rect x="103" y="68" width="194" height="424" rx="28" fill="#f5f5f2" />
          <rect x="165" y="76" width="70" height="18" rx="9" fill="#15161b" />
          <rect x="120" y="120" width="120" height="10" rx="5" fill="#15161b" opacity=".85" />
          <rect x="120" y="140" width="80" height="8" rx="4" fill="#15161b" opacity=".35" />
          <rect x="120" y="170" width="160" height="34" rx="17" fill="#5ed81a" />
          <rect x="120" y="222" width="76" height="98" rx="14" fill="#dcd6ff" />
          <rect x="204" y="222" width="76" height="98" rx="14" fill="#ffd9d2" />
          <rect x="120" y="334" width="160" height="54" rx="14" fill="#e9e9e4" />
        </g>
      </svg>
    );
  }
  if (norm.includes('rumah denim')) {
    return (
      <svg viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <rect width="400" height="400" fill="#a9d6ec" />
        <rect x="60" y="300" width="280" height="40" rx="6" fill="#1f3a6b" />
        <rect x="66" y="266" width="268" height="36" rx="6" fill="#4d78bd" />
        <rect x="58" y="232" width="284" height="36" rx="6" fill="#86a9d9" />
        <rect x="64" y="198" width="272" height="36" rx="6" fill="#2c4f8c" />
        <rect x="64" y="212" width="272" height="8" fill="#f3e9c6" />
        <rect x="60" y="164" width="280" height="36" rx="6" fill="#6f95cf" />
        <rect x="68" y="130" width="264" height="36" rx="6" fill="#9dbbe2" />
        <rect x="62" y="96" width="276" height="36" rx="6" fill="#3f68ad" />
        <rect x="330" y="0" width="70" height="400" fill="#fff" opacity=".06" />
      </svg>
    );
  }
  if (norm.includes('portal iklim')) {
    return (
      <svg viewBox="0 0 400 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="g2" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#8a781f" />
            <stop offset="1" stopColor="#26240f" />
          </linearGradient>
        </defs>
        <rect width="400" height="420" fill="url(#g2)" />
        <g fill="#f4ecd0" opacity=".16">
          <rect x="30" y="300" width="60" height="70" />
          <rect x="100" y="280" width="50" height="90" />
          <rect x="160" y="310" width="70" height="60" />
          <rect x="240" y="270" width="54" height="100" />
          <rect x="304" y="300" width="66" height="70" />
        </g>
        <circle cx="88" cy="196" r="20" fill="none" stroke="#f4ecd0" strokeWidth="3" />
        <circle cx="88" cy="196" r="7" fill="#f4ecd0" />
        <text x="126" y="190" fontSize="20" fontWeight="300" fill="#f4ecd0" fontFamily="Anybody,sans-serif">
          Sistem Informasi
        </text>
        <text x="126" y="216" fontSize="20" fontWeight="800" fill="#f4ecd0" fontFamily="Anybody,sans-serif">
          Pemantauan Iklim
        </text>
      </svg>
    );
  }
  if (norm.includes('kelas pintar')) {
    return (
      <svg viewBox="0 0 400 500" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="g3" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#a9c6e0" />
            <stop offset="1" stopColor="#6f95b8" />
          </linearGradient>
        </defs>
        <rect width="400" height="500" fill="url(#g3)" />
        <rect x="60" y="120" width="280" height="180" rx="12" fill="#1b1c23" />
        <rect x="68" y="128" width="264" height="164" rx="6" fill="#f4f7fb" />
        <rect x="82" y="144" width="120" height="10" rx="5" fill="#1b1c23" />
        <rect x="82" y="162" width="84" height="7" rx="3.5" fill="#1b1c23" opacity=".4" />
        <rect x="82" y="188" width="72" height="88" rx="8" fill="#ffd0c8" />
        <rect x="162" y="188" width="72" height="88" rx="8" fill="#cbd5ff" />
        <rect x="242" y="188" width="76" height="88" rx="8" fill="#bff0e1" />
        <path d="M30 300H370L392 326H8Z" fill="#2a2b33" />
      </svg>
    );
  }
  return null;
}

function renderSocialIcon(name: string) {
  const norm = (name || '').toLowerCase();
  if (norm.includes('instagram')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <rect x="4" y="4" width="16" height="16" rx="5" />
        <circle cx="12" cy="12" r="3.5" />
        <circle cx="17" cy="7" r=".7" fill="currentColor" />
      </svg>
    );
  }
  if (norm.includes('linkedin')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d="M6 10v8M6 6.5v.01M10 18v-8m0 3c0-2 1.5-3 3-3s3 1 3 3v5" />
      </svg>
    );
  }
  if (norm.includes('behance')) {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <text x="12" y="16" textAnchor="middle" fontSize="11" fontWeight="800" fill="currentColor" fontFamily="Anybody,sans-serif">
          Bē
        </text>
      </svg>
    );
  }
  if (norm.includes('dribbble')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="8" />
        <path d="M5 9c5 1 9 0 12-3M9 4.5c3 3 5 7 5.5 15M4.5 13c4-1 9-.5 15 3" />
      </svg>
    );
  }
  return ARROW_SVG;
}

export default function PublicPortfolio({ data, onEnterAdmin }: PublicPortfolioProps) {
  const [selectedWork, setSelectedWork] = useState<WorkItem | null>(null);

  const navRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const portraitWrapRef = useRef<HTMLDivElement>(null);
  const statsRef = useRef<HTMLDivElement>(null);
  const fanRef = useRef<HTMLDivElement>(null);
  const workSectionRef = useRef<HTMLElement>(null);
  const colBRef = useRef<HTMLDivElement>(null);
  const rowsElRef = useRef<HTMLOListElement>(null);
  const closeModalBtnRef = useRef<HTMLButtonElement>(null);

  const publishedWorks = useMemo(
    () => (data.works || []).filter((w) => w.is_published !== false),
    [data.works]
  );
  const colAWorks = useMemo(() => publishedWorks.filter((_, i) => i % 2 === 0), [publishedWorks]);
  const colBWorks = useMemo(() => publishedWorks.filter((_, i) => i % 2 !== 0), [publishedWorks]);

  // Apply dynamic CSS variables and document title / theme-color
  useEffect(() => {
    const root = document.documentElement;
    const c = data.colors;
    const map: Record<keyof SiteData['colors'], string[]> = {
      bg: ['--bg'],
      bg2: ['--bg-2'],
      ink: ['--ink'],
      coral: ['--coral', '--coral-text'],
      mint: ['--mint'],
      violet: ['--violet', '--violet-pill', '--violet-l'],
    };

    (Object.keys(map) as Array<keyof SiteData['colors']>).forEach((k) => {
      const val = c[k];
      if (val) {
        map[k].forEach((cssVar) => root.style.setProperty(cssVar, val));
      }
    });

    if (c.bg) {
      const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (themeMeta) themeMeta.content = c.bg;
    }

    const titleParts = [data.name, '—', data.hero.role1, data.hero.cond, data.hero.role2].filter(Boolean);
    if (titleParts.length > 0) {
      document.title = titleParts.join(' ');
    }

    const prevBodyBg = document.body.style.background;
    if (data.bg && data.bg.type !== 'none') {
      document.body.style.background = 'transparent';
    } else {
      document.body.style.background = '';
    }

    return () => {
      document.body.style.background = prevBodyBg;
      Object.values(map).flat().forEach((cssVar) => root.style.removeProperty(cssVar));
    };
  }, [data]);

  // Exact scroll, parallax, scrub, fan, active-process, and count-up engine from portfolio_2.html
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const finePointer = window.matchMedia('(hover:hover) and (pointer:fine)').matches;

    let vh = window.innerHeight;
    let vw = window.innerWidth;
    let target = window.scrollY;
    let cur = window.scrollY;
    let vel = 0;
    let pmx = 0;
    let pmy = 0;
    let cmx = 0;
    let cmy = 0;
    let running = false;
    let rafId = 0;
    let hoverRow = -1;
    let activeRow = -1;

    const scrubs = Array.from(document.querySelectorAll<HTMLElement>('[data-scrub]')).map((el) => {
      const words = Array.from(el.querySelectorAll<HTMLElement>('.w'));
      if (!reduce) {
        words.forEach((w) => {
          w.style.opacity = '.16';
          w.style.filter = 'blur(5px)';
        });
      }
      return { el, words, last: [] as string[] };
    });

    const pills = Array.from(document.querySelectorAll<HTMLElement>('.pill')).map((el) => ({
      el,
      d: +(el.dataset.depth || 0),
    }));

    const fan = fanRef.current;
    const fcs = fan ? Array.from(fan.querySelectorAll<HTMLElement>('.fc')) : [];
    const rots = [-9, -1.5, 7.5];

    const wt = document.querySelector<HTMLElement>('.wt');
    const echoes = Array.from(document.querySelectorAll<HTMLElement>('.echo'));
    const cards = Array.from(document.querySelectorAll<HTMLElement>('.card')).map((card) => ({
      card,
      par: card.querySelector<HTMLElement>('.par'),
    }));
    const rows = Array.from(document.querySelectorAll<HTMLElement>('.row'));

    const clamp = (n: number, a = 0, b = 1) => Math.min(b, Math.max(a, n));
    const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

    function updateHero() {
      const p = clamp(cur / (vh * 0.85));
      const fxStage = stageRef.current;
      const fxPortrait = portraitWrapRef.current;
      const fxStats = statsRef.current;

      if (p <= 0.001) {
        if (fxStage) fxStage.style.cssText = '';
        if (fxPortrait) {
          fxPortrait.style.transform = '';
          fxPortrait.style.opacity = '';
          fxPortrait.style.filter = '';
        }
        if (fxStats) fxStats.style.cssText = '';
      } else {
        if (fxStage) {
          fxStage.style.transform = `translate3d(0,${(-p * vh * 0.16).toFixed(1)}px,0)`;
          fxStage.style.opacity = clamp(1 - p * 1.15).toFixed(3);
          fxStage.style.filter = `blur(${(p * 14).toFixed(2)}px)`;
        }
        if (fxPortrait) {
          fxPortrait.style.transform = `translate3d(0,${(-p * vh * 0.09).toFixed(1)}px,0) scale(${(1 + p * 0.06).toFixed(3)})`;
          fxPortrait.style.opacity = clamp(1 - p * 1.3).toFixed(3);
          fxPortrait.style.filter = `blur(${(p * 10).toFixed(2)}px)`;
        }
        if (fxStats) {
          fxStats.style.transform = `translate3d(0,${(-p * vh * 0.14).toFixed(1)}px,0)`;
          fxStats.style.opacity = clamp(1 - p * 1.6).toFixed(3);
        }
      }

      if (finePointer && !reduce) {
        pills.forEach((o) => {
          o.el.style.transform = `translate3d(${(cmx * o.d).toFixed(2)}px,${(cmy * o.d).toFixed(2)}px,0)`;
        });
      }
    }

    function updateScrubs() {
      scrubs.forEach((s) => {
        const r = s.el.getBoundingClientRect();
        if (r.bottom < -80 || r.top > vh + 80) {
          if (r.top > vh + 80 && !reduce) return;
        }
        const p = reduce ? 1 : clamp((vh * 0.92 - r.top) / (vh * 0.37 + r.height));
        const n = s.words.length;
        const span = Math.max(4, n * 0.26);
        s.words.forEach((w, i) => {
          const wp = clamp((p * (n + span) - i) / span);
          const o = (0.16 + 0.84 * wp).toFixed(3);
          if (s.last[i] !== o) {
            s.last[i] = o;
            w.style.opacity = o;
            w.style.filter = wp >= 1 ? 'none' : `blur(${((1 - wp) * 5).toFixed(2)}px)`;
          }
        });
      });
    }

    function updateFan() {
      if (!fan) return;
      const r = fan.getBoundingClientRect();
      if (r.top > vh + 120 && !reduce) return;
      const p = reduce ? 1 : clamp((vh * 0.95 - r.top) / (vh * 0.8));
      const out = reduce ? 0 : clamp((vh * 0.3 - r.bottom) / vh);
      fcs.forEach((c, i) => {
        const e = easeOut(clamp(p * 1.25 - i * 0.12));
        const y = (1 - e) * (140 + i * 50) - out * (30 + i * 24);
        const x = (1 - e) * (i - 1) * -22;
        c.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) rotate(${(rots[i] * e).toFixed(2)}deg) scale(${(0.92 + 0.08 * e).toFixed(3)})`;
        c.style.opacity = clamp(e * 1.8).toFixed(3);
        c.style.filter = e < 0.995 ? `blur(${((1 - e) * 12).toFixed(2)}px)` : 'none';
      });
    }

    function updateWork() {
      const v = Math.abs(vel);
      const spread = 10 + Math.min(v * 0.5, 46);
      echoes.forEach((e, i) => {
        e.style.transform = `translate3d(0,${((i + 1) * spread).toFixed(1)}px,0)`;
      });
      if (wt) {
        wt.style.filter = v > 6 ? `blur(${Math.min(v * 0.03, 2.2).toFixed(2)}px)` : 'none';
      }

      if (workSectionRef.current && colBRef.current) {
        const r = workSectionRef.current.getBoundingClientRect();
        const mid = r.top + r.height / 2 - vh / 2;
        colBRef.current.style.transform =
          vw > 860 && !reduce ? `translate3d(0,${clamp(mid * 0.09, -90, 90).toFixed(1)}px,0)` : '';
      }

      if (reduce) return;
      cards.forEach((o) => {
        if (!o.par) return;
        const cr = o.card.getBoundingClientRect();
        if (cr.bottom < -120 || cr.top > vh + 120) return;
        const c = cr.top + cr.height / 2 - vh / 2;
        o.par.style.transform = `translate3d(0,${clamp(c * -0.04, -26, 26).toFixed(1)}px,0) scale(1.16)`;
      });
    }

    function updateRows() {
      let idx = hoverRow;
      if (idx < 0 && rowsElRef.current) {
        const rr = rowsElRef.current.getBoundingClientRect();
        if (rr.top < vh && rr.bottom > 0) {
          const center = vh * 0.55;
          let best = 1e9;
          rows.forEach((row, i) => {
            const b = row.getBoundingClientRect();
            const d = Math.abs(b.top + b.height / 2 - center);
            if (d < best) {
              best = d;
              idx = i;
            }
          });
          if (best > vh * 0.6) idx = -1;
        } else {
          idx = activeRow;
        }
      }
      if (idx !== activeRow) {
        activeRow = idx;
        rows.forEach((row, i) => row.classList.toggle('active', i === idx));
      }
    }

    function updateAll() {
      if (navRef.current) navRef.current.classList.toggle('scrolled', cur > 40);
      updateHero();
      updateScrubs();
      updateFan();
      updateWork();
      updateRows();
    }

    function tick() {
      cur = reduce ? target : cur + (target - cur) * 0.1;
      if (Math.abs(target - cur) < 0.2) cur = target;
      vel = target - cur;
      cmx += (pmx - cmx) * 0.07;
      cmy += (pmy - cmy) * 0.07;
      updateAll();
      const moving = cur !== target || Math.abs(pmx - cmx) > 0.004 || Math.abs(pmy - cmy) > 0.004;
      if (moving) rafId = requestAnimationFrame(tick);
      else running = false;
    }

    function kick() {
      if (!running) {
        running = true;
        rafId = requestAnimationFrame(tick);
      }
    }

    const onScroll = () => {
      target = window.scrollY;
      kick();
    };
    const onResize = () => {
      vh = window.innerHeight;
      vw = window.innerWidth;
      kick();
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!finePointer || reduce || cur > vh) return;
      pmx = (e.clientX / vw - 0.5) * 2;
      pmy = (e.clientY / vh - 0.5) * 2;
      kick();
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const rowListeners: Array<() => void> = [];
    rows.forEach((row, i) => {
      const onEnter = () => {
        if (finePointer) {
          hoverRow = i;
          kick();
        }
      };
      const onLeave = () => {
        hoverRow = -1;
        kick();
      };
      const onFocus = () => {
        hoverRow = i;
        kick();
      };
      const onBlur = () => {
        hoverRow = -1;
        kick();
      };
      row.addEventListener('mouseenter', onEnter);
      row.addEventListener('mouseleave', onLeave);
      row.addEventListener('focus', onFocus);
      row.addEventListener('blur', onBlur);
      rowListeners.push(() => {
        row.removeEventListener('mouseenter', onEnter);
        row.removeEventListener('mouseleave', onLeave);
        row.removeEventListener('focus', onFocus);
        row.removeEventListener('blur', onBlur);
      });
    });

    const revealTargets = [
      ...Array.from(document.querySelectorAll<HTMLElement>('.card')).map((el, i) => ({
        el,
        delay: (i % 2) * 120,
      })),
      ...Array.from(document.querySelectorAll<HTMLElement>('.row')).map((el, i) => ({
        el,
        delay: i * 90,
      })),
      ...Array.from(document.querySelectorAll<HTMLElement>('[data-seq]')).map((el) => ({
        el,
        delay: 0,
      })),
    ];

    let io: IntersectionObserver | null = null;
    if ('IntersectionObserver' in window && !reduce) {
      io = new IntersectionObserver(
        (entries) => {
          entries.forEach((en) => {
            if (!en.isIntersecting) return;
            const targetEl = en.target as HTMLElement;
            const t = revealTargets.find((x) => x.el === targetEl);
            targetEl.style.transitionDelay = (t ? t.delay : 0) + 'ms';
            targetEl.classList.add('in');
            io?.unobserve(targetEl);
            if (targetEl.classList.contains('card') || targetEl.classList.contains('row')) {
              setTimeout(() => {
                targetEl.style.transitionDelay = '';
              }, 1600 + (t ? t.delay : 0));
            }
          });
        },
        { threshold: 0.14, rootMargin: '0px 0px -6% 0px' }
      );
      revealTargets.forEach((t) => io?.observe(t.el));
    } else {
      revealTargets.forEach((t) => t.el.classList.add('in'));
    }

    function countUp(el: HTMLElement) {
      const to = +(el.dataset.to || 0);
      const suf = el.dataset.suffix || '';
      if (reduce) {
        el.textContent = to + suf;
        return;
      }
      el.textContent = '0' + suf;
      const t0 = performance.now();
      const dur = 1900;
      function step(t: number) {
        const k = clamp((t - t0) / dur);
        el.textContent = Math.round(to * (1 - Math.pow(1 - k, 4))) + suf;
        if (k < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    }

    const countTimer = setTimeout(() => {
      document.querySelectorAll<HTMLElement>('[data-count]').forEach(countUp);
    }, reduce ? 0 : 1600);

    updateAll();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(kick);
    }

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(countTimer);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      rowListeners.forEach((fn) => fn());
      io?.disconnect();
    };
  }, [data]);

  // Modal Escape key & body overflow lock
  useEffect(() => {
    if (!selectedWork) {
      document.body.style.overflow = '';
      return;
    }
    document.body.style.overflow = 'hidden';
    closeModalBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedWork(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [selectedWork]);

  const heroPhotoUrl = resolveMediaUrl(data.hero.photo_url || data.hero.photo);
  const cvHref = resolveMediaUrl(data.cv.url || data.cv.file);
  const safeCvHref = isSafeHref(cvHref) ? cvHref : '';
  const workTitle = data.workTitle || 'Karya';

  const renderWorkCard = (w: WorkItem, idx: number) => {
    const coverUrl = resolveMediaUrl(w.cover_url || w.cover);
    const videoUrl = resolveMediaUrl(w.video_url || w.video);
    const fallbackSvg = !coverUrl && !videoUrl ? renderDefaultWorkSvg(w.title) : null;

    return (
      <a
        key={w.id ?? `${w.title}-${idx}`}
        className="card"
        href={`#karya-${idx}`}
        onClick={(e) => {
          e.preventDefault();
          setSelectedWork(w);
        }}
        aria-label={`${w.title} — lihat studi kasus`}
      >
        <div
          className="media"
          style={{
            aspectRatio: w.ratio || '4/5',
            background: w.color || 'var(--bg-2)',
          }}
        >
          <div className="par">
            {coverUrl ? (
              <img src={coverUrl} alt={w.title} referrerPolicy="no-referrer" />
            ) : videoUrl ? (
              <video src={videoUrl} muted loop autoPlay playsInline />
            ) : (
              fallbackSvg
            )}
          </div>
        </div>
        <div className="lab">
          <span className="tag">{w.title}</span>
          <span className="go">{ARROW_SVG}</span>
        </div>
      </a>
    );
  };

  const selectedCoverUrl = selectedWork ? resolveMediaUrl(selectedWork.cover_url || selectedWork.cover) : '';
  const selectedVideoUrl = selectedWork ? resolveMediaUrl(selectedWork.video_url || selectedWork.video) : '';
  const selectedSiteUrl = selectedWork?.site_url || selectedWork?.site || '';
  const selectedLinkUrl = selectedWork?.link_url || selectedWork?.link || '';
  const selectedLinkLabel = selectedWork?.link_label || selectedWork?.linkLabel || 'Buka tautan';

  return (
    <>
      <BgLayer bg={data.bg} fixed />

      <a className="skip" href="#work">
        Lewati ke karya
      </a>

      {/* ========== NAVIGASI ========== */}
      <header className="nav" id="nav" ref={navRef}>
        <nav className="nav-in" aria-label="Utama">
          <a className="nl" href="#top">
            {data.name}
          </a>
          <a className="nl" href="#work">
            Karya
          </a>
          <span className="nav-gap" aria-hidden="true" />
          <a className="nl" href="#socials">
            Sosial
          </a>
          <a className="nl" href="#contact">
            Kontak
          </a>
        </nav>
      </header>

      <main>
        {/* ========== HERO ========== */}
        <section
          className="hero"
          id="top"
          aria-labelledby="hero-title"
          style={data.secs?.hero?.type && data.secs.hero.type !== 'none' ? { position: 'relative', isolation: 'isolate' } : undefined}
        >
          <BgLayer bg={data.secs?.hero} />

          <div className="stage" data-fx="stage" ref={stageRef}>
            <p className="hello">
              <svg
                className="mark"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 3 4.5 21M12 3l7.5 18M8 14.5h8" />
              </svg>
              <span>{renderBoldText(data.hero.hello)}</span>
            </p>

            <h1
              className="mega"
              id="hero-title"
              aria-label={[data.hero.role1, data.hero.cond, data.hero.role2].filter(Boolean).join(' ')}
            >
              <span className="l1" aria-hidden="true">
                <span data-split="">
                  {[...(data.hero.role1 || '')].map((c, i) => (
                    <span key={i} className="ch" style={{ '--i': i } as React.CSSProperties}>
                      {c === ' ' ? '\u00A0' : c}
                    </span>
                  ))}
                </span>
                {data.hero.pills?.[0] && (
                  <span className="pill p-mint" data-depth="22">
                    <span className="pin">{data.hero.pills[0]}</span>
                  </span>
                )}
              </span>

              <span className="l2" aria-hidden="true">
                <em className="cond">{data.hero.cond}</em>
                <span data-split="" data-offset="4">
                  {[...(data.hero.role2 || '')].map((c, i) => (
                    <span key={i} className="ch" style={{ '--i': i + 4 } as React.CSSProperties}>
                      {c === ' ' ? '\u00A0' : c}
                    </span>
                  ))}
                </span>
                {data.hero.pills?.[1] && (
                  <span className="pill p-coral" data-depth="-16">
                    <span className="pin">{data.hero.pills[1]}</span>
                  </span>
                )}
                {data.hero.pills?.[2] && (
                  <span className="pill p-violet" data-depth="28">
                    <span className="pin">{data.hero.pills[2]}</span>
                  </span>
                )}
              </span>
            </h1>
          </div>

          <div className="portrait-wrap" data-fx="portrait" ref={portraitWrapRef}>
            <div className="portrait" id="portrait" role="img" aria-label="Foto profil">
              {heroPhotoUrl ? (
                <img src={heroPhotoUrl} alt={data.name} decoding="async" referrerPolicy="no-referrer" />
              ) : (
                <svg viewBox="0 0 400 480" aria-hidden="true" preserveAspectRatio="xMidYMax slice">
                  <defs>
                    <linearGradient id="pg" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor="#e6e6ec" />
                      <stop offset="1" stopColor="#3f4048" />
                    </linearGradient>
                    <linearGradient id="ph" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stopColor="#4a4b54" />
                      <stop offset="1" stopColor="#22232a" />
                    </linearGradient>
                    <filter id="soft" x="-5%" y="-5%" width="110%" height="110%">
                      <feGaussianBlur stdDeviation="1.6" />
                    </filter>
                  </defs>
                  <g filter="url(#soft)">
                    <path
                      d="M34 480C46 386 108 344 168 330V296C138 284 126 254 124 218C120 152 156 102 200 102C244 102 280 152 276 218C274 254 262 284 232 296V330C292 344 354 386 366 480Z"
                      fill="url(#pg)"
                    />
                    <path
                      d="M123 222C112 146 150 96 202 98C254 100 290 146 277 222C268 176 246 146 204 146C160 146 132 176 123 222Z"
                      fill="url(#ph)"
                    />
                  </g>
                </svg>
              )}
            </div>
          </div>

          <div className="stats" data-fx="stats" ref={statsRef}>
            {(data.hero.stats || []).slice(0, 2).map((s, idx) => (
              <div className="stat" key={idx}>
                <b data-count="" data-to={s.n} data-suffix={s.suffix || ''}>
                  {s.n}
                  {s.suffix || ''}
                </b>
                <span>{s.label}</span>
              </div>
            ))}
          </div>

          <a className="down" href="#intro" aria-label="Gulir ke bawah">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 4v15M6 13.5l6 6 6-6" />
            </svg>
          </a>
        </section>

        {/* ========== INTRO ========== */}
        <section
          className="intro"
          id="intro"
          style={data.secs?.intro?.type && data.secs.intro.type !== 'none' ? { position: 'relative', isolation: 'isolate' } : undefined}
        >
          <BgLayer bg={data.secs?.intro} />
          <div className="intro-grid">
            <p className="intro-text" data-scrub="">
              {renderScrubWords(data.intro)}
            </p>

            <div className="fan" data-fan="" ref={fanRef} aria-hidden="true">
              {/* kartu 1: gradien + ponsel */}
              <div className="fc fc1">
                <svg viewBox="0 0 260 373" preserveAspectRatio="xMidYMid slice">
                  <defs>
                    <linearGradient id="fa" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stopColor="#ff5f7a" />
                      <stop offset=".5" stopColor="#b98bff" />
                      <stop offset="1" stopColor="#43d6c4" />
                    </linearGradient>
                  </defs>
                  <rect width="260" height="373" fill="url(#fa)" />
                  <g transform="rotate(-12 130 220)">
                    <rect x="58" y="70" width="150" height="300" rx="26" fill="#f5f3ff" opacity=".94" />
                    <text
                      x="133"
                      y="150"
                      textAnchor="middle"
                      fontSize="34"
                      fontWeight="800"
                      fill="#2b2c35"
                      fontFamily="Anybody,sans-serif"
                    >
                      23:15
                    </text>
                    <circle cx="98" cy="215" r="17" fill="#ff5f4a" />
                    <circle cx="148" cy="215" r="17" fill="#5a3cff" />
                    <circle cx="98" cy="262" r="17" fill="#25d0a4" />
                    <circle cx="148" cy="262" r="17" fill="#f2b53d" />
                  </g>
                </svg>
              </div>

              {/* kartu 2: biru + kontur */}
              <div className="fc fc2">
                <svg viewBox="0 0 260 373" preserveAspectRatio="xMidYMid slice">
                  <defs>
                    <linearGradient id="fb" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor="#3a63ff" />
                      <stop offset="1" stopColor="#1a2f9e" />
                    </linearGradient>
                  </defs>
                  <rect width="260" height="373" fill="url(#fb)" />
                  <g fill="none" stroke="rgba(255,255,255,.32)" strokeWidth="1.4">
                    <ellipse cx="180" cy="70" rx="110" ry="46" />
                    <ellipse cx="180" cy="70" rx="86" ry="34" />
                    <ellipse cx="180" cy="70" rx="62" ry="23" />
                    <ellipse cx="180" cy="70" rx="38" ry="13" />
                  </g>
                  <rect x="34" y="176" width="150" height="10" rx="5" fill="#fff" opacity=".9" />
                  <rect x="34" y="198" width="104" height="8" rx="4" fill="#fff" opacity=".45" />
                  <rect x="34" y="236" width="192" height="92" rx="14" fill="#fff" opacity=".14" />
                  <circle cx="60" cy="282" r="14" fill="#ff5f4a" />
                </svg>
              </div>

              {/* kartu 3: senja pegunungan */}
              <div className="fc fc3">
                <svg viewBox="0 0 260 325" preserveAspectRatio="xMidYMid slice">
                  <defs>
                    <linearGradient id="fc" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor="#3b2c52" />
                      <stop offset=".55" stopColor="#c8694b" />
                      <stop offset="1" stopColor="#f3b57e" />
                    </linearGradient>
                  </defs>
                  <rect width="260" height="325" fill="url(#fc)" />
                  <circle cx="170" cy="150" r="34" fill="#ffd9a8" opacity=".9" />
                  <path d="M0 230 60 170 110 210 165 150 260 235V325H0Z" fill="#5b3a4d" opacity=".85" />
                  <path d="M0 270 70 215 130 258 200 205 260 250V325H0Z" fill="#2a1d33" />
                </svg>
              </div>
            </div>
          </div>
        </section>

        {/* ========== KARYA ========== */}
        <section
          className="work"
          id="work"
          ref={workSectionRef}
          aria-labelledby="work-title"
          style={data.secs?.work?.type && data.secs.work.type !== 'none' ? { position: 'relative', isolation: 'isolate' } : undefined}
        >
          <BgLayer bg={data.secs?.work} />

          <div className="work-head" data-work-head="">
            <div className="wt-wrap">
              <h2 className="wt" id="work-title">
                {workTitle}
              </h2>
              <span className="echo e1" aria-hidden="true">
                {workTitle}
              </span>
              <span className="echo e2" aria-hidden="true">
                {workTitle}
              </span>
              <span className="echo e3" aria-hidden="true">
                {workTitle}
              </span>
            </div>
          </div>

          <div className="work-grid">
            <div className="col col-a">{colAWorks.map((w, i) => renderWorkCard(w, i * 2))}</div>
            <div className="col col-b" ref={colBRef}>
              {colBWorks.map((w, i) => renderWorkCard(w, i * 2 + 1))}
            </div>
          </div>
        </section>

        {/* ========== TENTANG ========== */}
        <section
          className="about"
          id="about"
          aria-labelledby="about-title"
          style={data.secs?.about?.type && data.secs.about.type !== 'none' ? { position: 'relative', isolation: 'isolate' } : undefined}
        >
          <BgLayer bg={data.secs?.about} />
          <h2 className="sr" id="about-title">
            Tentang saya
          </h2>
          <div className="about-grid">
            <div className="about-side">
              <a
                className="cv"
                href={safeCvHref || '#about'}
                target={safeCvHref ? '_blank' : undefined}
                rel={safeCvHref ? 'noopener noreferrer' : undefined}
                download={safeCvHref ? true : undefined}
                onClick={!safeCvHref ? (e) => e.preventDefault() : undefined}
              >
                {data.cv?.label || 'Unduh CV'}{' '}
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="5" y="3" width="14" height="18" rx="3" />
                  <path d="M9 9h6M9 13h6" />
                </svg>
              </a>
            </div>
            <p className="about-text" data-scrub="">
              {renderScrubWords(data.about)}
            </p>
          </div>
        </section>

        {/* ========== PROSES ========== */}
        <section
          className="process"
          id="process"
          aria-labelledby="proc-title"
          style={data.secs?.process?.type && data.secs.process.type !== 'none' ? { position: 'relative', isolation: 'isolate' } : undefined}
        >
          <BgLayer bg={data.secs?.process} />
          <div className="proc-grid">
            <h2 className="proc-label" id="proc-title">
              Proses kerja
            </h2>
            <ol className="rows" data-rows="" ref={rowsElRef}>
              {(data.process || []).map((p, i) => {
                const descParts = (p.description || p.d || '').split(' / ');
                return (
                  <li key={p.id ?? i} className="row" tabIndex={0}>
                    <span className="num" aria-hidden="true">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <span className="rt">{p.title || p.t}</span>
                    <span className="rd">
                      {descParts.map((part, idx) => (
                        <React.Fragment key={idx}>
                          {part}
                          {idx < descParts.length - 1 && (
                            <>
                              {' /'}
                              <br />
                            </>
                          )}
                        </React.Fragment>
                      ))}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* ========== KONTAK ========== */}
        <section
          className="contact"
          id="contact"
          aria-labelledby="contact-title"
          style={data.secs?.contact?.type && data.secs.contact.type !== 'none' ? { position: 'relative', isolation: 'isolate' } : undefined}
        >
          <BgLayer bg={data.secs?.contact} />
          <div className="cseq" data-seq="">
            <p className="c-eyebrow">{data.contact.eyebrow}</p>
            <h2 className="c-title" id="contact-title">
              {data.contact.title}
            </h2>
            <div className="c-actions">
              <a
                className="pill-btn"
                href={isSafeHref(data.contact.u1) ? data.contact.u1 || '#' : '#'}
                target={data.contact.u1?.startsWith('http') ? '_blank' : undefined}
                rel={data.contact.u1?.startsWith('http') ? 'noopener noreferrer' : undefined}
              >
                {data.contact.b1}
              </a>
              <a
                className="pill-btn"
                href={isSafeHref(data.contact.u2) ? data.contact.u2 || '#' : '#'}
                target={data.contact.u2?.startsWith('http') ? '_blank' : undefined}
                rel={data.contact.u2?.startsWith('http') ? 'noopener noreferrer' : undefined}
              >
                {data.contact.b2}
              </a>
            </div>
            <div className="c-info">
              {data.contact.email && (
                <a href={`mailto:${data.contact.email}`}>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="3" y="5.5" width="18" height="13" rx="2" />
                    <path d="m3.5 7 8.5 6.5L20.5 7" />
                  </svg>
                  <span>{data.contact.email}</span>
                </a>
              )}
              {data.contact.phone && (
                <a href={`tel:${data.contact.phone.replace(/[^\d+]/g, '')}`}>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />
                  </svg>
                  <span>{data.contact.phone}</span>
                </a>
              )}
            </div>
          </div>

          <ul
            className="socials"
            id="socials"
            data-seq=""
            style={{
              gridTemplateColumns: `repeat(${Math.min(4, Math.max(1, (data.socials || []).length))}, 1fr)`,
            }}
          >
            {(data.socials || []).map((s, idx) => {
              const sUrl = s.url || s.u || '#';
              const safeUrl = isSafeHref(sUrl) ? sUrl : '#';
              const name = s.name || s.n || '';
              const handle = s.handle || s.h || '';
              return (
                <li key={s.id ?? idx}>
                  <a
                    href={safeUrl}
                    target={safeUrl.startsWith('http') ? '_blank' : undefined}
                    rel={safeUrl.startsWith('http') ? 'noopener noreferrer' : undefined}
                  >
                    <span>
                      <span className="sn">{name}</span>
                      <span className="sh">{handle}</span>
                    </span>
                    <span className="ico">{renderSocialIcon(name)}</span>
                  </a>
                </li>
              );
            })}
          </ul>

          <p className="credit">
            {(data.credit || '').split('\n').map((line, idx, arr) => (
              <React.Fragment key={idx}>
                {line}
                {idx < arr.length - 1 && <br />}
              </React.Fragment>
            ))}
          </p>
        </section>
      </main>

      {/* ========== MODAL DETAIL KARYA (identik portfolio_2.html) ========== */}
      <div
        className="mdl"
        hidden={!selectedWork}
        onClick={(e) => {
          if (e.target === e.currentTarget) setSelectedWork(null);
        }}
      >
        {selectedWork && (
          <div className="mbox" role="dialog" aria-modal="true" aria-labelledby="modal-work-title">
            <button
              ref={closeModalBtnRef}
              className="mcl"
              type="button"
              aria-label="Tutup"
              onClick={() => setSelectedWork(null)}
            >
              ×
            </button>
            <div className="mmed">
              {selectedVideoUrl ? (
                <video src={selectedVideoUrl} controls playsInline />
              ) : selectedCoverUrl ? (
                <img src={selectedCoverUrl} alt={selectedWork.title} referrerPolicy="no-referrer" />
              ) : null}
            </div>
            <h3 id="modal-work-title">{selectedWork.title}</h3>
            {selectedWork.desc && <p className="mds">{selectedWork.desc}</p>}
            {selectedWork.long && <div className="mlg">{selectedWork.long}</div>}
            <div className="mbt">
              {selectedSiteUrl && isSafeHref(selectedSiteUrl) && (
                <a className="pill-btn" href={selectedSiteUrl} target="_blank" rel="noopener noreferrer">
                  Kunjungi website
                </a>
              )}
              {selectedLinkUrl && isSafeHref(selectedLinkUrl) && (
                <a className="pill-btn" href={selectedLinkUrl} target="_blank" rel="noopener noreferrer">
                  {selectedLinkLabel}
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ========== TOMBOL CONTROL PANEL POJOK KANAN BAWAH ========== */}
      {onEnterAdmin && (
        <div className="cp-float">
          <button
            type="button"
            className="cp-btn"
            onClick={onEnterAdmin}
            aria-label="Buka Control Panel Admin"
          >
            Control Panel
          </button>
        </div>
      )}
    </>
  );
}
