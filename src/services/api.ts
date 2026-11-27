// ====================================================================
// CENTRALIZED FRONTEND API SERVICE
// Connects exclusively to the external PHP production REST API
// Handles timeouts, network errors, authorization codes, and validations.
// ====================================================================

export const API_BASE_URL = import.meta.env.VITE_PORTFOLIO_API_URL || 'https://api-portofolio.mkverse.my.id';

export interface APIErrorDetails {
  message: string;
  type: 'validation' | 'authentication' | 'authorization' | 'network' | 'server' | 'timeout' | 'invalid-json' | 'empty' | 'unknown';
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

interface RequestOptions extends RequestInit {
  timeout?: number;
  skipAuth?: boolean;
}

const DEFAULT_TIMEOUT = 15000; // 15 seconds

/**
 * Securely retrieves the token from localStorage
 */
export function getStoredToken(): string | null {
  return localStorage.getItem('admin_session_token');
}

/**
 * Securely saves the admin session token
 */
export function setStoredToken(token: string): void {
  localStorage.setItem('admin_session_token', token);
}

/**
 * Clears the stored admin session token
 */
export function clearStoredToken(): void {
  localStorage.removeItem('admin_session_token');
}

/**
 * Performs the low-level fetch request with timeout, abort capabilities, and advanced error handling
 */
async function request(endpoint: string, options: RequestOptions = {}): Promise<any> {
  const { timeout = DEFAULT_TIMEOUT, skipAuth = false, ...fetchOptions } = options;

  // Build final URL
  const url = endpoint.startsWith('http') ? endpoint : `${API_BASE_URL}${endpoint}`;

  // Build headers
  const headers = new Headers(fetchOptions.headers || {});
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }

  // Include credentials for sessions/HttpOnly cookies
  fetchOptions.credentials = 'include';

  // Attach token if present and not skipped
  if (!skipAuth) {
    const token = getStoredToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  // Set Content-Type automatically if not uploading files (multipart/form-data browser handles bounds)
  const isMultipart = fetchOptions.body instanceof FormData;
  if (!isMultipart && !headers.has('Content-Type') && fetchOptions.body) {
    headers.set('Content-Type', 'application/json');
  }

  fetchOptions.headers = headers;

  // Setup timeout abort controller
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, timeout);

  fetchOptions.signal = controller.signal;

  try {
    const response = await fetch(url, fetchOptions);
    clearTimeout(timeoutId);

    // Read response text to handle invalid JSON response or status codes
    const responseText = await response.text();
    
    let parsedData: any = null;
    try {
      if (responseText.trim()) {
        parsedData = JSON.parse(responseText);
      }
    } catch (jsonErr) {
      // Handles invalid JSON response (e.g. server returning PHP warnings/errors in HTML)
      if (response.status >= 500) {
        throw new APIError({
          message: 'Server mengalami kendala internal dan tidak mengembalikan format JSON yang valid.',
          type: 'server',
          statusCode: response.status
        });
      }
      throw new APIError({
        message: 'Gagal membaca format response dari server (Invalid JSON).',
        type: 'invalid-json',
        statusCode: response.status
      });
    }

    // Handle standard HTTP error codes
    if (!response.ok) {
      const serverMessage = parsedData?.message || `Terjadi kesalahan (HTTP ${response.status})`;
      const serverErrors = parsedData?.errors || [];

      if (response.status === 401) {
        throw new APIError({
          message: 'Sesi masuk Anda telah berakhir atau belum terautentikasi (Unauthorized). Silakan masuk kembali.',
          type: 'authentication',
          statusCode: 401
        });
      }

      if (response.status === 403) {
        throw new APIError({
          message: 'Anda tidak memiliki hak akses untuk melakukan aksi ini (Forbidden).',
          type: 'authorization',
          statusCode: 403
        });
      }

      if (response.status === 422) {
        throw new APIError({
          message: serverMessage || 'Validasi data gagal. Harap periksa kembali isian form Anda.',
          type: 'validation',
          statusCode: 422,
          errors: serverErrors
        });
      }

      if (response.status >= 500) {
        throw new APIError({
          message: serverMessage || 'Server sedang mengalami kendala teknis (Internal Server Error).',
          type: 'server',
          statusCode: response.status
        });
      }

      throw new APIError({
        message: serverMessage,
        type: 'unknown',
        statusCode: response.status,
        errors: serverErrors
      });
    }

    // Success responses (typically status 200, 201, 204)
    // Validate custom API response standard format
    const isSuccess = parsedData?.success !== false; // if success key is omitted or true, treat as success
    if (!isSuccess) {
      throw new APIError({
        message: parsedData?.message || 'Terjadi kesalahan sistem saat memproses permintaan.',
        type: 'unknown',
        statusCode: response.status,
        errors: parsedData?.errors || []
      });
    }

    // Check if data is empty/null where data is expected
    // Note: Some API endpoints might return empty arrays or empty objects on empty lists, which is fine.
    // If the entire payload is empty or returns null when we expected success, raise warning
    if (parsedData === null || (parsedData.success && parsedData.data === null)) {
      throw new APIError({
        message: 'Data kosong (Empty Data) diterima dari server.',
        type: 'empty',
        statusCode: response.status
      });
    }

    return parsedData;

  } catch (err: any) {
    clearTimeout(timeoutId);

    if (err instanceof APIError) {
      throw err;
    }

    // Abort controller timeout check
    if (err.name === 'AbortError') {
      throw new APIError({
        message: 'Koneksi ke server terputus karena melebihi batas waktu (Timeout). Harap periksa koneksi internet Anda.',
        type: 'timeout'
      });
    }

    // Network disconnection checks
    throw new APIError({
      message: 'Gagal terhubung dengan server backend. Periksa jaringan internet Anda atau pastikan server aktif.',
      type: 'network'
    });
  }
}

export const api = {
  get: (endpoint: string, options?: RequestOptions) => 
    request(endpoint, { ...options, method: 'GET' }),

  post: (endpoint: string, body?: any, options?: RequestOptions) => 
    request(endpoint, { 
      ...options, 
      method: 'POST', 
      body: body instanceof FormData ? body : JSON.stringify(body) 
    }),

  put: (endpoint: string, body?: any, options?: RequestOptions) => 
    request(endpoint, { 
      ...options, 
      method: 'PUT', 
      body: body instanceof FormData ? body : JSON.stringify(body) 
    }),

  patch: (endpoint: string, body?: any, options?: RequestOptions) => 
    request(endpoint, { 
      ...options, 
      method: 'PATCH', 
      body: body instanceof FormData ? body : JSON.stringify(body) 
    }),

  delete: (endpoint: string, options?: RequestOptions) => 
    request(endpoint, { ...options, method: 'DELETE' }),

  /**
   * Safe check for external api health check
   */
  async checkHealth(): Promise<{ success: boolean; database: boolean; message: string }> {
    try {
      const res = await this.get('/api/health', { timeout: 5000 });
      return {
        success: res.success,
        database: res.data?.database ?? false,
        message: res.message || 'API is healthy'
      };
    } catch (e: any) {
      return {
        success: false,
        database: false,
        message: e.message || 'Gagal terhubung ke API'
      };
    }
  }
};
