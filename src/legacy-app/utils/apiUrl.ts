// @ts-nocheck
/**
 * Centralized API and Server URL Manager
 * Supports:
 * 1. Runtime custom server URL via localStorage ('mb_custom_server_url')
 * 2. Build-time custom server URL via Vite env ('VITE_API_BASE_URL')
 * 3. Default fallback to current host / origin (relative paths)
 */

export const PUBLIC_SERVER_URL = 'https://masti-basen.lovable.app';
export const DEFAULT_MASTI_CLOUD_URL = PUBLIC_SERVER_URL;
export const DEFAULT_MASTI_API_KEY = '';
export const MASTER_ADMIN_EMAIL = '';

export const getApiBaseUrl = (): string => {
  if (typeof window !== 'undefined') {
    const custom = localStorage.getItem('mb_custom_server_url')?.trim();
    if (custom) {
      return custom.replace(/\/+$/, '');
    }
  }

  const envUrl = ((import.meta as any).env?.VITE_API_BASE_URL as string)?.trim();
  if (envUrl) {
    return envUrl.replace(/\/+$/, '');
  }

  return '';
};

export const getEffectiveApiBaseUrl = (): string => {
  const base = getApiBaseUrl();
  if (base) return base;
  if (typeof window !== 'undefined') {
    return window.location.origin;
  }
  return 'http://localhost:3000';
};

export const setCustomServerUrl = (url: string) => {
  const clean = url.trim().replace(/\/+$/, '');
  if (clean) {
    localStorage.setItem('mb_custom_server_url', clean);
  } else {
    localStorage.removeItem('mb_custom_server_url');
  }
};

export const apiUrl = (path: string): string => {
  const base = getApiBaseUrl();
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return base ? `${base}${cleanPath}` : cleanPath;
};

export const testServerConnection = async (testUrl?: string): Promise<{
  success: boolean;
  latencyMs?: number;
  serverInfo?: any;
  error?: string;
}> => {
  const baseUrl = (testUrl !== undefined ? testUrl.trim().replace(/\/+$/, '') : getApiBaseUrl()) || '';
  const target = baseUrl ? `${baseUrl}/api/v1/health` : `/api/v1/health`;
  const startTime = Date.now();

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);

    const res = await fetch(target, {
      signal: controller.signal,
      headers: {
        'Accept': 'application/json'
      }
    });
    clearTimeout(timeout);

    const latencyMs = Date.now() - startTime;
    if (res.ok || res.status === 302 || res.status === 301 || res.status < 500) {
      const data = await res.json().catch(() => ({ status: res.status, statusText: res.statusText }));
      return { success: true, latencyMs, serverInfo: data };
    } else {
      return {
        success: true,
        latencyMs,
        serverInfo: { status: res.status, statusText: res.statusText }
      };
    }
  } catch (err: any) {
    // If /api/v1/health fails, try testing root
    try {
      const pingTarget = baseUrl ? `${baseUrl}/` : `/`;
      const res2 = await fetch(pingTarget, { method: 'HEAD' });
      const latencyMs = Date.now() - startTime;
      if (res2.ok || res2.status < 500) {
        return { success: true, latencyMs };
      }
    } catch {
      // ignore
    }

    return {
      success: false,
      error: err?.name === 'AbortError' ? 'Connection timed out (6s)' : (err?.message || 'Failed to reach server')
    };
  }
};
