import { API_BASE, api, resolveMediaUrl } from '../services/api';

export interface RizItem {
  id: string;
  type: 'image' | 'video';
  media: string;
  thumb: string;
  width?: number;
  height?: number;
  name: string;
  cap: string;
  size: number;
  at: number;
}

export type RizCoverRatio = '1/1.02' | '1/1' | '4/5' | '3/4' | '16/10';

export const RIZ_COVER_RATIO_OPTIONS: Array<{ value: RizCoverRatio; label: string }> = [
  { value: '1/1.02', label: '1/1.02 — Kotak Editorial Default (Rizgraphy)' },
  { value: '1/1', label: '1/1 — Persegi (1:1)' },
  { value: '4/5', label: '4/5 — Potret (4:5)' },
  { value: '3/4', label: '3/4 — Klasik Potret (3:4)' },
  { value: '16/10', label: '16/10 — Lanskap Lebar (16:10)' },
];

export function normalizeCoverRatio(raw?: string | null): RizCoverRatio {
  const val = String(raw ?? '').replace(/\s+/g, '');
  if (val === '1/1' || val === '4/5' || val === '3/4' || val === '16/10' || val === '1/1.02') {
    return val;
  }
  return '1/1.02';
}

export interface RizCoverTransform {
  zoom: number;
  x: number;
  y: number;
}

export const DEFAULT_COVER_TRANSFORM: RizCoverTransform = { zoom: 1, x: 0, y: 0 };

export function normalizeCoverTransform(raw: any): RizCoverTransform {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_COVER_TRANSFORM };
  const zoom = Number(raw.zoom);
  const x = Number(raw.x);
  const y = Number(raw.y);
  return {
    zoom: Number.isFinite(zoom) ? Math.min(3, Math.max(1, zoom)) : 1,
    x: Number.isFinite(x) ? Math.min(50, Math.max(-50, x)) : 0,
    y: Number.isFinite(y) ? Math.min(50, Math.max(-50, y)) : 0,
  };
}

export function parseCoverRatioNumber(ratio: RizCoverRatio): number {
  const [wStr, hStr] = String(ratio || '1/1.02').split('/');
  const w = Number(wStr);
  const h = Number(hStr);
  if (w > 0 && h > 0) return w / h;
  return 1 / 1.02;
}

export interface RizFolder {
  id: string;
  parent: string;
  name: string;
  slug: string;
  desc: string;
  cat: string;
  vis: 'public' | 'link' | 'private';
  date: string;
  cover: string;
  cover_url: string;
  cover_ratio: RizCoverRatio;
  cover_transform?: RizCoverTransform;
  items: RizItem[];
}

export interface RizCategory {
  id: string;
  name: string;
  slug: string;
  folder_count?: number;
}

export interface RizSiteConfig {
  tagline: string;
  lead: string;
  about: string;
  portfolioUrl: string;
  publicUrl: string;
  email: string;
  phone: string;
  hero: string;
}

export interface RizData {
  site: RizSiteConfig;
  folders: RizFolder[];
  categories: RizCategory[];
}

export const DEFAULT_RIZ_SITE: RizSiteConfig = {
  tagline: 'Arsip foto & video',
  lead: 'Kumpulan project foto dan video, tersusun rapi per kegiatan dan bisa dibagikan.',
  about:
    'RIZGRAPHY adalah arsip visual: foto dan video dari tiap kegiatan, dikelompokkan per project agar mudah dilihat dan dibagikan.',
  portfolioUrl: '/',
  publicUrl: '/rizgraphy',
  email: 'halo@rizgraphy.com',
  phone: '+62 812-0000-0000',
  hero: '',
};

export const EMPTY_RIZ_DATA: RizData = {
  site: { ...DEFAULT_RIZ_SITE },
  folders: [],
  categories: [],
};

export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export function slugifyRiz(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function isUrlLike(value?: unknown): boolean {
  if (typeof value !== 'string') return false;
  const v = value.trim();
  return v.startsWith('http://') || v.startsWith('https://') || v.startsWith('/') || v.includes('uploads/');
}

export function normalizeRizCategories(
  rawCategories: any,
  folders: RizFolder[] = []
): RizCategory[] {
  const countFolders = (catName: string) => {
    const key = catName.trim().toLowerCase();
    return folders.filter((f) => f.cat.trim().toLowerCase() === key).length;
  };

  if (Array.isArray(rawCategories)) {
    const seen = new Set<string>();
    const list: RizCategory[] = [];
    rawCategories.forEach((c: any, idx: number) => {
      const name = String(typeof c === 'string' ? c : c?.name ?? '').trim();
      if (!name) return;
      const key = name.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      list.push({
        id: String(typeof c === 'object' && c?.id != null ? c.id : `cat-${idx}-${slugifyRiz(name)}`),
        name,
        slug: String(typeof c === 'object' && c?.slug ? c.slug : slugifyRiz(name)),
        folder_count:
          typeof c === 'object' && c?.folder_count !== undefined
            ? Number(c.folder_count)
            : countFolders(name),
      });
    });
    return list;
  }

  // When endpoint omits categories array, derive cleanly from actual DB folders (never mock/demo)
  const derived: RizCategory[] = [];
  const seen = new Set<string>();
  folders.forEach((f, idx) => {
    const name = f.cat.trim();
    if (!name) return;
    const key = name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    derived.push({
      id: `cat-${idx}-${slugifyRiz(name)}`,
      name,
      slug: slugifyRiz(name),
      folder_count: countFolders(name),
    });
  });
  return derived;
}

export function normalizeRizData(raw: any): RizData {
  const payload = raw?.data ?? raw ?? {};
  const siteRaw = payload?.site || {};
  const foldersRaw = Array.isArray(payload?.folders) ? payload.folders : [];

  const folders: RizFolder[] = foldersRaw.map((f: any, idx: number) => {
    const rawParent = f?.parent ?? f?.parent_id;
    const parent =
      rawParent === null || rawParent === undefined || rawParent === 0 || rawParent === '0'
        ? ''
        : String(rawParent);

    const rawCover = String(f?.cover ?? f?.cover_item_id ?? '');
    const explicitCoverUrl = f?.cover_url || (isUrlLike(f?.cover) ? f.cover : '');

    const items: RizItem[] = Array.isArray(f?.items)
      ? f.items.map((it: any, iIdx: number) => {
          const mediaRaw = it?.media ?? it?.media_url ?? it?.url ?? '';
          const thumbRaw = it?.thumb ?? it?.thumb_url ?? '';
          const isVid =
            it?.type === 'video' || String(it?.mime_type ?? '').toLowerCase().startsWith('video/');
          const parsedAt =
            typeof it?.at === 'number'
              ? it.at
              : Number(it?.at) || (it?.created_at ? Date.parse(String(it.created_at)) || Date.now() : Date.now());

          const parsedWidth = Number(it?.width ?? it?.w ?? 0);
          const parsedHeight = Number(it?.height ?? it?.h ?? 0);

          return {
            id: String(it?.id ?? `it-${idx}-${iIdx}`),
            type: isVid ? 'video' : 'image',
            media: resolveMediaUrl(mediaRaw),
            thumb: resolveMediaUrl(thumbRaw),
            ...(Number.isFinite(parsedWidth) && parsedWidth > 0 && Number.isFinite(parsedHeight) && parsedHeight > 0
              ? { width: parsedWidth, height: parsedHeight }
              : {}),
            name: String(it?.name ?? it?.original_name ?? 'Media'),
            cap: String(it?.cap ?? it?.caption ?? ''),
            size: Number(it?.size ?? 0),
            at: parsedAt,
          };
        })
      : [];

    return {
      id: String(f?.id ?? `f-${idx}`),
      parent,
      name: String(f?.name ?? 'Tanpa Nama'),
      slug: String(f?.slug ?? `project-${idx}`),
      desc: String(f?.desc ?? f?.description ?? ''),
      cat: String(f?.cat ?? f?.category ?? f?.category_name ?? ''),
      vis: f?.vis === 'private' || f?.vis === 'link' ? f.vis : 'public',
      date: String(f?.date ?? ''),
      cover: rawCover,
      cover_url: resolveMediaUrl(explicitCoverUrl),
      cover_ratio: normalizeCoverRatio(f?.cover_ratio || f?.ratio),
      cover_transform: f?.cover_transform ? normalizeCoverTransform(f.cover_transform) : undefined,
      items,
    };
  });

  const categories = normalizeRizCategories(payload?.categories ?? raw?.categories, folders);

  return {
    site: {
      tagline: String(siteRaw?.tagline ?? DEFAULT_RIZ_SITE.tagline),
      lead: String(siteRaw?.lead ?? DEFAULT_RIZ_SITE.lead),
      about: String(siteRaw?.about ?? DEFAULT_RIZ_SITE.about),
      portfolioUrl: String(siteRaw?.portfolioUrl ?? siteRaw?.portfolio_url ?? DEFAULT_RIZ_SITE.portfolioUrl),
      publicUrl: String(siteRaw?.publicUrl ?? siteRaw?.public_url ?? DEFAULT_RIZ_SITE.publicUrl),
      email: String(siteRaw?.email ?? DEFAULT_RIZ_SITE.email),
      phone: String(siteRaw?.phone ?? DEFAULT_RIZ_SITE.phone),
      hero: resolveMediaUrl(siteRaw?.hero ?? siteRaw?.hero_url ?? ''),
    },
    folders,
    categories,
  };
}

function extractCategoriesArray(catRes: any): any[] | null {
  if (Array.isArray(catRes)) return catRes;
  if (Array.isArray(catRes?.data)) return catRes.data;
  if (Array.isArray(catRes?.categories)) return catRes.categories;
  return null;
}

export async function fetchRizPublicData(): Promise<RizData> {
  const [readResult, catResult] = await Promise.allSettled([
    api.getRizgraphyPublic(),
    fetch(`${API_BASE}/api/rizgraphy/category?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    }).then(async (r) => (r.ok ? r.json() : null)),
  ]);

  if (readResult.status !== 'fulfilled') {
    throw readResult.reason;
  }

  let nextData = normalizeRizData(readResult.value);

  if (catResult.status === 'fulfilled' && catResult.value) {
    const rawCatList = extractCategoriesArray(catResult.value);
    if (rawCatList) {
      nextData = {
        ...nextData,
        categories: normalizeRizCategories(rawCatList, nextData.folders),
      };
    }
  }

  return nextData;
}

export async function fetchRizAdminData(): Promise<RizData> {
  const [readResult, catResult] = await Promise.allSettled([
    api.getRizgraphy(false),
    api.getRizgraphyCategories(false),
  ]);

  if (readResult.status !== 'fulfilled') {
    throw readResult.reason;
  }

  let nextData = normalizeRizData(readResult.value);

  if (catResult.status === 'fulfilled' && catResult.value) {
    const rawCatList = extractCategoriesArray(catResult.value);
    if (rawCatList) {
      nextData = {
        ...nextData,
        categories: normalizeRizCategories(rawCatList, nextData.folders),
      };
    }
  }

  return nextData;
}

export function getRizItemDownloadUrl(itemId: string | number): string {
  return `${API_BASE}/api/rizgraphy/download?item_id=${encodeURIComponent(String(itemId))}`;
}

export function getRizFolderZipDownloadUrl(folderId: string | number): string {
  return `${API_BASE}/api/rizgraphy/download?folder_id=${encodeURIComponent(String(folderId))}`;
}

export function triggerDownload(url: string, fallbackFilename = 'download'): void {
  if (!url || typeof document === 'undefined') return;
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.left = '-9999px';
  iframe.style.top = '-9999px';
  iframe.style.width = '1px';
  iframe.style.height = '1px';
  iframe.style.opacity = '0';
  iframe.style.border = '0';
  iframe.style.pointerEvents = 'none';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.title = fallbackFilename;
  iframe.src = url;
  document.body.appendChild(iframe);
  window.setTimeout(() => {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }, 60000);
}

export const triggerRizDownload = triggerDownload;

export function extractVideoThumb(file: File): Promise<Blob | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    const objUrl = URL.createObjectURL(file);
    let settled = false;
    const finish = (blob: Blob | null) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(objUrl);
      resolve(blob);
    };

    const timer = setTimeout(() => finish(null), 9000);
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';

    video.onloadeddata = () => {
      video.currentTime = Math.min(1, (video.duration || 2) / 3);
    };

    video.onseeked = () => {
      clearTimeout(timer);
      const scale = Math.min(1, 800 / Math.max(video.videoWidth || 1, video.videoHeight || 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        finish(null);
        return;
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((b) => finish(b), 'image/webp', 0.8);
    };

    video.onerror = () => {
      clearTimeout(timer);
      finish(null);
    };

    video.src = objUrl;
  });
}

// ---------- Tree helpers ----------
export function getRizKids(folders: RizFolder[], parentId: string): RizFolder[] {
  return folders.filter((f) => f.parent === parentId);
}

export function getRizTree(folders: RizFolder[], folder: RizFolder): RizFolder[] {
  return [folder, ...getRizKids(folders, folder.id).flatMap((k) => getRizTree(folders, k))];
}

export function getFolderFirstItemCover(folders: RizFolder[], folder: RizFolder): string {
  const first = folder.items[0];
  if (first) {
    return resolveMediaUrl(first.thumb || (first.type === 'image' ? first.media : ''));
  }
  for (const kid of getRizKids(folders, folder.id)) {
    const c = getFolderFirstItemCover(folders, kid);
    if (c) return c;
  }
  return '';
}

export function getFolderCover(folders: RizFolder[], folder: RizFolder): string {
  if (folder.cover_url) return resolveMediaUrl(folder.cover_url);
  if (isUrlLike(folder.cover)) return resolveMediaUrl(folder.cover);

  const chosen = folder.items.find((i) => i.id === folder.cover) || folder.items[0];
  if (chosen) {
    return resolveMediaUrl(chosen.thumb || (chosen.type === 'image' ? chosen.media : ''));
  }

  for (const kid of getRizKids(folders, folder.id)) {
    const c = getFolderCover(folders, kid);
    if (c) return c;
  }
  return '';
}

async function loadImageForCanvas(source: File | string): Promise<{ img: HTMLImageElement; cleanup: () => void }> {
  if (source instanceof File) {
    const objUrl = URL.createObjectURL(source);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Gagal membaca file gambar sampul.'));
        el.src = objUrl;
      });
      return { img, cleanup: () => URL.revokeObjectURL(objUrl) };
    } catch (err) {
      URL.revokeObjectURL(objUrl);
      throw err;
    }
  }

  const url = String(source);
  if (url.startsWith('blob:') || url.startsWith('data:')) {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal memuat gambar pratinjau sampul.'));
      el.src = url;
    });
    return { img, cleanup: () => {} };
  }

  // Try CORS fetch first so canvas export is never tainted by non-CORS cached <img>
  try {
    const res = await fetch(url, { mode: 'cors', cache: 'no-store' });
    if (res.ok) {
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Gagal membaca gambar sampul dari server.'));
          el.src = objUrl;
        });
        return { img, cleanup: () => URL.revokeObjectURL(objUrl) };
      } catch (err) {
        URL.revokeObjectURL(objUrl);
        throw err;
      }
    }
  } catch {
    // Fallback to crossOrigin anonymous with cache-busting query
  }

  const sep = url.includes('?') ? '&' : '?';
  const corsUrl = `${url}${sep}riz_crop=${Date.now()}`;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () =>
      reject(new Error('Gambar sampul server tidak mengizinkan crop lintas domain. Unggah foto langsung dari perangkat untuk crop.'));
    el.src = corsUrl;
  });
  return { img, cleanup: () => {} };
}

export async function renderCroppedCoverBlob(
  source: File | string,
  ratio: RizCoverRatio,
  transform: RizCoverTransform,
  maxSize = 1000
): Promise<Blob> {
  const { img, cleanup } = await loadImageForCanvas(source);
  try {
    const targetRatio = parseCoverRatioNumber(ratio);
    const canvasW = targetRatio >= 1 ? maxSize : Math.max(1, Math.round(maxSize * targetRatio));
    const canvasH = targetRatio >= 1 ? Math.max(1, Math.round(maxSize / targetRatio)) : maxSize;

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D tidak didukung di browser ini.');

    ctx.fillStyle = '#d4c7c2';
    ctx.fillRect(0, 0, canvasW, canvasH);

    const natW = img.naturalWidth || img.width || 1;
    const natH = img.naturalHeight || img.height || 1;
    const imgRatio = natW / natH;

    let drawW = canvasW;
    let drawH = canvasH;
    if (imgRatio > targetRatio) {
      drawH = canvasH;
      drawW = canvasH * imgRatio;
    } else {
      drawW = canvasW;
      drawH = canvasW / imgRatio;
    }

    const norm = normalizeCoverTransform(transform);
    ctx.save();
    ctx.translate(
      canvasW / 2 + (norm.x / 100) * canvasW,
      canvasH / 2 + (norm.y / 100) * canvasH
    );
    ctx.scale(norm.zoom, norm.zoom);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    const webpBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/webp', 0.9)
    );
    if (webpBlob) return webpBlob;

    const fallbackBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
    );
    if (fallbackBlob) return fallbackBlob;
    throw new Error('Gagal merender hasil crop gambar sampul.');
  } finally {
    cleanup();
  }
}

export function getFolderMediaCount(folders: RizFolder[], folder: RizFolder): { photos: number; videos: number } {
  let photos = 0;
  let videos = 0;
  getRizTree(folders, folder).forEach((x) => {
    x.items.forEach((i) => {
      if (i.type === 'video') videos += 1;
      else photos += 1;
    });
  });
  return { photos, videos };
}

export function formatFolderCount(folders: RizFolder[], folder: RizFolder, withZero = false): string {
  const { photos, videos } = getFolderMediaCount(folders, folder);
  if (withZero) return `${photos} foto · ${videos} video`;
  return [photos ? `${photos} foto` : '', videos ? `${videos} video` : ''].filter(Boolean).join(' · ');
}

// ---------- Zero-compression ZIP exporter ----------
const CRC_TABLE = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(data: Uint8Array): number {
  let c = ~0;
  for (let i = 0; i < data.length; i++) {
    c = CRC_TABLE[(c ^ data[i]) & 255] ^ (c >>> 8);
  }
  return ~c >>> 0;
}

export function buildZipBlob(files: Array<{ name: string; data: Uint8Array }>): Blob {
  const encoder = new TextEncoder();
  const localParts: BlobPart[] = [];
  const centralParts: BlobPart[] = [];
  let offset = 0;

  files.forEach((f) => {
    const nameBytes = encoder.encode(f.name);
    const crcVal = crc32(f.data);
    const size = f.data.length;

    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0, 0x04034b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(6, 0x800, true);
    header.setUint16(12, 0x21, true);
    header.setUint32(14, crcVal, true);
    header.setUint32(18, size, true);
    header.setUint32(22, size, true);
    header.setUint16(26, nameBytes.length, true);
    localParts.push(header.buffer, nameBytes, f.data as unknown as ArrayBuffer);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(8, 0x800, true);
    central.setUint16(14, 0x21, true);
    central.setUint32(16, crcVal, true);
    central.setUint32(20, size, true);
    central.setUint32(24, size, true);
    central.setUint16(28, nameBytes.length, true);
    central.setUint32(42, offset, true);
    centralParts.push(central.buffer, nameBytes);

    offset += 30 + nameBytes.length + size;
  });

  const centralSize = centralParts.reduce((acc, part) => acc + (part as ArrayBuffer | Uint8Array).byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);

  return new Blob([...localParts, ...centralParts, end.buffer], { type: 'application/zip' });
}
