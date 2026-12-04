import { ProcessItem, SiteData, SocialItem, WorkItem } from '../types';

export const API_BASE =
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_PORTFOLIO_API_URL ||
  'https://api-portofolio.mkverse.my.id';

const TOKEN_STORAGE_KEY = 'admin_bearer_token';
const DEFAULT_TIMEOUT = 20000;
export const MAX_UPLOAD_SIZE = 5000 * 1024 * 1024; // 5000 MB (~5 GB)
export const CHUNK_SIZE = 1.5 * 1024 * 1024; // 1.5 MB per chunk (di bawah batas upload_max_filesize 2M cPanel)

let memoryToken: string | null = null;

export interface APIErrorDetails {
  message: string;
  type:
    | 'validation'
    | 'authentication'
    | 'authorization'
    | 'not-found'
    | 'network'
    | 'server'
    | 'timeout'
    | 'invalid-json'
    | 'unknown';
  statusCode?: number;
  errors?: any[];
}

export class APIError extends Error {
  public details: APIErrorDetails;

  constructor(details: APIErrorDetails) {
    super(details.message);
    this.name = 'APIError';
    this.details = details;
    Object.setPrototypeOf(this, APIError.prototype);
  }
}

export function getBearerToken(): string | null {
  if (typeof window !== 'undefined') {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlToken = params.get('token');
      if (urlToken && urlToken.trim()) {
        memoryToken = urlToken.trim();
        sessionStorage.setItem(TOKEN_STORAGE_KEY, memoryToken);
      }
    } catch {
      // Ignore URL parsing or storage errors
    }
  }
  if (memoryToken) return memoryToken;
  try {
    const stored =
      sessionStorage.getItem(TOKEN_STORAGE_KEY) || localStorage.getItem(TOKEN_STORAGE_KEY);
    if (stored) memoryToken = stored;
    return stored;
  } catch {
    return memoryToken;
  }
}

export function setBearerToken(token: string): void {
  memoryToken = token;
  try {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage quota / privacy mode errors; memoryToken still works
  }
  try {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function clearBearerToken(): void {
  memoryToken = null;
  try {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function resolveMediaUrl(url?: string | null): string {
  if (!url) return '';
  const trimmed = String(url).trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }
  if (trimmed.startsWith('/')) {
    return `${API_BASE}${trimmed}`;
  }
  return `${API_BASE}/${trimmed}`;
}

export function isSafeHref(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = String(url).trim();
  if (!trimmed || trimmed === '#') return true;
  if (trimmed.startsWith('#') || trimmed.startsWith('/')) return true;
  const lower = trimmed.toLowerCase();
  return (
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('mailto:') ||
    lower.startsWith('tel:')
  );
}

interface RequestOptions extends RequestInit {
  timeout?: number;
  skipAuth?: boolean;
}

async function request<T = any>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const { timeout = DEFAULT_TIMEOUT, skipAuth = false, ...fetchOptions } = options;
  const url = endpoint.startsWith('http') ? endpoint : `${API_BASE}${endpoint}`;

  const headers = new Headers(fetchOptions.headers || {});
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }

  if (!skipAuth) {
    const token = getBearerToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const isMultipart = fetchOptions.body instanceof FormData;
  if (!isMultipart && fetchOptions.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  fetchOptions.headers = headers;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);
  fetchOptions.signal = controller.signal;

  try {
    const response = await fetch(url, fetchOptions);
    clearTimeout(timeoutId);

    const responseText = await response.text();
    let parsed: any = null;
    if (responseText.trim()) {
      try {
        parsed = JSON.parse(responseText);
      } catch {
        if (response.status >= 500) {
          throw new APIError({
            message: 'Server mengalami gangguan internal (HTTP ' + response.status + ').',
            type: 'server',
            statusCode: response.status,
          });
        }
        throw new APIError({
          message: 'Format respons server tidak valid (bukan JSON).',
          type: 'invalid-json',
          statusCode: response.status,
        });
      }
    }

    if (!response.ok) {
      const msg = parsed?.message || `Terjadi kesalahan (HTTP ${response.status})`;
      const errs = Array.isArray(parsed?.errors) ? parsed.errors : [];

      if (response.status === 401) {
        if (!skipAuth) clearBearerToken();
        throw new APIError({
          message: parsed?.message || 'Sesi tidak valid atau telah berakhir.',
          type: 'authentication',
          statusCode: 401,
          errors: errs,
        });
      }
      if (response.status === 403) {
        throw new APIError({
          message: parsed?.message || 'Akses ditolak (Forbidden).',
          type: 'authorization',
          statusCode: 403,
          errors: errs,
        });
      }
      if (response.status === 404) {
        throw new APIError({
          message: parsed?.message || 'Endpoint atau data tidak ditemukan (404).',
          type: 'not-found',
          statusCode: 404,
          errors: errs,
        });
      }
      if (response.status === 422) {
        throw new APIError({
          message: msg,
          type: 'validation',
          statusCode: 422,
          errors: errs,
        });
      }
      if (response.status >= 500) {
        throw new APIError({
          message: msg,
          type: 'server',
          statusCode: response.status,
          errors: errs,
        });
      }

      throw new APIError({
        message: msg,
        type: 'unknown',
        statusCode: response.status,
        errors: errs,
      });
    }

    if (parsed && parsed.success === false) {
      throw new APIError({
        message: parsed.message || 'Permintaan gagal diproses oleh server.',
        type: 'unknown',
        statusCode: response.status,
        errors: Array.isArray(parsed.errors) ? parsed.errors : [],
      });
    }

    return parsed as T;
  } catch (err: any) {
    clearTimeout(timeoutId);
    if (err instanceof APIError) throw err;
    if (err?.name === 'AbortError') {
      throw new APIError({
        message: 'Waktu koneksi ke server habis (Timeout).',
        type: 'timeout',
      });
    }
    throw new APIError({
      message: 'Gagal terhubung ke server API backend.',
      type: 'network',
    });
  }
}

export interface UploadedMediaResult {
  id: number | string | null;
  url: string;
  name?: string;
  mime_type?: string;
  size?: number;
}

export const api = {
  get: <T = any>(endpoint: string, options?: RequestOptions) =>
    request<T>(endpoint, { ...options, method: 'GET' }),

  post: <T = any>(endpoint: string, body?: any, options?: RequestOptions) =>
    request<T>(endpoint, {
      ...options,
      method: 'POST',
      body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    }),

  put: <T = any>(endpoint: string, body?: any, options?: RequestOptions) =>
    request<T>(endpoint, {
      ...options,
      method: 'PUT',
      body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    }),

  patch: <T = any>(endpoint: string, body?: any, options?: RequestOptions) =>
    request<T>(endpoint, {
      ...options,
      method: 'PATCH',
      body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    }),

  delete: <T = any>(endpoint: string, options?: RequestOptions) =>
    request<T>(endpoint, { ...options, method: 'DELETE' }),

  // ---------- PUBLIC ----------
  async getSite() {
    return this.get<{ success: boolean; data: any }>('/api/site', { skipAuth: true, timeout: 12000 });
  },

  async getRizgraphyPublic() {
    const response = await fetch(`${API_BASE}/api/rizgraphy/read?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    const text = await response.text();
    let parsed: any = null;
    if (text.trim()) {
      parsed = JSON.parse(text);
    }
    if (!response.ok || parsed?.success === false) {
      throw new APIError({
        message: parsed?.message || `Gagal memuat data RIZGRAPHY (HTTP ${response.status})`,
        type: response.status >= 500 ? 'server' : 'unknown',
        statusCode: response.status,
      });
    }
    return parsed as { success?: boolean; data?: any; site?: any; folders?: any[]; categories?: any[] };
  },

  async getRizgraphy(skipAuth = false) {
    return this.get<{ success?: boolean; data?: any; site?: any; folders?: any[]; categories?: any[] }>(
      `/api/rizgraphy/read?t=${Date.now()}`,
      {
        cache: 'no-store',
        skipAuth,
        timeout: 15000,
      }
    );
  },

  async saveRizgraphy(payload: any) {
    return this.post<{ success?: boolean; data?: any; message?: string }>('/api/rizgraphy/save', payload, {
      timeout: 20000,
    });
  },

  async saveRizgraphySetting(payload: {
    tagline?: string;
    lead?: string;
    about?: string;
    portfolioUrl?: string;
    portfolio_url?: string;
    publicUrl?: string;
    public_url?: string;
    email?: string;
    phone?: string;
    hero?: string;
    hero_url?: string;
    hero_id?: string | number | null;
  }) {
    return this.post<{ success?: boolean; data?: any; message?: string }>(
      '/api/rizgraphy/setting',
      payload,
      { timeout: 15000 }
    );
  },

  async getRizgraphyCategories(skipAuth = false) {
    return this.get<{ success?: boolean; data?: any[]; categories?: any[] }>(
      `/api/rizgraphy/category?t=${Date.now()}`,
      {
        cache: 'no-store',
        skipAuth,
        timeout: 12000,
      }
    );
  },

  async mutateRizgraphyCategory(
    payload:
      | { action: 'create'; name: string }
      | { action: 'update'; id: string | number; name: string }
      | { action: 'delete'; id: string | number }
  ) {
    return this.post<{ success?: boolean; data?: any; categories?: any[]; message?: string }>(
      '/api/rizgraphy/category',
      payload,
      { timeout: 12000 }
    );
  },

  async createRizgraphyFolder(payload: {
    id?: string;
    parent?: string;
    name: string;
    slug: string;
    desc?: string;
    cat?: string;
    vis?: 'public' | 'link' | 'private';
    date?: string;
    cover?: string;
    cover_url?: string;
    cover_media_id?: number | string | null;
    cover_ratio?: string;
    cover_transform?: { zoom: number; x: number; y: number } | null;
  }) {
    return this.post<{ success?: boolean; data?: any; message?: string }>('/api/rizgraphy/create', payload, {
      timeout: 15000,
    });
  },

  async updateRizgraphy(payload: {
    target: 'folder' | 'item' | 'site';
    id?: string;
    ids?: string[];
    [key: string]: any;
  }) {
    return this.post<{ success?: boolean; data?: any; message?: string }>('/api/rizgraphy/update', payload, {
      timeout: 15000,
    });
  },

  async deleteRizgraphy(payload: {
    target: 'folder' | 'item' | 'items';
    id?: string;
    ids?: string[];
    folder_id?: string;
  }) {
    return this.post<{ success?: boolean; data?: any; message?: string }>('/api/rizgraphy/delete', payload, {
      timeout: 15000,
    });
  },

  async uploadRizgraphyItem(payload: {
    folder_id: number | string;
    media_id?: number | string | null;
    thumb_media_id?: number | null;
    name: string;
    cap?: string;
    id?: string;
    type?: 'image' | 'video';
    media?: string;
    thumb?: string;
    size?: number;
    at?: number;
  }) {
    return this.post<{ success?: boolean; data?: any; message?: string }>('/api/rizgraphy/upload', payload, {
      timeout: 15000,
    });
  },

  async trackRizgraphyShare(slug: string) {
    return this.post<{ success?: boolean; data?: any; message?: string }>(
      '/api/rizgraphy/share',
      { slug },
      { skipAuth: true, timeout: 10000 }
    );
  },

  async checkHealth(): Promise<{ success: boolean; database?: boolean; message: string; data?: any }> {
    try {
      const res = await this.get<any>('/api/health', { timeout: 7000 });
      return {
        success: Boolean(res?.success),
        database: res?.data?.database ?? res?.database ?? true,
        message: res?.message || 'Backend Connected',
        data: res?.data,
      };
    } catch (err: any) {
      return {
        success: false,
        database: false,
        message: err?.message || 'Backend Connection Error',
      };
    }
  },

  // ---------- AUTH ----------
  async login(username: string, password: string) {
    const res = await this.post<{ success: boolean; message?: string; data?: { token?: string; user?: any } }>(
      '/api/auth/login',
      { username, password },
      { skipAuth: true }
    );
    const token = res?.data?.token;
    if (res?.success && token) {
      setBearerToken(token);
    }
    return res;
  },

  async me() {
    return this.get<{ success: boolean; data?: any }>('/api/auth/me', { timeout: 8000 });
  },

  async logout() {
    try {
      await this.post('/api/auth/logout');
    } finally {
      clearBearerToken();
    }
  },

  async changePassword(old_password: string, new_password: string) {
    return this.post<{ success: boolean; message?: string }>('/api/auth/password', {
      old_password,
      new_password,
    });
  },

  // ---------- SETTINGS ----------
  async saveSettings(data: SiteData) {
    const payload = {
      name: data.name,
      colors: data.colors,
      hero: {
        ...data.hero,
        photo: data.hero.photo_url || data.hero.photo || '',
        photo_url: data.hero.photo_url || data.hero.photo || '',
        photo_id: data.hero.photo_id ?? null,
      },
      intro: data.intro,
      workTitle: data.workTitle,
      about: data.about,
      cv: {
        label: data.cv.label,
        file: data.cv.url || data.cv.file || '',
        url: data.cv.url || data.cv.file || '',
        media_id: data.cv.media_id ?? null,
      },
      contact: data.contact,
      credit: data.credit,
      bg: {
        ...data.bg,
        file: data.bg.url || data.bg.file || '',
        url: data.bg.url || data.bg.file || '',
      },
      secs: Object.fromEntries(
        Object.entries(data.secs).map(([k, bg]) => [
          k,
          {
            ...bg,
            file: bg.url || bg.file || '',
            url: bg.url || bg.file || '',
          },
        ])
      ),
    };
    return this.post<{ success: boolean; message?: string; data?: any }>('/api/settings', payload);
  },

  // ---------- WORKS ----------
  async getWorks() {
    return this.get<{ success: boolean; data: WorkItem[] }>('/api/works');
  },

  async createWork(work: WorkItem) {
    const coverMediaId = work.cover_media_id ?? work.cover_id ?? null;
    const videoMediaId = work.video_media_id ?? work.video_id ?? null;
    const payload = {
      title: work.title,
      desc: work.desc,
      long: work.long,
      cover: work.cover_url || work.cover || '',
      cover_url: work.cover_url || work.cover || '',
      cover_media_id: coverMediaId,
      cover_id: coverMediaId,
      video: work.video_url || work.video || '',
      video_url: work.video_url || work.video || '',
      video_media_id: videoMediaId,
      video_id: videoMediaId,
      site: work.site_url || work.site || '',
      site_url: work.site_url || work.site || '',
      link: work.link_url || work.link || '',
      link_url: work.link_url || work.link || '',
      linkLabel: work.link_label || work.linkLabel || 'Buka tautan',
      link_label: work.link_label || work.linkLabel || 'Buka tautan',
      color: work.color || '#23242c',
      ratio: work.ratio || '4/5',
      is_published: work.is_published !== false,
    };
    return this.post<{ success: boolean; data: any }>('/api/works', payload);
  },

  async updateWork(id: number | string, work: WorkItem) {
    const coverMediaId = work.cover_media_id ?? work.cover_id ?? null;
    const videoMediaId = work.video_media_id ?? work.video_id ?? null;
    const payload = {
      title: work.title,
      desc: work.desc,
      long: work.long,
      cover: work.cover_url || work.cover || '',
      cover_url: work.cover_url || work.cover || '',
      cover_media_id: coverMediaId,
      cover_id: coverMediaId,
      video: work.video_url || work.video || '',
      video_url: work.video_url || work.video || '',
      video_media_id: videoMediaId,
      video_id: videoMediaId,
      site: work.site_url || work.site || '',
      site_url: work.site_url || work.site || '',
      link: work.link_url || work.link || '',
      link_url: work.link_url || work.link || '',
      linkLabel: work.link_label || work.linkLabel || 'Buka tautan',
      link_label: work.link_label || work.linkLabel || 'Buka tautan',
      color: work.color || '#23242c',
      ratio: work.ratio || '4/5',
      is_published: work.is_published !== false,
    };
    return this.post<{ success: boolean; data: any }>(`/api/works/${id}`, payload);
  },

  async deleteWork(id: number | string) {
    return this.post<{ success: boolean; message?: string }>(`/api/works/${id}?_method=DELETE`);
  },

  async deleteMedia(id: number | string) {
    return this.post<{ success: boolean; message?: string }>(`/api/media/${id}?_method=DELETE`);
  },

  async reorderWorks(ids: Array<number | string>) {
    return this.post<{ success: boolean; message?: string }>('/api/works/reorder', { ids });
  },

  // ---------- PROCESS & SOCIALS ----------
  async saveProcess(items: ProcessItem[]) {
    const normalized = items.map((item) => ({
      id: item.id,
      title: item.title || item.t || '',
      t: item.title || item.t || '',
      description: item.description || item.d || '',
      d: item.description || item.d || '',
    }));
    return this.post<{ success: boolean; data?: any }>('/api/process', { items: normalized });
  },

  async saveSocials(items: SocialItem[]) {
    const normalized = items.map((item) => ({
      id: item.id,
      name: item.name || item.n || '',
      n: item.name || item.n || '',
      handle: item.handle || item.h || '',
      h: item.handle || item.h || '',
      url: item.url || item.u || '',
      u: item.url || item.u || '',
    }));
    return this.post<{ success: boolean; data?: any }>('/api/socials', { items: normalized });
  },

  // ---------- MEDIA UPLOAD (Direct <= 1.5MB, Chunked > 1.5MB hingga 5000MB) ----------
  async uploadMedia(file: File, onProgress?: (pct: number) => void): Promise<UploadedMediaResult> {
    if (file.size > MAX_UPLOAD_SIZE) {
      throw new APIError({
        message: 'Ukuran file melebihi batas maksimal 5000 MB (5 GB).',
        type: 'validation',
        statusCode: 413,
      });
    }

    if (file.size <= CHUNK_SIZE) {
      onProgress?.(10);
      const fd = new FormData();
      fd.append('file', file);
      const res = await this.post<{ success: boolean; data: any }>('/api/media', fd, { timeout: 120000 });
      onProgress?.(100);
      const payload = res?.data ?? res;
      return {
        id: payload?.id ?? null,
        url: payload?.url ?? '',
        name: payload?.name ?? payload?.original_name ?? file.name,
        mime_type: payload?.mime_type ?? file.type,
        size: payload?.size ?? file.size,
      };
    }

    // Chunked upload untuk file > 1.5 MB hingga 5000 MB
    const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
    const uploadId =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

    for (let i = 0; i < totalChunks; i++) {
      const start = i * CHUNK_SIZE;
      const end = Math.min(file.size, start + CHUNK_SIZE);
      const slice = file.slice(start, end);

      const fd = new FormData();
      fd.append('upload_id', uploadId);
      fd.append('chunk_index', String(i));
      fd.append('total_chunks', String(totalChunks));
      fd.append('original_name', file.name);
      fd.append('mime_type', file.type || 'application/octet-stream');
      fd.append('total_size', String(file.size));
      fd.append('chunk', slice, file.name);

      await this.post('/api/media/chunk', fd, { timeout: 120000 });
      const pct = Math.min(95, Math.max(1, Math.round(((i + 1) / totalChunks) * 95)));
      onProgress?.(pct);
    }

    const completeRes = await this.post<{ success: boolean; data: any }>(
      '/api/media/complete',
      {
        upload_id: uploadId,
        total_chunks: totalChunks,
        original_name: file.name,
        mime_type: file.type || 'application/octet-stream',
        total_size: file.size,
      },
      { timeout: 180000 }
    );

    onProgress?.(100);
    const payload = completeRes?.data ?? completeRes;
    return {
      id: payload?.id ?? null,
      url: payload?.url ?? '',
      name: payload?.name ?? payload?.original_name ?? file.name,
      mime_type: payload?.mime_type ?? file.type,
      size: payload?.size ?? file.size,
    };
  },
};
