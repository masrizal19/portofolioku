import React, { useCallback, useEffect, useState } from 'react';
import { SiteData } from './types';
import { DEFAULT_SITE_DATA, normalizeSiteData, normalizeWork } from './data';
import { api, clearBearerToken, getBearerToken } from './services/api';
import PublicPortfolio from './components/PublicPortfolio';
import AdminLogin from './components/AdminLogin';
import AdminPortal from './components/AdminPortal';
import RizgraphyPublic from './components/RizgraphyPublic';
import RizgraphyAdmin from './components/RizgraphyAdmin';

type AppRoute = 'public' | 'rizgraphy' | 'admin-rizgraphy' | 'admin';

interface RouteState {
  route: AppRoute;
  rizSlug: string;
}

function resolveRouteState(): RouteState {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  if (
    path === '/rizgraphy/admin' ||
    path.startsWith('/rizgraphy/admin/') ||
    path === '/admin/rizgraphy' ||
    path.startsWith('/admin/rizgraphy/')
  ) {
    return { route: 'admin-rizgraphy', rizSlug: '' };
  }
  if (path === '/rizgraphy') {
    return { route: 'rizgraphy', rizSlug: '' };
  }
  if (path.startsWith('/rizgraphy/')) {
    const rawSlug = path.slice('/rizgraphy/'.length).split('/')[0] || '';
    try {
      return { route: 'rizgraphy', rizSlug: decodeURIComponent(rawSlug) };
    } catch {
      return { route: 'rizgraphy', rizSlug: rawSlug };
    }
  }
  if (path === '/admin' || path.startsWith('/admin/')) {
    return { route: 'admin', rizSlug: '' };
  }
  return { route: 'public', rizSlug: '' };
}

export default function App() {
  const [routeState, setRouteState] = useState<RouteState>(resolveRouteState);
  const { route, rizSlug } = routeState;
  const [siteData, setSiteData] = useState<SiteData>(DEFAULT_SITE_DATA);
  const [isSiteLoading, setIsSiteLoading] = useState<boolean>(true);
  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(true);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);

  const navigate = useCallback(
    (targetPath: string, options?: { replace?: boolean; preserveScroll?: boolean }) => {
      const currentFull = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (currentFull !== targetPath) {
        if (options?.replace) {
          window.history.replaceState({}, '', targetPath);
        } else {
          window.history.pushState({}, '', targetPath);
        }
      }
      setRouteState(resolveRouteState());
      if (!options?.preserveScroll) {
        window.scrollTo({ top: 0 });
      }
    },
    []
  );

  const loadSite = useCallback(async () => {
    try {
      const res = await api.getSite();
      if (res?.success && res?.data) {
        setSiteData(normalizeSiteData(res.data));
      }
    } catch {
      // Gunakan fallback statis secara senyap hanya saat terjadi network/server error
    } finally {
      setIsSiteLoading(false);
    }
  }, []);

  const verifySession = useCallback(async () => {
    const token = getBearerToken();
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('token')) {
        url.searchParams.delete('token');
        const cleanUrl = url.pathname + (url.searchParams.toString() ? `?${url.searchParams.toString()}` : '') + url.hash;
        window.history.replaceState({}, '', cleanUrl);
      }
    } catch {
      // Abaikan jika URL parsing gagal
    }

    if (!token) {
      setIsAuthenticated(false);
      setIsAuthChecking(false);
      return;
    }

    setIsAuthChecking(true);
    try {
      const meRes = await api.me();
      if (meRes?.success) {
        setIsAuthenticated(true);
        // Sinkronkan juga daftar karya terbaru (termasuk draft) untuk admin
        try {
          const worksRes = await api.getWorks();
          if (worksRes?.success && Array.isArray(worksRes.data)) {
            setSiteData((prev) => ({
              ...prev,
              works: worksRes.data.map(normalizeWork),
            }));
          }
        } catch {
          // Abaikan jika endpoint works gagal terpisah
        }
      } else {
        clearBearerToken();
        setIsAuthenticated(false);
      }
    } catch {
      clearBearerToken();
      setIsAuthenticated(false);
    } finally {
      setIsAuthChecking(false);
    }
  }, []);

  useEffect(() => {
    const redirectLegacyHash = () => {
      const match = /^#\/p\/([\w-]+)(?:\?(.+))?/.exec(window.location.hash);
      if (match) {
        const nextUrl = `/rizgraphy/${encodeURIComponent(match[1])}${match[2] ? `?${match[2]}` : ''}`;
        window.history.replaceState({}, '', nextUrl);
        setRouteState(resolveRouteState());
      }
    };

    redirectLegacyHash();

    const onPopState = () => {
      setRouteState(resolveRouteState());
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', redirectLegacyHash);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', redirectLegacyHash);
    };
  }, []);

  useEffect(() => {
    if (route === 'rizgraphy' || route === 'admin-rizgraphy') {
      setIsSiteLoading(false);
      return;
    }
    loadSite();
  }, [loadSite, route]);

  useEffect(() => {
    if (route === 'admin' || route === 'admin-rizgraphy') {
      verifySession();
    } else {
      setIsAuthChecking(false);
    }
  }, [route, verifySession]);

  if (route === 'rizgraphy') {
    return <RizgraphyPublic folderSlug={rizSlug} onNavigate={navigate} />;
  }

  if ((route === 'admin' || route === 'admin-rizgraphy') && isAuthChecking) {
    return (
      <div
        style={{
          minHeight: '100vh',
          background: '#1b1c23',
          color: '#f6f6f8',
          display: 'grid',
          placeItems: 'center',
          fontFamily: "'Anybody', 'Arial Black', Arial, sans-serif",
          fontSize: '0.82rem',
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
        }}
      >
        <span style={{ color: '#8e8f9b' }}>Memuat...</span>
      </div>
    );
  }

  if (route === 'admin-rizgraphy') {
    if (!isAuthenticated) {
      return (
        <AdminLogin
          onLoginSuccess={async () => {
            setIsAuthenticated(true);
            await verifySession();
          }}
          onBack={() => navigate('/rizgraphy')}
        />
      );
    }

    return <RizgraphyAdmin onNavigate={navigate} />;
  }

  if (isSiteLoading) {
    return (
      <div
        style={{
          minHeight: '100vh',
          background: '#1b1c23',
          color: '#f6f6f8',
          display: 'grid',
          placeItems: 'center',
          fontFamily: "'Anybody', 'Arial Black', Arial, sans-serif",
          fontSize: '0.82rem',
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
        }}
      >
        <span style={{ color: '#8e8f9b' }}>Memuat...</span>
      </div>
    );
  }

  if (route === 'admin') {
    if (!isAuthenticated) {
      return (
        <AdminLogin
          onLoginSuccess={async () => {
            setIsAuthenticated(true);
            await loadSite();
            await verifySession();
          }}
          onBack={() => navigate('/')}
        />
      );
    }

    return (
      <AdminPortal
        data={siteData}
        onDataChange={setSiteData}
        onSiteRefresh={async () => {
          await loadSite();
          try {
            const worksRes = await api.getWorks();
            if (worksRes?.success && Array.isArray(worksRes.data)) {
              setSiteData((prev) => ({
                ...prev,
                works: worksRes.data.map(normalizeWork),
              }));
            }
          } catch {
            // Keep siteData from /api/site
          }
        }}
        onNavigate={navigate}
        onLogout={() => {
          clearBearerToken();
          setIsAuthenticated(false);
        }}
      />
    );
  }

  return <PublicPortfolio data={siteData} onNavigate={navigate} />;
}
