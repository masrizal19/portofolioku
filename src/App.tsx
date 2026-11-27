import React, { useState, useEffect } from 'react';
import { CMSData } from './types';
import { INITIAL_CMS_DATA } from './data';
import PublicPortfolio from './components/PublicPortfolio';
import AdminPortal from './components/AdminPortal';
import AdminLogin from './components/AdminLogin';
import { api } from './services/api';
import { Wifi, WifiOff, Loader2 } from 'lucide-react';

export default function App() {
  const [viewMode, setViewMode] = useState<'public' | 'admin' | 'preview'>('public');
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [apiConnected, setApiConnected] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  // Safe deep/shallow merge function to protect against partial states
  const mergeWithDefaults = (saved: any): CMSData => {
    if (!saved) return INITIAL_CMS_DATA;
    return {
      ...INITIAL_CMS_DATA,
      ...saved,
      hero: {
        ...INITIAL_CMS_DATA.hero,
        ...(saved.hero || {}),
        badges: saved.hero?.badges ?? INITIAL_CMS_DATA.hero.badges,
        heroBackground: {
          ...INITIAL_CMS_DATA.hero.heroBackground,
          ...(saved.hero?.heroBackground || {}),
        }
      },
      profile: {
        ...INITIAL_CMS_DATA.profile,
        ...(saved.profile || {}),
      },
      skills: saved.skills ?? INITIAL_CMS_DATA.skills,
      portfolio: saved.portfolio ?? INITIAL_CMS_DATA.portfolio,
      hasilKarya: saved.hasilKarya ?? INITIAL_CMS_DATA.hasilKarya ?? [],
      prosesKerja: saved.prosesKerja ?? INITIAL_CMS_DATA.prosesKerja,
      kontak: {
        ...INITIAL_CMS_DATA.kontak,
        ...(saved.kontak || {}),
      },
      sosialMedia: saved.sosialMedia ?? INITIAL_CMS_DATA.sosialMedia,
      mediaLibrary: saved.mediaLibrary ?? INITIAL_CMS_DATA.mediaLibrary ?? [],
      background: {
        ...INITIAL_CMS_DATA.background,
        ...(saved.background || {}),
      },
      appearance: {
        ...INITIAL_CMS_DATA.appearance,
        ...(saved.appearance || {}),
      },
      motion: {
        ...INITIAL_CMS_DATA.motion,
        ...(saved.motion || {}),
      },
    };
  };

  const [publishedData, setPublishedData] = useState<CMSData>(INITIAL_CMS_DATA);
  const [draftData, setDraftData] = useState<CMSData>(INITIAL_CMS_DATA);

  // Load and sync all data on startup
  const loadAllData = async () => {
    setIsInitialLoading(true);
    try {
      // 1. Check API Connection health
      const health = await api.checkHealth();
      setApiConnected(health.success);

      // 2. Validate session directly via /api/auth/me (using cookie session)
      try {
        const authMe = await api.get('/api/auth/me');
        if (authMe.success) {
          setIsLoggedIn(true);
        } else {
          setIsLoggedIn(false);
        }
      } catch {
        setIsLoggedIn(false);
      }

      // 3. Fetch CMS Modules in parallel
      const [
        heroRes,
        profileRes,
        skillsRes,
        portfolioRes,
        worksRes,
        processRes,
        socialRes,
        contactRes,
        settingsRes,
        mediaRes
      ] = await Promise.all([
        api.get('/api/hero').catch(() => ({ success: false, data: null })),
        api.get('/api/profile').catch(() => ({ success: false, data: null })),
        api.get('/api/skills').catch(() => ({ success: false, data: [] })),
        api.get('/api/portfolio').catch(() => ({ success: false, data: [] })),
        api.get('/api/works').catch(() => ({ success: false, data: [] })),
        api.get('/api/process').catch(() => ({ success: false, data: [] })),
        api.get('/api/social').catch(() => ({ success: false, data: [] })),
        api.get('/api/contact').catch(() => ({ success: false, data: null })),
        api.get('/api/settings').catch(() => ({ success: false, data: null })),
        api.get('/api/media').catch(() => ({ success: false, data: [] }))
      ]);

      const mergedData: CMSData = {
        hero: heroRes.success && heroRes.data ? heroRes.data : INITIAL_CMS_DATA.hero,
        profile: profileRes.success && profileRes.data ? profileRes.data : INITIAL_CMS_DATA.profile,
        skills: skillsRes.success && Array.isArray(skillsRes.data) ? skillsRes.data : INITIAL_CMS_DATA.skills,
        portfolio: portfolioRes.success && Array.isArray(portfolioRes.data) ? portfolioRes.data : INITIAL_CMS_DATA.portfolio,
        hasilKarya: worksRes.success && Array.isArray(worksRes.data) ? worksRes.data : INITIAL_CMS_DATA.hasilKarya,
        prosesKerja: processRes.success && Array.isArray(processRes.data) ? processRes.data : INITIAL_CMS_DATA.prosesKerja,
        kontak: contactRes.success && contactRes.data ? contactRes.data : INITIAL_CMS_DATA.kontak,
        sosialMedia: socialRes.success && Array.isArray(socialRes.data) ? socialRes.data : INITIAL_CMS_DATA.sosialMedia,
        mediaLibrary: mediaRes.success && Array.isArray(mediaRes.data) ? mediaRes.data : [],
        background: settingsRes.success && settingsRes.data?.background ? settingsRes.data.background : INITIAL_CMS_DATA.background,
        appearance: settingsRes.success && settingsRes.data?.appearance ? settingsRes.data.appearance : INITIAL_CMS_DATA.appearance,
        motion: settingsRes.success && settingsRes.data?.motion ? settingsRes.data.motion : INITIAL_CMS_DATA.motion,
      };

      setPublishedData(mergedData);
      setDraftData(mergedData);
    } catch (err) {
      console.error('Error synchronizing with remote CMS API:', err);
    } finally {
      setIsInitialLoading(false);
    }
  };

  useEffect(() => {
    loadAllData();
  }, []);

  const handleSaveDraft = async (newData: CMSData) => {
    setDraftData(newData);
    // Persist as a safe local draft backup
    localStorage.setItem('draft_portfolio_data', JSON.stringify(newData));

    // Save individual configuration to REST API
    try {
      await Promise.all([
        api.put('/api/hero', newData.hero),
        api.put('/api/profile', newData.profile),
        api.put('/api/contact', newData.kontak),
        api.put('/api/settings', {
          background: newData.background,
          appearance: newData.appearance,
          motion: newData.motion
        })
      ]);
    } catch (err) {
      console.error('Failed to sync settings draft save to REST API:', err);
    }
  };

  const handlePublishLive = async () => {
    setPublishedData(draftData);
    localStorage.setItem('published_portfolio_data', JSON.stringify(draftData));
    localStorage.setItem('draft_portfolio_data', JSON.stringify(draftData));

    // Push final settings payload to backend
    try {
      await Promise.all([
        api.put('/api/hero', draftData.hero),
        api.put('/api/profile', draftData.profile),
        api.put('/api/contact', draftData.kontak),
        api.put('/api/settings', {
          background: draftData.background,
          appearance: draftData.appearance,
          motion: draftData.motion
        })
      ]);
    } catch (err) {
      console.error('Failed to publish settings to REST API:', err);
    }
  };

  // Loading Screen
  if (isInitialLoading) {
    return (
      <div className="min-h-screen bg-[#0e0f12] text-[#f6f6f8] flex flex-col justify-center items-center p-6 font-batica" style={{ fontFamily: "'Anybody', 'Batica Sans', sans-serif" }}>
        <div className="text-center space-y-6">
          <div className="relative flex justify-center items-center">
            <div className="w-16 h-16 rounded-full border border-[#25d0a4]/20 animate-ping absolute" />
            <Loader2 className="w-10 h-10 text-[#25d0a4] animate-spin" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xs font-black uppercase tracking-[0.25em] text-[#25d0a4] animate-pulse">Menghubungkan Portal</h2>
            <p className="text-[9px] text-[#8e8f9b] uppercase font-bold tracking-widest">
              Sinkronisasi dengan https://api-portofolio.mkverse.my.id...
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Visual Connectivity Indicator (Public and Preview mode only) */}
      {viewMode !== 'admin' && (
        <div className="fixed bottom-6 left-6 z-50 flex items-center gap-1.5 px-3 py-1.5 bg-[#131418]/90 border border-white/10 text-[9px] font-bold uppercase tracking-wider rounded-xl backdrop-blur-md">
          {apiConnected ? (
            <>
              <Wifi className="w-3 h-3 text-[#25d0a4]" />
              <span className="text-[#8e8f9b]">API Online</span>
            </>
          ) : (
            <>
              <WifiOff className="w-3 h-3 text-red-400" />
              <span className="text-red-400">Offline Fallback</span>
            </>
          )}
        </div>
      )}

      {viewMode === 'public' && (
        <PublicPortfolio 
          data={publishedData} 
          onEnterAdmin={() => setViewMode('admin')} 
          isPreviewMode={false}
        />
      )}

      {viewMode === 'preview' && (
        <PublicPortfolio 
          data={draftData} 
          onEnterAdmin={() => setViewMode('admin')} 
          isPreviewMode={true}
        />
      )}

      {viewMode === 'admin' && (
        !isLoggedIn ? (
          <AdminLogin 
            onLoginSuccess={() => {
              setIsLoggedIn(true);
              loadAllData(); // Refresh all live admin content after logging in
            }}
            onBack={() => setViewMode('public')}
          />
        ) : (
          <AdminPortal 
            data={draftData}
            onSave={handleSaveDraft}
            onPublish={handlePublishLive}
            onExit={() => setViewMode('public')}
            onPreview={() => setViewMode('preview')}
            onLogout={async () => {
              try {
                await api.post('/api/auth/logout');
              } catch (err) {
                console.error('Gagal memproses logout di server:', err);
              }
              setIsLoggedIn(false);
            }}
          />
        )
      )}
    </>
  );
}
