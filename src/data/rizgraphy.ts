import { api, resolveMediaUrl } from '../services/api';

export interface RizItem {
  id: string;
  type: 'image' | 'video';
  media: string;
  thumb: string;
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
  cover_ratio: RizCoverRatio;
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

export const RIZ_STORAGE_KEY = 'rizgraphy_data_v1';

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

const DEMO_ROWS: Array<[string, string, string, string]> = [
  [
    'Wedding Sinta & Raka',
    'Wedding',
    '2026-10-12',
    'Dokumentasi pernikahan: akad, resepsi, dan potret keluarga.',
  ],
  [
    'Prewedding Bukit Lawang',
    'Prewedding',
    '2026-09-02',
    'Sesi prewedding di tengah hutan dan sungai.',
  ],
  ['Wisuda Universitas', 'Event', '2026-08-21', 'Liputan wisuda dan potret wisudawan.'],
  [
    'Produk Kopi Senja',
    'Komersial',
    '2026-07-09',
    'Foto produk dan video promosi untuk kedai kopi.',
  ],
];

export const DEFAULT_RIZ_FOLDERS: RizFolder[] = DEMO_ROWS.map((a, i) => ({
  id: `d${i}`,
  parent: '',
  name: a[0],
  slug: `demo-${i}`,
  desc: a[3],
  cat: a[1],
  vis: 'public',
  date: a[2],
  cover: '',
  cover_ratio: '1/1.02',
  items: [],
}));

export const DEFAULT_RIZ_CATEGORIES: RizCategory[] = [
  { id: 'cat-wedding', name: 'Wedding', slug: 'wedding', folder_count: 1 },
  { id: 'cat-prewedding', name: 'Prewedding', slug: 'prewedding', folder_count: 1 },
  { id: 'cat-event', name: 'Event', slug: 'event', folder_count: 1 },
  { id: 'cat-komersial', name: 'Komersial', slug: 'komersial', folder_count: 1 },
];

export const DEFAULT_RIZ_DATA: RizData = {
  site: { ...DEFAULT_RIZ_SITE },
  folders: DEFAULT_RIZ_FOLDERS,
  categories: DEFAULT_RIZ_CATEGORIES,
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

  // Fallback when legacy storage lacks categories field: derive from folders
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
  const payload = raw?.data ?? raw;
  const siteRaw = payload?.site || {};
  const foldersRaw = Array.isArray(payload?.folders) ? payload.folders : DEFAULT_RIZ_FOLDERS;

  const folders: RizFolder[] = foldersRaw.map((f: any, idx: number) => ({
    id: String(f?.id ?? `f-${idx}`),
    parent: String(f?.parent ?? ''),
    name: String(f?.name ?? 'Tanpa Nama'),
    slug: String(f?.slug ?? `project-${idx}`),
    desc: String(f?.desc ?? ''),
    cat: String(f?.cat ?? ''),
    vis: f?.vis === 'private' || f?.vis === 'link' ? f.vis : 'public',
    date: String(f?.date ?? ''),
    cover: String(f?.cover ?? ''),
    cover_ratio: normalizeCoverRatio(f?.cover_ratio || f?.ratio),
    items: Array.isArray(f?.items)
      ? f.items.map((it: any, iIdx: number) => ({
          id: String(it?.id ?? `it-${idx}-${iIdx}`),
          type: it?.type === 'video' ? 'video' : 'image',
          media: String(it?.media ?? ''),
          thumb: String(it?.thumb ?? ''),
          name: String(it?.name ?? 'Media'),
          cap: String(it?.cap ?? ''),
          size: Number(it?.size ?? 0),
          at: Number(it?.at ?? Date.now()),
        }))
      : [],
  }));

  const categories = normalizeRizCategories(
    payload?.categories ?? raw?.categories,
    folders
  );

  return {
    site: {
      ...DEFAULT_RIZ_SITE,
      ...siteRaw,
    },
    folders,
    categories,
  };
}

export function loadLocalRizData(): RizData {
  try {
    const raw = localStorage.getItem(RIZ_STORAGE_KEY);
    if (raw) {
      return normalizeRizData(JSON.parse(raw));
    }
  } catch {
    // Ignore storage errors
  }
  const globalData = (window as unknown as { RIZ_DATA?: unknown }).RIZ_DATA;
  if (globalData) {
    return normalizeRizData(globalData);
  }
  return structuredClone(DEFAULT_RIZ_DATA);
}

export function saveLocalRizData(data: RizData): void {
  try {
    localStorage.setItem(RIZ_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchRizData(): Promise<RizData> {
  const local = loadLocalRizData();
  let nextData = local;

  const [siteResult, catResult] = await Promise.allSettled([
    api.getRizgraphy(),
    api.getRizgraphyCategories(),
  ]);

  if (siteResult.status === 'fulfilled') {
    const res = siteResult.value;
    const candidate = res?.data ?? res;
    if (candidate && (candidate.site || Array.isArray(candidate.folders))) {
      nextData = normalizeRizData(candidate);
    }
  }

  if (catResult.status === 'fulfilled') {
    const catRes = catResult.value;
    const rawCatList = Array.isArray(catRes)
      ? catRes
      : Array.isArray(catRes?.data)
        ? catRes.data
        : Array.isArray(catRes?.categories)
          ? catRes.categories
          : null;
    if (rawCatList) {
      nextData = {
        ...nextData,
        categories: normalizeRizCategories(rawCatList, nextData.folders),
      };
    }
  }

  if (siteResult.status === 'fulfilled' || catResult.status === 'fulfilled') {
    saveLocalRizData(nextData);
  }

  return nextData;
}

export async function persistRizData(data: RizData): Promise<void> {
  saveLocalRizData(data);
  try {
    await api.saveRizgraphy(data);
  } catch {
    // Silent fallback when /api/rizgraphy/save is not active on backend yet
  }
}

// ---------- IndexedDB media storage (matches rizgraphy_media v1) ----------
function openRizDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('rizgraphy_media', 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains('f')) {
        req.result.createObjectStore('f');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbPutMedia(id: string, blob: Blob, name: string): Promise<void> {
  const db = await openRizDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('f', 'readwrite');
    tx.objectStore('f').put({ blob, name, type: blob.type }, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function idbGetMedia(id: string): Promise<{ blob: Blob; name?: string } | null> {
  try {
    const db = await openRizDb();
    return await new Promise((resolve) => {
      const req = db.transaction('f').objectStore('f').get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function idbDeleteMedia(ref?: string): Promise<void> {
  if (!ref || !ref.startsWith('idb:')) return;
  try {
    const db = await openRizDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction('f', 'readwrite');
      tx.objectStore('f').delete(ref.slice(4));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore delete errors
  }
}

const blobUrlCache = new Map<string, Promise<string>>();

export function resolveRizMediaUrl(value?: string): Promise<string> {
  if (!value) return Promise.resolve('');
  if (!value.startsWith('idb:')) {
    return Promise.resolve(resolveMediaUrl(value) || value);
  }
  const existing = blobUrlCache.get(value);
  if (existing) return existing;

  const promise = idbGetMedia(value.slice(4)).then((entry) =>
    entry?.blob ? URL.createObjectURL(entry.blob) : ''
  );
  blobUrlCache.set(value, promise);
  return promise;
}

export async function resizeImageBlob(file: File, maxDim: number, quality: number): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) =>
      canvas.toBlob((b) => res(b), 'image/webp', quality)
    );
    return blob || file;
  } catch {
    return file;
  }
}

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

export function getFolderCover(folders: RizFolder[], folder: RizFolder): string {
  const chosen = folder.items.find((i) => i.id === folder.cover) || folder.items[0];
  if (chosen) return chosen.thumb || (chosen.type === 'image' ? chosen.media : '');
  for (const kid of getRizKids(folders, folder.id)) {
    const c = getFolderCover(folders, kid);
    if (c) return c;
  }
  return '';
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
