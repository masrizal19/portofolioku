import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { api, resolveMediaUrl } from '../services/api';
import {
  EMPTY_RIZ_DATA,
  RizData,
  RizFolder,
  RizItem,
  fetchRizPublicData,
  formatFolderCount,
  getFolderCover,
  getRizFolderZipDownloadUrl,
  getRizItemDownloadUrl,
  getRizKids,
  getRizTree,
  triggerDownload,
} from '../data/rizgraphy';

interface RizgraphyPublicProps {
  folderSlug?: string;
  onNavigate: (
    targetPath: string,
    options?: { replace?: boolean; preserveScroll?: boolean }
  ) => void;
}

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  let meta = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!meta) {
    if (!content) return;
    meta = document.createElement('meta');
    meta.setAttribute(attr, key);
    document.head.appendChild(meta);
  }
  if (content) {
    meta.content = content;
  } else if (attr === 'property' && key === 'og:image') {
    meta.removeAttribute('content');
  } else if (attr === 'name' && key === 'twitter:image') {
    meta.removeAttribute('content');
  }
}

function readMetaContent(attr: 'name' | 'property', key: string): string {
  if (typeof document === 'undefined') return '';
  return document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)?.content || '';
}

const RIZ_BATCH_SIZE = 18;

function RizMediaImg({
  value,
  fallbackValue,
  alt = '',
  loading = 'lazy',
  fetchPriority,
}: {
  value?: string;
  fallbackValue?: string;
  alt?: string;
  loading?: 'lazy' | 'eager';
  fetchPriority?: 'high' | 'low' | 'auto';
}) {
  const primarySrc = resolveMediaUrl(value);
  const secondarySrc = resolveMediaUrl(fallbackValue);
  const [activeSrc, setActiveSrc] = useState(() => primarySrc || secondarySrc);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const next = primarySrc || secondarySrc;
    setActiveSrc(next);
    setLoaded(false);
  }, [primarySrc, secondarySrc]);

  useLayoutEffect(() => {
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      setLoaded(true);
    }
  }, [activeSrc]);

  if (!activeSrc) return null;
  return (
    <img
      ref={imgRef}
      src={activeSrc}
      alt={alt}
      loading={loading}
      decoding="async"
      fetchPriority={fetchPriority}
      referrerPolicy="no-referrer"
      style={{
        opacity: loaded ? 1 : 0,
        transition: 'opacity 0.28s ease-out, transform 1.3s cubic-bezier(.2,.7,.2,1), filter .8s',
      }}
      onLoad={() => setLoaded(true)}
      onError={() => {
        if (secondarySrc && activeSrc !== secondarySrc) {
          setActiveSrc(secondarySrc);
        } else {
          setLoaded(true);
        }
      }}
    />
  );
}

function RizLightboxImg({
  media,
  thumb,
  alt = '',
}: {
  media?: string;
  thumb?: string;
  alt?: string;
}) {
  const fullSrc = resolveMediaUrl(media);
  const thumbSrc = resolveMediaUrl(thumb);
  const hasPlaceholder = Boolean(thumbSrc && thumbSrc !== fullSrc);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const fullReady = Boolean(fullSrc && loadedSrc === fullSrc);
  const fullImgRef = useRef<HTMLImageElement>(null);

  useLayoutEffect(() => {
    if (fullSrc && fullImgRef.current?.complete && fullImgRef.current.naturalWidth > 0) {
      setLoadedSrc(fullSrc);
    } else {
      setLoadedSrc(null);
    }
  }, [fullSrc]);

  if (!fullSrc && !thumbSrc) return null;

  return (
    <div className="lb-stage">
      {hasPlaceholder && !fullReady && (
        <img
          src={thumbSrc}
          alt=""
          aria-hidden="true"
          className="lb-thumb"
          loading="eager"
          decoding="async"
          referrerPolicy="no-referrer"
        />
      )}
      {fullSrc && (
        <img
          key={fullSrc}
          ref={fullImgRef}
          src={fullSrc}
          alt={alt}
          loading="eager"
          decoding="async"
          fetchPriority="high"
          referrerPolicy="no-referrer"
          className={`lb-full${hasPlaceholder ? (fullReady ? ' ready' : ' pending') : ' ready'}`}
          onLoad={() => setLoadedSrc(fullSrc)}
        />
      )}
    </div>
  );
}

function RizLightboxVideo({ value, poster }: { value: string; poster?: string }) {
  const src = resolveMediaUrl(value);
  const posterSrc = resolveMediaUrl(poster);
  if (!src) return null;
  return <video src={src} poster={posterSrc || undefined} controls playsInline autoPlay />;
}

export default function RizgraphyPublic({ folderSlug = '', onNavigate }: RizgraphyPublicProps) {
  const [rawData, setRawData] = useState<RizData>(EMPTY_RIZ_DATA);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [activeNav, setActiveNav] = useState<'home' | 'projects' | 'about'>('home');
  const [logoVisible, setLogoVisible] = useState(false);
  const [projIn, setProjIn] = useState(true);

  const [detailFolder, setDetailFolder] = useState<RizFolder | null>(null);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [toastMsg, setToastMsg] = useState('');
  const [toastVisible, setToastVisible] = useState(false);
  const [pubCtx, setPubCtx] = useState<
    | null
    | { kind: 'item'; x: number; y: number; item: RizItem; index: number; folder: RizFolder }
    | { kind: 'folder'; x: number; y: number; folder: RizFolder }
  >(null);
  const [cursorMode, setCursorMode] = useState<{ enabled: boolean; on: boolean; big: boolean }>({
    enabled: false,
    on: false,
    big: false,
  });

  const rootRef = useRef<HTMLDivElement>(null);
  const hiRef = useRef<HTMLDivElement>(null);
  const tiRef = useRef<HTMLHeadingElement>(null);
  const hrRef = useRef<HTMLDivElement>(null);
  const hcRef = useRef<HTMLDivElement>(null);
  const projRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const curRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const wipeRef = useRef<HTMLDivElement>(null);
  const touchStartX = useRef(0);
  const firstHashLoad = useRef(true);
  const detailFolderRef = useRef<RizFolder | null>(null);
  detailFolderRef.current = detailFolder;
  const lastTrackedSlugRef = useRef<string | null>(null);
  const lastConsumedItemKeyRef = useRef<string | null>(null);
  const [visibleCount, setVisibleCount] = useState<number>(RIZ_BATCH_SIZE);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggeredRef = useRef(false);
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);

  const lastFetchAtRef = useRef(0);
  const isFetchingRef = useRef(false);

  const loadPublicData = useCallback(async (showSkeleton = false) => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    if (showSkeleton) setIsLoading(true);
    try {
      const loaded = await fetchRizPublicData();
      setRawData(loaded);
      setLoadError(null);
      lastFetchAtRef.current = Date.now();
    } catch (err: any) {
      setLoadError(err?.message || 'Gagal memuat data arsip dari server.');
    } finally {
      isFetchingRef.current = false;
      setIsLoading(false);
    }
  }, []);

  // Load RIZGRAPHY data directly from production API (no demo/localStorage) + auto-refresh on focus/visibility
  useEffect(() => {
    const prevTitle = document.title;
    const prevDesc = readMetaContent('name', 'description');
    const prevOgTitle = readMetaContent('property', 'og:title');
    const prevOgDesc = readMetaContent('property', 'og:description');
    const prevOgUrl = readMetaContent('property', 'og:url');
    const prevOgImg = readMetaContent('property', 'og:image');
    const prevTwTitle = readMetaContent('name', 'twitter:title');
    const prevTwDesc = readMetaContent('name', 'twitter:description');
    const prevTwImg = readMetaContent('name', 'twitter:image');

    document.title = 'RIZGRAPHY — Arsip Foto & Video | RIZAL FADHILAH';

    loadPublicData(true);

    const refreshIfStale = () => {
      if (Date.now() - lastFetchAtRef.current > 1200) {
        loadPublicData(false);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshIfStale();
      }
    };

    window.addEventListener('focus', refreshIfStale);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener('focus', refreshIfStale);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.title = prevTitle;
      if (prevDesc) upsertMetaTag('name', 'description', prevDesc);
      if (prevOgTitle) upsertMetaTag('property', 'og:title', prevOgTitle);
      if (prevOgDesc) upsertMetaTag('property', 'og:description', prevOgDesc);
      if (prevOgUrl) upsertMetaTag('property', 'og:url', prevOgUrl);
      upsertMetaTag('property', 'og:image', prevOgImg);
      if (prevTwTitle) upsertMetaTag('name', 'twitter:title', prevTwTitle);
      if (prevTwDesc) upsertMetaTag('name', 'twitter:description', prevTwDesc);
      upsertMetaTag('name', 'twitter:image', prevTwImg);
      document.body.style.overflow = '';
    };
  }, [loadPublicData]);

  // Filter out private folders and descendants of private folders
  const data = useMemo<RizData>(() => {
    const all = rawData.folders;
    const byId = (id: string) => all.find((f) => f.id === id);
    const isVisible = (f: RizFolder): boolean =>
      f.vis !== 'private' && (!f.parent || (Boolean(byId(f.parent)) && isVisible(byId(f.parent)!)));
    return {
      site: rawData.site,
      folders: all.filter(isVisible),
      categories: rawData.categories,
    };
  }, [rawData]);

  const publicRoots = useMemo(
    () => data.folders.filter((f) => !f.parent && f.vis === 'public'),
    [data.folders]
  );

  // Permanent categories from D.categories (synced with database), plus any legacy folder categories not yet listed
  const categories = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    (data.categories || []).forEach((c) => {
      const name = c.name.trim();
      if (!name) return;
      const key = name.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(name);
      }
    });
    return list;
  }, [data.categories]);

  const filteredRoots = useMemo(() => {
    const q = query.trim().toLowerCase();
    const catKey = category.trim().toLowerCase();
    const haystack = (f: RizFolder) => {
      const catMeta = (data.categories || []).find(
        (c) => c.name.trim().toLowerCase() === f.cat.trim().toLowerCase()
      );
      return getRizTree(data.folders, f)
        .map((x) =>
          [
            x.name,
            x.desc,
            x.cat,
            catMeta?.slug || '',
            ...x.items.map((i) => `${i.cap || ''} ${i.name || ''}`),
          ].join(' ')
        )
        .join(' ')
        .toLowerCase();
    };

    return publicRoots.filter(
      (f) =>
        (!catKey || f.cat.trim().toLowerCase() === catKey) &&
        (!q || haystack(f).includes(q))
    );
  }, [data.folders, data.categories, publicRoots, category, query]);

  const matchedQueryCategories = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return (data.categories || [])
      .filter((c) => c.name.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q))
      .map((c) => ({
        name: c.name,
        count: publicRoots.filter((f) => f.cat.trim().toLowerCase() === c.name.trim().toLowerCase()).length,
      }));
  }, [data.categories, publicRoots, query]);

  const heroCover = useMemo(() => {
    if (data.site.hero) return data.site.hero;
    for (const f of publicRoots) {
      const c = getFolderCover(data.folders, f);
      if (c) return c;
    }
    return '';
  }, [data.site.hero, data.folders, publicRoots]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setToastVisible(true);
  };

  useEffect(() => {
    if (!toastVisible) return;
    const t = setTimeout(() => setToastVisible(false), 2200);
    return () => clearTimeout(t);
  }, [toastVisible, toastMsg]);

  // Re-trigger project entrance animation on filter change
  useEffect(() => {
    setProjIn(false);
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setProjIn(true));
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [query, category, filteredRoots.length]);

  // Scroll parallax + sticky horizontal project track
  useEffect(() => {
    let maxScroll = 0;
    let cx = 0;
    let sy = -1;
    let rafId = 0;

    const layout = () => {
      const proj = projRef.current;
      const track = trackRef.current;
      if (!proj || !track) return;
      if (window.innerWidth <= 820) {
        proj.style.height = '';
        track.style.transform = '';
        maxScroll = 0;
      } else {
        maxScroll = Math.max(0, track.scrollWidth - window.innerWidth);
        proj.style.height = `${maxScroll + window.innerHeight}px`;
      }
      kick();
    };

    const tick = () => {
      const y = window.scrollY;
      const vh = window.innerHeight || 1;
      const p = Math.min(1, y / vh);
      const proj = projRef.current;
      const h = proj ? proj.offsetHeight - vh : 0;
      const t = proj && maxScroll && h > 0 ? Math.min(1, Math.max(0, (y - proj.offsetTop) / h)) : 0;
      const tx = -t * maxScroll;

      if (hiRef.current) {
        hiRef.current.style.transform = `translate3d(0,${-p * 9}vh,0) scale(${1 - p * 0.07})`;
      }
      if (tiRef.current) {
        tiRef.current.style.transform = `translate3d(0,${-p * 26}vh,0)`;
      }
      if (hrRef.current) {
        hrRef.current.style.opacity = String(Math.max(0, 1 - p * 1.6));
      }
      if (hcRef.current) {
        hcRef.current.style.opacity = String(Math.max(0, 1 - p * 1.6));
      }

      cx += (tx - cx) * 0.1;
      if (Math.abs(tx - cx) < 0.4) cx = tx;
      if (trackRef.current) {
        trackRef.current.style.transform = maxScroll ? `translate3d(${cx}px,0,0)` : '';
      }

      setLogoVisible(y > vh * 0.55);

      if (proj) {
        const nextNav: 'home' | 'projects' | 'about' =
          y < vh * 0.6 ? 'home' : y < proj.offsetTop + proj.offsetHeight - vh * 0.5 ? 'projects' : 'about';
        setActiveNav(nextNav);
      }

      const shouldContinue = cx !== tx || y !== sy;
      sy = y;
      if (shouldContinue) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    const kick = () => {
      if (!rafId) {
        rafId = requestAnimationFrame(tick);
      }
    };

    layout();
    window.addEventListener('scroll', kick, { passive: true });
    window.addEventListener('resize', layout);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', kick);
      window.removeEventListener('resize', layout);
    };
  }, [filteredRoots.length, isLoading]);

  // Clean path route /rizgraphy/{slug} + legacy #/p/{slug} redirect + dynamic SEO meta
  useEffect(() => {
    const runWipe = (fn: () => void) => {
      const wipe = wipeRef.current;
      if (wipe && typeof wipe.animate === 'function') {
        wipe.animate(
          [
            { clipPath: 'inset(100% 0 0 0)' },
            { clipPath: 'inset(0)', offset: 0.45 },
            { clipPath: 'inset(0 0 100% 0)' },
          ],
          { duration: 1200, easing: 'cubic-bezier(.76,0,.24,1)' }
        );
        setTimeout(fn, 540);
      } else {
        fn();
      }
    };

    const applyFolderSeoMeta = (folder: RizFolder | null) => {
      if (folder) {
        const folderTitle = `${folder.name} — RIZGRAPHY | RIZAL FADHILAH`;
        const summaryMeta = [folder.cat, formatFolderCount(data.folders, folder)]
          .filter(Boolean)
          .join(' · ');
        const folderDesc =
          folder.desc?.trim() ||
          `${folder.name} — ${summaryMeta || 'Arsip Visual RIZGRAPHY oleh RIZAL FADHILAH'}`;
        const folderCover = getFolderCover(data.folders, folder);
        const cleanUrl = `${window.location.origin}/rizgraphy/${folder.slug}`;

        document.title = folderTitle;
        upsertMetaTag('name', 'description', folderDesc);
        upsertMetaTag('property', 'og:title', folderTitle);
        upsertMetaTag('property', 'og:description', folderDesc);
        upsertMetaTag('property', 'og:url', cleanUrl);
        upsertMetaTag('property', 'og:image', folderCover);
        upsertMetaTag('name', 'twitter:title', folderTitle);
        upsertMetaTag('name', 'twitter:description', folderDesc);
        upsertMetaTag('name', 'twitter:image', folderCover);
      } else {
        const archiveTitle = 'RIZGRAPHY — Arsip Foto & Video | RIZAL FADHILAH';
        const archiveDesc =
          data.site.lead?.trim() || 'RIZAL FADHILAH — My Portofolio & RIZGRAPHY Visual Archive.';
        const cleanUrl = `${window.location.origin}/rizgraphy`;

        document.title = archiveTitle;
        upsertMetaTag('name', 'description', archiveDesc);
        upsertMetaTag('property', 'og:title', archiveTitle);
        upsertMetaTag('property', 'og:description', archiveDesc);
        upsertMetaTag('property', 'og:url', cleanUrl);
        upsertMetaTag('property', 'og:image', heroCover);
        upsertMetaTag('name', 'twitter:title', archiveTitle);
        upsertMetaTag('name', 'twitter:description', archiveDesc);
        upsertMetaTag('name', 'twitter:image', heroCover);
      }
    };

    const legacyMatch = /^#\/p\/([\w-]+)(?:\?(.+))?/.exec(window.location.hash);
    if (legacyMatch) {
      const nextUrl = `/rizgraphy/${encodeURIComponent(legacyMatch[1])}${
        legacyMatch[2] ? `?${legacyMatch[2]}` : ''
      }`;
      onNavigate(nextUrl, { replace: true, preserveScroll: true });
      return;
    }

    const activeSlug = folderSlug.trim();
    const found = activeSlug ? data.folders.find((f) => f.slug === activeSlug) || null : null;
    const searchQuery = new URLSearchParams(window.location.search);
    const targetItemId = searchQuery.get('item') || '';
    const itemQueryKey = found && targetItemId ? `${found.slug}:${targetItemId}` : '';

    if (found) {
      if (lastTrackedSlugRef.current !== found.slug) {
        lastTrackedSlugRef.current = found.slug;
        api.trackRizgraphyShare(found.slug).catch(() => {});
      }

      const matchedItemIdx =
        targetItemId && lastConsumedItemKeyRef.current !== itemQueryKey
          ? found.items.findIndex((it) => it.id === targetItemId)
          : -1;
      if (matchedItemIdx >= 0 && itemQueryKey) {
        lastConsumedItemKeyRef.current = itemQueryKey;
      }

      if (detailFolderRef.current?.id === found.id) {
        setDetailFolder(found);
        if (matchedItemIdx >= 0) {
          setLightboxIdx(matchedItemIdx);
        }
        applyFolderSeoMeta(found);
        firstHashLoad.current = false;
        return;
      }

      const openFolder = () => {
        setDetailFolder(found);
        setLightboxIdx(matchedItemIdx >= 0 ? matchedItemIdx : null);
        document.body.style.overflow = 'hidden';
        applyFolderSeoMeta(found);
        if (viewRef.current) viewRef.current.scrollTop = 0;
      };
      if (firstHashLoad.current) {
        openFolder();
      } else {
        runWipe(openFolder);
      }
      firstHashLoad.current = false;
    } else {
      lastTrackedSlugRef.current = null;
      lastConsumedItemKeyRef.current = null;
      if (!activeSlug) {
        applyFolderSeoMeta(null);
      }
      if (detailFolderRef.current) {
        runWipe(() => {
          setDetailFolder(null);
          setLightboxIdx(null);
          document.body.style.overflow = '';
          applyFolderSeoMeta(null);
        });
      }
      if (!isLoading) {
        firstHashLoad.current = false;
      }
    }
  }, [folderSlug, data.folders, data.site.lead, heroCover, isLoading, onNavigate]);

  // Reset progressive batch count & scroll position when switching detail folder
  useEffect(() => {
    setVisibleCount(RIZ_BATCH_SIZE);
    if (viewRef.current) {
      viewRef.current.scrollTop = 0;
    }
  }, [detailFolder?.id]);

  // Masonry reveal inside detail view (runs for each progressively appended batch)
  useEffect(() => {
    const viewEl = viewRef.current;
    if (!detailFolder || !viewEl) return;

    const nodes = Array.from(viewEl.querySelectorAll<HTMLElement>('.mi:not(.in)'));
    if (!nodes.length) return;

    if (!('IntersectionObserver' in window)) {
      nodes.forEach((n) => n.classList.add('in'));
      return;
    }

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            io.unobserve(entry.target);
          }
        });
      },
      { root: viewEl, threshold: 0.05, rootMargin: '120px' }
    );
    nodes.forEach((el, i) => {
      el.style.transitionDelay = `${(i % 3) * 0.08}s`;
      io.observe(el);
    });
    return () => io.disconnect();
  }, [detailFolder, visibleCount]);

  // Progressive batch auto-load when scrolling near bottom of folder detail view
  useEffect(() => {
    const viewEl = viewRef.current;
    const sentinelEl = loadMoreSentinelRef.current;
    const total = detailFolder?.items.length || 0;
    if (!detailFolder || !viewEl || !sentinelEl || visibleCount >= total) return;
    if (!('IntersectionObserver' in window)) return;

    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((prev) => Math.min(total, prev + RIZ_BATCH_SIZE));
        }
      },
      { root: viewEl, rootMargin: '400px' }
    );
    io.observe(sentinelEl);
    return () => io.disconnect();
  }, [detailFolder, visibleCount]);

  // Lightbox keyboard handling
  useEffect(() => {
    if (lightboxIdx === null || !detailFolder) return;
    const total = detailFolder.items.length;
    if (!total) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      if (e.key === 'ArrowRight') setLightboxIdx((prev) => (prev === null ? 0 : (prev + 1) % total));
      if (e.key === 'ArrowLeft')
        setLightboxIdx((prev) => (prev === null ? 0 : (prev - 1 + total) % total));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIdx, detailFolder]);

  // Preload adjacent full-resolution images (1 before & 1 after) while Lightbox is open
  useEffect(() => {
    if (lightboxIdx === null || !detailFolder) return;
    const items = detailFolder.items;
    const total = items.length;
    if (total <= 1) return;

    const indices = new Set<number>([
      (lightboxIdx + 1) % total,
      (lightboxIdx - 1 + total) % total,
    ]);

    const preloadedImgs: HTMLImageElement[] = [];
    indices.forEach((idx) => {
      const target = items[idx];
      if (!target || target.type !== 'image') return;
      const src = resolveMediaUrl(target.media);
      if (!src) return;
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';
      img.src = src;
      preloadedImgs.push(img);
    });

    return () => {
      preloadedImgs.length = 0;
    };
  }, [lightboxIdx, detailFolder]);

  // Custom dot cursor
  useEffect(() => {
    const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!canHover || reduce) return;

    setCursorMode((prev) => ({ ...prev, enabled: true }));
    let x = 0;
    let y = 0;
    let px = 0;
    let py = 0;
    let rafId = 0;

    const onMove = (e: MouseEvent) => {
      px = e.clientX;
      py = e.clientY;
      const target = e.target as HTMLElement | null;
      const big = Boolean(target?.closest('.pc,.mi,.bt,.circ'));
      setCursorMode({ enabled: true, on: true, big });
    };

    const follow = () => {
      x += (px - x) * 0.2;
      y += (py - y) * 0.2;
      if (curRef.current) {
        curRef.current.style.transform = `translate(${x}px,${y}px)`;
      }
      rafId = requestAnimationFrame(follow);
    };

    window.addEventListener('mousemove', onMove);
    rafId = requestAnimationFrame(follow);
    return () => {
      window.removeEventListener('mousemove', onMove);
      cancelAnimationFrame(rafId);
    };
  }, []);

  // Dismiss public context menu on outside click, scroll, or Escape
  useEffect(() => {
    if (!pubCtx) return;
    const close = () => setPubCtx(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPubCtx(null);
    };
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [pubCtx]);

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const startLongPress = (
    e: React.TouchEvent,
    onTrigger: (x: number, y: number) => void
  ) => {
    clearLongPress();
    longPressTriggeredRef.current = false;
    if (e.touches.length !== 1) return;
    const tx = e.touches[0].clientX;
    const ty = e.touches[0].clientY;
    longPressTimerRef.current = setTimeout(() => {
      longPressTriggeredRef.current = true;
      onTrigger(tx, ty);
    }, 520);
  };

  const handleBackToPortfolio = (e: React.MouseEvent) => {
    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      document.body.style.overflow = '';
      onNavigate('/');
    }
  };

  const shareOrCopyUrl = async (title: string, shareUrl: string, copiedMsg: string) => {
    if (navigator.share) {
      try {
        await navigator.share({ title, url: shareUrl });
        return;
      } catch {
        // Fallback to clipboard copy
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast(copiedMsg);
    } catch {
      window.prompt('Salin link:', shareUrl);
    }
  };

  const handleShareFolder = async (folder: RizFolder) => {
    const shareUrl = `${window.location.origin}/rizgraphy/${folder.slug}`;
    await shareOrCopyUrl(`${folder.name} — RIZGRAPHY | RIZAL FADHILAH`, shareUrl, 'Link disalin');
  };

  const handleShareItem = async (item: RizItem, folder: RizFolder) => {
    const shareUrl = `${window.location.origin}/rizgraphy/${folder.slug}?item=${encodeURIComponent(
      item.id
    )}`;
    await shareOrCopyUrl(
      `${item.cap || item.name} — ${folder.name} | RIZGRAPHY`,
      shareUrl,
      'Link foto disalin'
    );
  };

  const handleDownloadItem = (item: RizItem) => {
    const fileName = (item.name || item.cap || 'file').trim();
    showToast(`Mengunduh ${fileName}…`);
    triggerDownload(getRizItemDownloadUrl(item.id), fileName);
  };

  const handleDownloadFolderZip = (folder: RizFolder) => {
    const zipName = `${(folder.name || folder.slug || 'rizgraphy-folder').trim()}.zip`;
    showToast(`Mengunduh ${zipName}…`);
    triggerDownload(getRizFolderZipDownloadUrl(folder.id), zipName);
  };

  const renderProjectCard = (f: RizFolder, idx: number) => {
    const coverSrc = getFolderCover(data.folders, f);
    return (
      <a
        key={f.id}
        className="pc"
        href={`/rizgraphy/${f.slug}`}
        style={{ '--i': idx } as React.CSSProperties}
        onClick={(e) => {
          if (longPressTriggeredRef.current) {
            e.preventDefault();
            longPressTriggeredRef.current = false;
            return;
          }
          if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
            e.preventDefault();
            onNavigate(`/rizgraphy/${f.slug}`, { preserveScroll: true });
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setPubCtx({ kind: 'folder', x: e.clientX, y: e.clientY, folder: f });
        }}
        onTouchStart={(e) =>
          startLongPress(e, (x, y) => {
            setPubCtx({ kind: 'folder', x, y, folder: f });
          })
        }
        onTouchMove={clearLongPress}
        onTouchEnd={clearLongPress}
        onTouchCancel={clearLongPress}
      >
        <div
          className="pi"
          style={{ '--ratio': f.cover_ratio || '1/1.02' } as React.CSSProperties}
        >
          {coverSrc ? (
            <RizMediaImg
              value={coverSrc}
              alt={f.name}
              loading={idx < 6 ? 'eager' : 'lazy'}
              fetchPriority={idx < 6 ? 'high' : undefined}
            />
          ) : (
            <div className="ph">
              <span>{f.name[0] || 'R'}</span>
            </div>
          )}
        </div>
        <div className="pn">
          <b>{f.name}</b>
          <i>{formatFolderCount(data.folders, f)}</i>
        </div>
        <span className="ln" />
      </a>
    );
  };

  const detailSubfolders = detailFolder ? getRizKids(data.folders, detailFolder.id) : [];
  const detailItems: RizItem[] = detailFolder?.items || [];
  const visibleDetailItems = detailItems.slice(0, visibleCount);
  const remainingDetailItems = Math.max(0, detailItems.length - visibleDetailItems.length);
  const formattedDetailDate = detailFolder?.date
    ? new Date(`${detailFolder.date}T00:00`).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : '';
  const activeLightboxItem =
    lightboxIdx !== null && detailItems[lightboxIdx] ? detailItems[lightboxIdx] : null;

  return (
    <div className={`riz-root riz-pub${cursorMode.enabled ? ' cc' : ''}`} ref={rootRef}>
      <div
        className={`cur${cursorMode.on ? ' on' : ''}${cursorMode.big ? ' big' : ''}`}
        ref={curRef}
      />

      <nav className="menu" aria-label="Utama">
        <a href="#home" className={activeNav === 'home' ? 'on' : ''}>
          Beranda
        </a>
        <a href="#projects" className={activeNav === 'projects' ? 'on' : ''}>
          Project
        </a>
        <a href="#about" className={activeNav === 'about' ? 'on' : ''}>
          Tentang
        </a>
        <a href="#contact">Kontak</a>
      </nav>

      <a
        className="circ"
        href="/"
        onClick={handleBackToPortfolio}
        aria-label="Kembali ke web portofolio"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M20 12H5M11 6l-6 6 6 6" />
        </svg>
      </a>

      <a className={`lg${logoVisible ? ' on' : ''}`} href="#home">
        Rizgraphy
      </a>

      <section className="riz-hero" id="home" aria-label="RIZGRAPHY">
        <div className="pl" />
        <div className="hi" ref={hiRef}>
          {heroCover ? <RizMediaImg value={heroCover} alt="RIZGRAPHY" loading="eager" /> : <div className="ph" />}
        </div>
        <h1 className="t" ref={tiRef} aria-label="RIZGRAPHY">
          <span aria-hidden="true">
            <i>Riz</i>
          </span>
          <span aria-hidden="true">
            <i>graphy</i>
          </span>
        </h1>
        <div className="hr" ref={hrRef}>
          <h3>{data.site.tagline}</h3>
          <p>{data.site.lead}</p>
          <a className="bt" href="#projects">
            Lihat project
          </a>
        </div>
        <div className="hc" ref={hcRef}>
          {data.site.phone}
          <br />
          {data.site.email}
        </div>
      </section>

      <section className={`proj${projIn ? ' in' : ''}`} id="projects" aria-label="Project" ref={projRef}>
        <div className="pin">
          <div className="bar">
            <label className="sr">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4">
                <circle cx="11" cy="11" r="6.5" />
                <path d="m16 16 4.5 4.5" />
              </svg>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari project…"
                aria-label="Cari project"
              />
            </label>
            <div className="cats">
              {['', ...categories].map((cat) => (
                <button
                  key={cat || 'all'}
                  type="button"
                  className={cat.toLowerCase() === category.toLowerCase() ? 'on' : ''}
                  onClick={() => setCategory(cat)}
                >
                  {cat || 'Semua'}
                </button>
              ))}
            </div>
            {matchedQueryCategories.length > 0 && (
              <div className="cat-hint" role="status">
                <span>Kategori cocok:</span>
                {matchedQueryCategories.map((mc) => (
                  <button
                    key={mc.name}
                    type="button"
                    onClick={() => {
                      setCategory(mc.name);
                      setQuery('');
                    }}
                  >
                    {mc.name} · {mc.count} project
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="track" ref={trackRef}>
            {isLoading ? (
              [0, 1, 2].map((skIdx) => (
                <div
                  key={`skel-${skIdx}`}
                  className="pc riz-skel"
                  style={{ '--i': skIdx } as React.CSSProperties}
                  aria-hidden="true"
                >
                  <div className="pi" />
                  <div className="pn">
                    <span className="riz-skel-line w-title" />
                    <span className="riz-skel-line w-count" />
                  </div>
                  <span className="ln" />
                </div>
              ))
            ) : loadError && !publicRoots.length ? (
              <div className="riz-err-wrap">
                <p className="em">{loadError}</p>
                <button type="button" className="bt" onClick={() => loadPublicData(true)}>
                  Muat ulang
                </button>
              </div>
            ) : filteredRoots.length ? (
              filteredRoots.map(renderProjectCard)
            ) : !publicRoots.length ? (
              <p className="em">Belum ada project yang dipublikasikan.</p>
            ) : (
              <p className="em">
                {category
                  ? `Belum ada project pada kategori "${category}".`
                  : 'Tidak ada project yang cocok.'}
              </p>
            )}
          </div>
        </div>
      </section>

      <section className="ab" id="about">
        <h2>Tentang</h2>
        <div>
          <p>{data.site.about}</p>
          <div className="ct">
            {data.site.phone}
            <br />
            {data.site.email}
          </div>
          <a className="bt" href="/" onClick={handleBackToPortfolio}>
            ← Kembali ke portofolio
          </a>
        </div>
      </section>

      <footer id="contact">
        <span>© 2026 RIZGRAPHY</span>
        <span>Foto &amp; video project</span>
      </footer>

      <div className="view" ref={viewRef} hidden={!detailFolder}>
        {detailFolder && (
          <>
            <header className="vh">
              <button
                type="button"
                onClick={() => {
                  const parent = detailFolder.parent
                    ? data.folders.find((f) => f.id === detailFolder.parent)
                    : null;
                  onNavigate(parent ? `/rizgraphy/${parent.slug}` : '/rizgraphy', {
                    preserveScroll: true,
                  });
                }}
              >
                ← Kembali
              </button>
              <a href="/" onClick={handleBackToPortfolio}>
                Portofolio
              </a>
              <div className="vh-acts">
                <button
                  type="button"
                  className="vh-zip"
                  onClick={() => handleDownloadFolderZip(detailFolder)}
                >
                  Download Semua (.ZIP)
                </button>
                <button type="button" onClick={() => handleShareFolder(detailFolder)}>
                  Bagikan
                </button>
              </div>
            </header>

            <div className="vb">
              <p className="vc">
                {[detailFolder.cat, formattedDetailDate].filter(Boolean).join(' · ')}
              </p>
              <h2>{detailFolder.name}</h2>
              {detailFolder.desc && <p className="vd">{detailFolder.desc}</p>}
              <p className="vn">{formatFolderCount(data.folders, detailFolder)}</p>

              {detailSubfolders.length > 0 && (
                <>
                  <h4>Folder</h4>
                  <div className="sub">{detailSubfolders.map(renderProjectCard)}</div>
                </>
              )}

              {detailItems.length > 0 ? (
                <>
                  <div className="mg">
                    {visibleDetailItems.map((it, idx) => (
                      <figure
                        key={it.id}
                        className="mi"
                        onClick={() => {
                          if (longPressTriggeredRef.current) {
                            longPressTriggeredRef.current = false;
                            return;
                          }
                          setLightboxIdx(idx);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setPubCtx({
                            kind: 'item',
                            x: e.clientX,
                            y: e.clientY,
                            item: it,
                            index: idx,
                            folder: detailFolder,
                          });
                        }}
                        onTouchStart={(e) =>
                          startLongPress(e, (x, y) => {
                            setPubCtx({
                              kind: 'item',
                              x,
                              y,
                              item: it,
                              index: idx,
                              folder: detailFolder,
                            });
                          })
                        }
                        onTouchMove={clearLongPress}
                        onTouchEnd={clearLongPress}
                        onTouchCancel={clearLongPress}
                      >
                        <div
                          className={`mw${it.width && it.height ? ' has-ratio' : ''}`}
                          style={
                            it.width && it.height
                              ? { aspectRatio: `${it.width}/${it.height}` }
                              : undefined
                          }
                        >
                          <RizMediaImg
                            value={it.type === 'video' ? it.thumb : it.thumb || it.media}
                            fallbackValue={it.type === 'image' ? it.media : ''}
                            alt={it.cap || it.name}
                            loading={idx < 6 ? 'eager' : 'lazy'}
                            fetchPriority={idx < 6 ? 'high' : undefined}
                          />
                          {it.type === 'video' && (
                            <span className="pb">
                              <svg viewBox="0 0 24 24" fill="currentColor">
                                <path d="M6 4l14 8-14 8z" />
                              </svg>
                            </span>
                          )}
                          <div className="mi-acts" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className="mi-act-btn"
                              title="Lihat ukuran penuh"
                              aria-label={`Lihat ${it.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setLightboxIdx(idx);
                              }}
                            >
                              <svg
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z" />
                                <circle cx="12" cy="12" r="2.8" />
                              </svg>
                            </button>
                            <button
                              type="button"
                              className="mi-act-btn"
                              title="Download file asli"
                              aria-label={`Download ${it.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDownloadItem(it);
                              }}
                            >
                              <svg
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <path d="M12 4v12m0 0-4.5-4.5M12 16l4.5-4.5M5 20h14" />
                              </svg>
                            </button>
                          </div>
                        </div>
                        {it.cap && <figcaption>{it.cap}</figcaption>}
                      </figure>
                    ))}
                  </div>
                  {remainingDetailItems > 0 && (
                    <div ref={loadMoreSentinelRef} className="riz-load-more-wrap">
                      <button
                        type="button"
                        className="bt"
                        onClick={() =>
                          setVisibleCount((prev) =>
                            Math.min(detailItems.length, prev + RIZ_BATCH_SIZE)
                          )
                        }
                      >
                        Tampilkan Foto Lainnya ({remainingDetailItems})
                      </button>
                    </div>
                  )}
                </>
              ) : (
                !detailSubfolders.length && (
                  <p className="em" style={{ marginTop: '6vh' }}>
                    Belum ada foto atau video.
                  </p>
                )
              )}
            </div>
          </>
        )}
      </div>

      <div
        className="lb"
        hidden={!activeLightboxItem}
        onClick={(e) => {
          if (e.target === e.currentTarget) setLightboxIdx(null);
        }}
        onTouchStart={(e) => {
          touchStartX.current = e.touches[0].clientX;
        }}
        onTouchEnd={(e) => {
          if (!detailFolder || lightboxIdx === null) return;
          const delta = e.changedTouches[0].clientX - touchStartX.current;
          if (Math.abs(delta) > 50) {
            const total = detailFolder.items.length;
            setLightboxIdx((lightboxIdx + (delta < 0 ? 1 : -1) + total) % total);
          }
        }}
      >
        {activeLightboxItem && detailFolder && lightboxIdx !== null && (
          <>
            <div className="lb-bar">
              <button
                type="button"
                onClick={() => handleDownloadItem(activeLightboxItem)}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 4v12m0 0-4.5-4.5M12 16l4.5-4.5M5 20h14" />
                </svg>
                Download
              </button>
              <button
                type="button"
                onClick={() => handleShareItem(activeLightboxItem, detailFolder)}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="18" cy="5" r="2.5" />
                  <circle cx="6" cy="12" r="2.5" />
                  <circle cx="18" cy="19" r="2.5" />
                  <path d="M8.2 13.1 15.8 17.9M15.8 6.1 8.2 10.9" />
                </svg>
                Share
              </button>
              <button type="button" onClick={() => setLightboxIdx(null)}>
                Tutup ✕
              </button>
            </div>
            <button
              type="button"
              className="pv"
              aria-label="Sebelumnya"
              onClick={() =>
                setLightboxIdx(
                  (lightboxIdx - 1 + detailFolder.items.length) % detailFolder.items.length
                )
              }
            >
              ←
            </button>
            <button
              type="button"
              className="nx"
              aria-label="Berikutnya"
              onClick={() => setLightboxIdx((lightboxIdx + 1) % detailFolder.items.length)}
            >
              →
            </button>
            <div>
              {activeLightboxItem.type === 'video' ? (
                <RizLightboxVideo
                  value={activeLightboxItem.media}
                  poster={activeLightboxItem.thumb}
                />
              ) : (
                <RizLightboxImg
                  media={activeLightboxItem.media}
                  thumb={activeLightboxItem.thumb}
                  alt={activeLightboxItem.cap || ''}
                />
              )}
            </div>
            <div className="cp">
              {`${lightboxIdx + 1} / ${detailFolder.items.length}${
                activeLightboxItem.cap ? ` — ${activeLightboxItem.cap}` : ''
              }`}
            </div>
          </>
        )}
      </div>

      {pubCtx && (
        <div
          className="riz-cm"
          role="menu"
          style={{
            left: Math.max(
              8,
              Math.min(pubCtx.x, (typeof window !== 'undefined' ? window.innerWidth : 1000) - 240)
            ),
            top: Math.max(
              8,
              Math.min(pubCtx.y, (typeof window !== 'undefined' ? window.innerHeight : 800) - 180)
            ),
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {pubCtx.kind === 'item' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setLightboxIdx(pubCtx.index);
                  setPubCtx(null);
                }}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z" />
                  <circle cx="12" cy="12" r="2.8" />
                </svg>
                Lihat Foto / Video (View)
              </button>
              <button
                type="button"
                onClick={() => {
                  handleDownloadItem(pubCtx.item);
                  setPubCtx(null);
                }}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 4v12m0 0-4.5-4.5M12 16l4.5-4.5M5 20h14" />
                </svg>
                Download File Asli
              </button>
              <hr />
              <button
                type="button"
                onClick={() => {
                  handleShareItem(pubCtx.item, pubCtx.folder);
                  setPubCtx(null);
                }}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="18" cy="5" r="2.5" />
                  <circle cx="6" cy="12" r="2.5" />
                  <circle cx="18" cy="19" r="2.5" />
                  <path d="M8.2 13.1 15.8 17.9M15.8 6.1 8.2 10.9" />
                </svg>
                Share Link Foto
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  onNavigate(`/rizgraphy/${pubCtx.folder.slug}`, { preserveScroll: true });
                  setPubCtx(null);
                }}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
                </svg>
                Buka Project
              </button>
              <button
                type="button"
                onClick={() => {
                  handleDownloadFolderZip(pubCtx.folder);
                  setPubCtx(null);
                }}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 4v12m0 0-4.5-4.5M12 16l4.5-4.5M5 20h14" />
                </svg>
                Download Semua (.ZIP)
              </button>
              <hr />
              <button
                type="button"
                onClick={() => {
                  handleShareFolder(pubCtx.folder);
                  setPubCtx(null);
                }}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="18" cy="5" r="2.5" />
                  <circle cx="6" cy="12" r="2.5" />
                  <circle cx="18" cy="19" r="2.5" />
                  <path d="M8.2 13.1 15.8 17.9M15.8 6.1 8.2 10.9" />
                </svg>
                Share Link Project
              </button>
            </>
          )}
        </div>
      )}

      <div className="wipe" ref={wipeRef} />
      <div className={`ts${toastVisible ? ' on' : ''}`} role="status">
        {toastMsg}
      </div>
    </div>
  );
}
