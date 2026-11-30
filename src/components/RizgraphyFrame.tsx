import React, { useEffect, useState } from 'react';
import { API_BASE } from '../services/api';

interface RizgraphyFrameProps {
  mode: 'public' | 'admin';
}

export default function RizgraphyFrame({ mode }: RizgraphyFrameProps) {
  const basePath = mode === 'admin' ? '/admin/rizgraphy' : '/rizgraphy';

  const buildTargetUrl = () => {
    const hash = typeof window !== 'undefined' ? window.location.hash || '' : '';
    return `${API_BASE}${basePath}${hash}`;
  };

  const [src, setSrc] = useState<string>(buildTargetUrl);

  useEffect(() => {
    setSrc(buildTargetUrl());

    const handleHashChange = () => {
      setSrc(buildTargetUrl());
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [basePath]);

  return (
    <iframe
      title={mode === 'admin' ? 'Admin RIZGRAPHY' : 'RIZGRAPHY'}
      src={src}
      className="fixed inset-0 w-[100vw] h-[100dvh] border-0 m-0 p-0 block bg-[#1b1c23]"
      allow="fullscreen; clipboard-read; clipboard-write"
    />
  );
}
