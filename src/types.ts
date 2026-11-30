export type BgType = 'none' | 'color' | 'gradient' | 'image' | 'video';

export interface BgConfig {
  type: BgType;
  c1: string;
  c2: string;
  angle: number;
  file?: string;
  url?: string;
  media_id?: number | string | null;
  dim: number;
  blur: number;
}

export interface SiteColors {
  bg: string;
  bg2: string;
  ink: string;
  coral: string;
  mint: string;
  violet: string;
}

export interface HeroStat {
  n: number;
  suffix: string;
  label: string;
}

export interface HeroConfig {
  hello: string;
  role1: string;
  cond: string;
  role2: string;
  pills: string[];
  stats: HeroStat[];
  photo?: string;
  photo_url?: string;
  photo_id?: number | string | null;
}

export interface WorkItem {
  id?: number | string;
  title: string;
  desc: string;
  long: string;
  cover?: string;
  cover_url?: string;
  cover_id?: number | string | null;
  cover_media_id?: number | string | null;
  video?: string;
  video_url?: string;
  video_id?: number | string | null;
  video_media_id?: number | string | null;
  site?: string;
  site_url?: string;
  link?: string;
  link_url?: string;
  linkLabel?: string;
  link_label?: string;
  color: string;
  ratio: '4/5' | '1/1' | '16/10' | '3/4' | string;
  is_published?: boolean;
  sort_order?: number;
}

export interface CvConfig {
  label: string;
  file?: string;
  url?: string;
  media_id?: number | string | null;
}

export interface ProcessItem {
  id?: number | string;
  t?: string;
  title: string;
  d?: string;
  description: string;
}

export interface ContactConfig {
  eyebrow: string;
  title: string;
  b1: string;
  u1: string;
  b2: string;
  u2: string;
  email: string;
  phone: string;
}

export interface SocialItem {
  id?: number | string;
  n?: string;
  name: string;
  h?: string;
  handle: string;
  u?: string;
  url: string;
}

export interface SecsBgConfig {
  hero: BgConfig;
  intro: BgConfig;
  work: BgConfig;
  about: BgConfig;
  process: BgConfig;
  contact: BgConfig;
}

export interface SiteData {
  name: string;
  colors: SiteColors;
  bg: BgConfig;
  secs: SecsBgConfig;
  hero: HeroConfig;
  intro: string;
  workTitle: string;
  works: WorkItem[];
  about: string;
  cv: CvConfig;
  process: ProcessItem[];
  contact: ContactConfig;
  socials: SocialItem[];
  credit: string;
}
