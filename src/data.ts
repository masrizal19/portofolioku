import { BgConfig, ProcessItem, SiteData, SocialItem, WorkItem } from './types';

export const createDefaultBg = (): BgConfig => ({
  type: 'none',
  c1: '#1b1c23',
  c2: '#5a3cff',
  angle: 135,
  file: '',
  url: '',
  media_id: null,
  dim: 35,
  blur: 0,
});

export const COLOR_PRESETS: Array<{ label: string; colors: SiteData['colors'] }> = [
  {
    label: 'Bawaan (video)',
    colors: { bg: '#1b1c23', bg2: '#23242c', ink: '#f6f6f8', coral: '#ff5f4a', mint: '#25d0a4', violet: '#5a3cff' },
  },
  {
    label: 'Biru malam',
    colors: { bg: '#0f1a2e', bg2: '#172540', ink: '#f2f6ff', coral: '#ff7a59', mint: '#3fe0c5', violet: '#3d7bff' },
  },
  {
    label: 'Hutan',
    colors: { bg: '#14201a', bg2: '#1c2c24', ink: '#f3f7f2', coral: '#ff8a5b', mint: '#7ee081', violet: '#7a5cff' },
  },
];

export const DEFAULT_SITE_DATA: SiteData = {
  name: 'Alya Pratama',
  colors: {
    bg: '#1b1c23',
    bg2: '#23242c',
    ink: '#f6f6f8',
    coral: '#ff5f4a',
    mint: '#25d0a4',
    violet: '#5a3cff',
  },
  bg: createDefaultBg(),
  secs: {
    hero: createDefaultBg(),
    intro: createDefaultBg(),
    work: createDefaultBg(),
    about: createDefaultBg(),
    process: createDefaultBg(),
    contact: createDefaultBg(),
  },
  hero: {
    hello: 'Halo, saya *Alya Pratama* alias *AYA*',
    role1: 'Creative',
    cond: 'Visual',
    role2: 'Designer',
    pills: ['Brand Designer', 'Product Designer', 'UI/UX Designer'],
    stats: [
      { n: 5, suffix: '', label: 'tahun pengalaman' },
      { n: 60, suffix: '+', label: 'proyek selesai' },
    ],
    photo: '',
    photo_url: '',
    photo_id: null,
  },
  intro:
    'Saya membuat antarmuka yang *tidak konvensional* namun fungsional dan enak dipakai, untuk mobile dan web.',
  workTitle: 'Karya',
  works: [
    {
      id: 'default-1',
      title: 'Kopi Senja App',
      desc: '',
      long: '',
      cover: '',
      cover_url: '',
      cover_id: null,
      cover_media_id: null,
      video: '',
      video_url: '',
      video_id: null,
      video_media_id: null,
      site: '',
      site_url: '',
      link: '',
      link_url: '',
      linkLabel: 'Buka tautan',
      link_label: 'Buka tautan',
      color: '#5ed81a',
      ratio: '4/5',
      is_published: true,
    },
    {
      id: 'default-2',
      title: 'Portal Iklim',
      desc: '',
      long: '',
      cover: '',
      cover_url: '',
      cover_id: null,
      cover_media_id: null,
      video: '',
      video_url: '',
      video_id: null,
      video_media_id: null,
      site: '',
      site_url: '',
      link: '',
      link_url: '',
      linkLabel: 'Buka tautan',
      link_label: 'Buka tautan',
      color: '#6b5d1a',
      ratio: '1/1',
      is_published: true,
    },
    {
      id: 'default-3',
      title: 'Rumah Denim',
      desc: '',
      long: '',
      cover: '',
      cover_url: '',
      cover_id: null,
      cover_media_id: null,
      video: '',
      video_url: '',
      video_id: null,
      video_media_id: null,
      site: '',
      site_url: '',
      link: '',
      link_url: '',
      linkLabel: 'Buka tautan',
      link_label: 'Buka tautan',
      color: '#a9d6ec',
      ratio: '1/1',
      is_published: true,
    },
    {
      id: 'default-4',
      title: 'Kelas Pintar',
      desc: '',
      long: '',
      cover: '',
      cover_url: '',
      cover_id: null,
      cover_media_id: null,
      video: '',
      video_url: '',
      video_id: null,
      video_media_id: null,
      site: '',
      site_url: '',
      link: '',
      link_url: '',
      linkLabel: 'Buka tautan',
      link_label: 'Buka tautan',
      color: '#8fb0cf',
      ratio: '4/5',
      is_published: true,
    },
  ],
  about:
    'Desainer produk yang senang merancang pengalaman digital yang terasa sederhana dan hidup. Dengan latar belakang desain grafis dan riset pengguna, saya menerjemahkan ide menjadi antarmuka yang intuitif dan indah dipakai. Pendekatan saya berakar pada *empati,* *ketelitian pada detail,* dan *komitmen untuk terus belajar.*',
  cv: {
    label: 'Unduh CV',
    file: '',
    url: '',
    media_id: null,
  },
  process: [
    { id: 1, t: 'Pahami', title: 'Pahami', d: 'Riset pengguna / Wawancara mendalam', description: 'Riset pengguna / Wawancara mendalam' },
    { id: 2, t: 'Rumuskan', title: 'Rumuskan', d: 'User story / Alur pengguna', description: 'User story / Alur pengguna' },
    { id: 3, t: 'Rancang', title: 'Rancang', d: 'Panduan gaya / Wireframe & prototipe', description: 'Panduan gaya / Wireframe & prototipe' },
    { id: 4, t: 'Serahkan', title: 'Serahkan', d: 'Handoff ke developer / Uji kegunaan', description: 'Handoff ke developer / Uji kegunaan' },
  ],
  contact: {
    eyebrow: 'Butuh desainer?',
    title: 'Ayo bekerja sama.',
    b1: 'Kirim pesan',
    u1: 'mailto:halo@namakamu.com',
    b2: 'Diskusi proyek',
    u2: 'https://wa.me/6281200000000',
    email: 'halo@namakamu.com',
    phone: '+62 812-0000-0000',
  },
  socials: [
    { id: 1, n: 'Instagram', name: 'Instagram', h: '@namakamu', handle: '@namakamu', u: '', url: '' },
    { id: 2, n: 'LinkedIn', name: 'LinkedIn', h: '/in/namakamu', handle: '/in/namakamu', u: '', url: '' },
    { id: 3, n: 'Behance', name: 'Behance', h: '/namakamu', handle: '/namakamu', u: '', url: '' },
    { id: 4, n: 'Dribbble', name: 'Dribbble', h: '/namakamu', handle: '/namakamu', u: '', url: '' },
  ],
  credit: 'Dirancang & dikembangkan dengan ♥ oleh Alya Pratama\n© 2026 Hak cipta dilindungi.',
};

function normalizeBg(raw: any): BgConfig {
  const def = createDefaultBg();
  if (!raw || typeof raw !== 'object') return def;
  const url = raw.url || raw.file || '';
  return {
    type: raw.type || def.type,
    c1: raw.c1 || def.c1,
    c2: raw.c2 || def.c2,
    angle: raw.angle != null ? Number(raw.angle) : def.angle,
    file: url,
    url,
    media_id: raw.media_id ?? null,
    dim: raw.dim != null ? Number(raw.dim) : def.dim,
    blur: raw.blur != null ? Number(raw.blur) : def.blur,
  };
}

export function normalizeWork(raw: any): WorkItem {
  const coverUrl = raw?.cover_url || raw?.cover || '';
  const videoUrl = raw?.video_url || raw?.video || '';
  const coverMediaId = raw?.cover_media_id ?? raw?.cover_id ?? null;
  const videoMediaId = raw?.video_media_id ?? raw?.video_id ?? null;
  const siteUrl = raw?.site_url || raw?.site || '';
  const linkUrl = raw?.link_url || raw?.link || '';
  const linkLabel = raw?.link_label || raw?.linkLabel || 'Buka tautan';
  return {
    id: raw?.id,
    title: raw?.title ?? '',
    desc: raw?.desc ?? raw?.description ?? '',
    long: raw?.long ?? raw?.long_desc ?? raw?.long_description ?? '',
    cover: coverUrl,
    cover_url: coverUrl,
    cover_id: coverMediaId,
    cover_media_id: coverMediaId,
    video: videoUrl,
    video_url: videoUrl,
    video_id: videoMediaId,
    video_media_id: videoMediaId,
    site: siteUrl,
    site_url: siteUrl,
    link: linkUrl,
    link_url: linkUrl,
    linkLabel,
    link_label: linkLabel,
    color: raw?.color || '#23242c',
    ratio: raw?.ratio || '4/5',
    is_published: raw?.is_published !== undefined ? Boolean(raw.is_published) : true,
    sort_order: raw?.sort_order !== undefined ? Number(raw.sort_order) : undefined,
  };
}

export function normalizeProcess(raw: any): ProcessItem {
  const title = raw?.title ?? raw?.t ?? '';
  const description = raw?.description ?? raw?.d ?? '';
  return {
    id: raw?.id,
    t: title,
    title,
    d: description,
    description,
  };
}

export function normalizeSocial(raw: any): SocialItem {
  const name = raw?.name ?? raw?.n ?? '';
  const handle = raw?.handle ?? raw?.h ?? '';
  const url = raw?.url ?? raw?.u ?? '';
  return {
    id: raw?.id,
    n: name,
    name,
    h: handle,
    handle,
    u: url,
    url,
  };
}

export function normalizeSiteData(raw: any): SiteData {
  if (!raw || typeof raw !== 'object') return structuredClone(DEFAULT_SITE_DATA);

  const heroRaw = raw.hero || {};
  const photoUrl = heroRaw.photo_url || heroRaw.photo || '';
  const cvRaw = raw.cv || {};
  const cvUrl = cvRaw.url || cvRaw.file || '';
  const secsRaw = raw.secs || {};

  return {
    name: raw.name || DEFAULT_SITE_DATA.name,
    colors: {
      ...DEFAULT_SITE_DATA.colors,
      ...(raw.colors || {}),
    },
    bg: normalizeBg(raw.bg),
    secs: {
      hero: normalizeBg(secsRaw.hero),
      intro: normalizeBg(secsRaw.intro),
      work: normalizeBg(secsRaw.work),
      about: normalizeBg(secsRaw.about),
      process: normalizeBg(secsRaw.process),
      contact: normalizeBg(secsRaw.contact),
    },
    hero: {
      hello: heroRaw.hello ?? DEFAULT_SITE_DATA.hero.hello,
      role1: heroRaw.role1 ?? DEFAULT_SITE_DATA.hero.role1,
      cond: heroRaw.cond ?? DEFAULT_SITE_DATA.hero.cond,
      role2: heroRaw.role2 ?? DEFAULT_SITE_DATA.hero.role2,
      pills: Array.isArray(heroRaw.pills)
        ? [0, 1, 2].map((i) => heroRaw.pills[i] ?? '')
        : [...DEFAULT_SITE_DATA.hero.pills],
      stats: Array.isArray(heroRaw.stats) && heroRaw.stats.length >= 2
        ? heroRaw.stats.slice(0, 2).map((s: any, idx: number) => ({
            n: Number(s?.n ?? DEFAULT_SITE_DATA.hero.stats[idx].n),
            suffix: s?.suffix ?? '',
            label: s?.label ?? DEFAULT_SITE_DATA.hero.stats[idx].label,
          }))
        : structuredClone(DEFAULT_SITE_DATA.hero.stats),
      photo: photoUrl,
      photo_url: photoUrl,
      photo_id: heroRaw.photo_id ?? null,
    },
    intro: raw.intro ?? DEFAULT_SITE_DATA.intro,
    workTitle: raw.workTitle ?? raw.work_title ?? DEFAULT_SITE_DATA.workTitle,
    works: Array.isArray(raw.works)
      ? raw.works.map(normalizeWork)
      : structuredClone(DEFAULT_SITE_DATA.works),
    about: raw.about ?? DEFAULT_SITE_DATA.about,
    cv: {
      label: cvRaw.label ?? DEFAULT_SITE_DATA.cv.label,
      file: cvUrl,
      url: cvUrl,
      media_id: cvRaw.media_id ?? null,
    },
    process: Array.isArray(raw.process)
      ? raw.process.map(normalizeProcess)
      : structuredClone(DEFAULT_SITE_DATA.process),
    contact: {
      ...DEFAULT_SITE_DATA.contact,
      ...(raw.contact || {}),
    },
    socials: Array.isArray(raw.socials)
      ? raw.socials.map(normalizeSocial)
      : structuredClone(DEFAULT_SITE_DATA.socials),
    credit: raw.credit ?? DEFAULT_SITE_DATA.credit,
  };
}
