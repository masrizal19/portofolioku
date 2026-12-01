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

function resolveRoute(): AppRoute {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  if (
    path === '/rizgraphy/admin' ||
    path.startsWith('/rizgraphy/admin/') ||
    path === '/admin/rizgraphy' ||
    path.startsWith('/admin/rizgraphy/')
  ) {
    return 'admin-rizgraphy';
  }
  if (path === '/rizgraphy' || path.startsWith('/rizgraphy/')) {
    return 'rizgraphy';
  }
  if (path === '/admin' || path.startsWith('/admin/')) {
    return 'admin';
  }
  return 'public';
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(resolveRoute);
  const [siteData, setSiteData] = useState<SiteData>(DEFAULT_SITE_DATA);
  const [isSiteLoading, setIsSiteLoading] = useState<boolean>(true);
  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(true);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);

  const navigate = useCallback((targetPath: '/' | '/admin' | '/rizgraphy' | '/rizgraphy/admin' | '/admin/rizgraphy') => {
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setRoute(resolveRoute());
    window.scrollTo({ top: 0 });
  }, []);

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
    const onPopState = () => {
      setRoute(resolveRoute());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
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
    return <RizgraphyPublic onNavigate={navigate} />;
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
