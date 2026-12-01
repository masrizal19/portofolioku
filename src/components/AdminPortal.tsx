import React, { useEffect, useRef, useState } from 'react';
import { BgConfig, ProcessItem, SecsBgConfig, SiteData, SocialItem, WorkItem } from '../types';
import { COLOR_PRESETS, createDefaultBg, normalizeWork } from '../data';
import { API_BASE, MAX_UPLOAD_SIZE, api, resolveMediaUrl } from '../services/api';

interface AdminPortalProps {
  data: SiteData;
  onDataChange: (nextData: SiteData) => void;
  onSiteRefresh: () => Promise<void>;
  onNavigate?: (targetPath: '/' | '/admin' | '/rizgraphy' | '/rizgraphy/admin' | '/admin/rizgraphy') => void;
  onLogout: () => void;
}

type TabId = 'hero' | 'colors' | 'bg' | 'works' | 'about' | 'contact' | 'account';

const TABS: Array<[TabId, string]> = [
  ['hero', 'Profil & Hero'],
  ['colors', 'Warna'],
  ['bg', 'Latar Belakang'],
  ['works', 'Karya'],
  ['about', 'Tentang & Proses'],
  ['contact', 'Kontak & Sosial'],
  ['account', 'Akun & Server'],
];

const BG_SECTIONS: Array<[keyof SecsBgConfig, string]> = [
  ['hero', 'Hero'],
  ['intro', 'Pengantar'],
  ['work', 'Karya'],
  ['about', 'Tentang'],
  ['process', 'Proses'],
  ['contact', 'Kontak'],
];

interface MediaFieldProps {
  label: string;
  value?: string;
  accept: string;
  kind: 'img' | 'video' | 'doc';
  onUploaded: (res: { id: number | string | null; url: string }) => Promise<void> | void;
  onClear: () => void;
  onStatus: (msg: string, isErr?: boolean, sticky?: boolean) => void;
  onAuthError?: () => void;
}

function MediaField({
  label,
  value,
  accept,
  kind,
  onUploaded,
  onClear,
  onStatus,
  onAuthError,
}: MediaFieldProps) {
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);

  const previewUrl = resolveMediaUrl(value);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > MAX_UPLOAD_SIZE) {
      onStatus('Ukuran file melebihi batas maksimal 5000 MB (5 GB).', true);
      return;
    }

    setUploading(true);
    setProgress(0);
    onStatus('Mengunggah 0%...', false, true);

    try {
      const result = await api.uploadMedia(file, (pct) => {
        setProgress(pct);
        if (pct < 100) {
          onStatus(`Mengunggah ${pct}%...`, false, true);
        }
      });
      if (!result.url) {
        throw new Error('Server tidak mengembalikan URL media.');
      }
      onStatus('Menyimpan ke database…', false, true);
      await onUploaded({ id: result.id, url: result.url });
      onStatus('File diunggah & tersimpan ✓', false, false);
    } catch (err: any) {
      if (err?.statusCode === 401 && onAuthError) {
        onAuthError();
        return;
      }
      onStatus(err?.message || 'Gagal mengunggah file', true, false);
    } finally {
      setUploading(false);
      setProgress(0);
    }
  };

  return (
    <div className="adm-f w">
      <span>{label}</span>
      <div className="adm-up">
        {previewUrl ? (
          kind === 'video' ? (
            <video src={previewUrl} muted playsInline preload="metadata" />
          ) : kind === 'img' ? (
            <img src={previewUrl} alt="" referrerPolicy="no-referrer" />
          ) : (
            <i>📄 File terpilih</i>
          )
        ) : (
          <i>Belum ada file</i>
        )}

        <label className="adm-btn" style={{ opacity: uploading ? 0.6 : 1 }}>
          {uploading ? `Mengunggah ${progress}%…` : 'Pilih dari perangkat'}
          <input type="file" accept={accept} hidden disabled={uploading} onChange={handleFileChange} />
        </label>

        {previewUrl && !uploading && (
          <button type="button" className="adm-btn d" onClick={onClear}>
            Hapus
          </button>
        )}
      </div>
    </div>
  );
}

export default function AdminPortal({ data, onDataChange, onSiteRefresh, onNavigate, onLogout }: AdminPortalProps) {
  const [tab, setTab] = useState<TabId>('hero');
  const [statusMsg, setStatusMsg] = useState('Siap');
  const [statusVisible, setStatusVisible] = useState(false);
  const [statusError, setStatusError] = useState(false);
  const [statusSticky, setStatusSticky] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const latestDataRef = useRef(data);
  latestDataRef.current = data;

  // Health & password state
  const [healthState, setHealthState] = useState<{
    checked: boolean;
    loading: boolean;
    success: boolean;
    database: boolean;
    message: string;
  }>({
    checked: false,
    loading: false,
    success: false,
    database: false,
    message: 'Belum diperiksa',
  });

  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const showStatus = (msg: string, isErr = false, sticky = false) => {
    setStatusMsg(msg);
    setStatusError(isErr);
    setStatusSticky(sticky);
    setStatusVisible(true);
  };

  useEffect(() => {
    if (!statusVisible || statusSticky) return;
    const t = setTimeout(() => setStatusVisible(false), statusError ? 4000 : 2600);
    return () => clearTimeout(t);
  }, [statusVisible, statusSticky, statusError, statusMsg]);

  const checkServerHealth = async () => {
    setHealthState((prev) => ({ ...prev, loading: true }));
    const res = await api.checkHealth();
    setHealthState({
      checked: true,
      loading: false,
      success: res.success,
      database: Boolean(res.database),
      message: res.message,
    });
  };

  useEffect(() => {
    if (tab === 'account' && !healthState.checked) {
      checkServerHealth();
    }
  }, [tab, healthState.checked]);

  // Refresh works from GET /api/works when opening Karya tab
  const refreshWorksFromApi = async () => {
    try {
      const res = await api.getWorks();
      if (res?.success && Array.isArray(res.data)) {
        onDataChange({ ...data, works: res.data.map(normalizeWork) });
      }
    } catch {
      // Keep current works if request fails
    }
  };

  const persistSettingsData = async (nextData: SiteData) => {
    await api.saveSettings(nextData);
    await onSiteRefresh();
  };

  const handleSaveSettings = async (key = 'settings') => {
    setSavingKey(key);
    showStatus('Menyimpan…', false, true);
    try {
      await persistSettingsData(latestDataRef.current);
      showStatus('Tersimpan ✓');
    } catch (err: any) {
      if (err?.statusCode === 401) {
        onLogout();
        return;
      }
      showStatus(err?.message || 'Gagal menyimpan pengaturan', true);
    } finally {
      setSavingKey(null);
    }
  };

  // ---------- WORK CRUD ----------
  const updateWorkField = (index: number, patch: Partial<WorkItem>) => {
    const nextWorks = data.works.map((w, i) => (i === index ? { ...w, ...patch } : w));
    onDataChange({ ...data, works: nextWorks });
  };

  const isServerWorkId = (id: number | string | undefined): id is number | string =>
    id !== undefined && id !== null && !String(id).startsWith('default-') && !String(id).startsWith('local-');

  const mergeWorkFromServer = (localItem: WorkItem, serverRaw: any): WorkItem => {
    const normalized = normalizeWork(serverRaw);
    const coverMediaId = normalized.cover_media_id ?? localItem.cover_media_id ?? localItem.cover_id ?? null;
    const videoMediaId = normalized.video_media_id ?? localItem.video_media_id ?? localItem.video_id ?? null;
    const coverUrl = normalized.cover_url || localItem.cover_url || localItem.cover || '';
    const videoUrl = normalized.video_url || localItem.video_url || localItem.video || '';
    return {
      ...localItem,
      ...normalized,
      cover_media_id: coverMediaId,
      cover_id: coverMediaId,
      cover_url: coverUrl,
      cover: coverUrl,
      video_media_id: videoMediaId,
      video_id: videoMediaId,
      video_url: videoUrl,
      video: videoUrl,
    };
  };

  const persistWorkAtIndex = async (index: number, patch: Partial<WorkItem>) => {
    const current = latestDataRef.current;
    const target = current.works[index];
    if (!target) return;

    const nextItem: WorkItem = { ...target, ...patch };
    const nextWorks = current.works.map((w, idx) => (idx === index ? nextItem : w));
    onDataChange({ ...current, works: nextWorks });

    if (isServerWorkId(nextItem.id)) {
      const res = await api.updateWork(nextItem.id, nextItem);
      if (res?.data) {
        const updated = mergeWorkFromServer(nextItem, res.data);
        const latest = latestDataRef.current;
        onDataChange({
          ...latest,
          works: latest.works.map((w, idx) => (idx === index ? updated : w)),
        });
      }
    } else {
      const res = await api.createWork(nextItem);
      if (res?.data) {
        const created = mergeWorkFromServer(nextItem, res.data);
        const latest = latestDataRef.current;
        onDataChange({
          ...latest,
          works: latest.works.map((w, idx) => (idx === index ? created : w)),
        });
      }
    }
    await onSiteRefresh();
  };

  const handleAddWork = async () => {
    const newItem: WorkItem = {
      title: 'Karya baru',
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
      color: '#23242c',
      ratio: '4/5',
      is_published: true,
    };

    setSavingKey('work-add');
    showStatus('Menambahkan karya…');
    try {
      const res = await api.createWork(newItem);
      const created = res?.data ? normalizeWork(res.data) : { ...newItem, id: `local-${Date.now()}` };
      const latest = latestDataRef.current;
      onDataChange({ ...latest, works: [...latest.works, created] });
      await onSiteRefresh();
      showStatus('Karya ditambahkan ✓');
    } catch (err: any) {
      if (err?.statusCode === 401) {
        onLogout();
        return;
      }
      showStatus(err?.message || 'Gagal menambah karya', true);
    } finally {
      setSavingKey(null);
    }
  };

  const handleSaveWork = async (index: number) => {
    const current = latestDataRef.current;
    const item = current.works[index];
    if (!item) return;
    setSavingKey(`work-${index}`);
    showStatus('Menyimpan karya…', false, true);
    try {
      if (isServerWorkId(item.id)) {
        const res = await api.updateWork(item.id, item);
        if (res?.data) {
          const updated = mergeWorkFromServer(item, res.data);
          const latest = latestDataRef.current;
          onDataChange({
            ...latest,
            works: latest.works.map((w, i) => (i === index ? updated : w)),
          });
        }
      } else {
        const res = await api.createWork(item);
        if (res?.data) {
          const created = mergeWorkFromServer(item, res.data);
          const latest = latestDataRef.current;
          onDataChange({
            ...latest,
            works: latest.works.map((w, i) => (i === index ? created : w)),
          });
        }
      }
      await onSiteRefresh();
      showStatus('Karya tersimpan ✓');
    } catch (err: any) {
      if (err?.statusCode === 401) {
        onLogout();
        return;
      }
      showStatus(err?.message || 'Gagal menyimpan karya', true);
    } finally {
      setSavingKey(null);
    }
  };

  const handleDeleteWork = async (index: number) => {
    if (!window.confirm('Hapus karya ini?')) return;
    const item = data.works[index];
    if (!item) return;

    setSavingKey(`work-del-${index}`);
    showStatus('Menghapus karya…');
    try {
      if (isServerWorkId(item.id)) {
        await api.deleteWork(item.id);
      }
      onDataChange({ ...data, works: data.works.filter((_, i) => i !== index) });
      await onSiteRefresh();
      showStatus('Karya dihapus ✓');
    } catch (err: any) {
      if (err?.statusCode === 401) {
        onLogout();
        return;
      }
      showStatus(err?.message || 'Gagal menghapus karya', true);
    } finally {
      setSavingKey(null);
    }
  };

  const handleReorderWork = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= data.works.length) return;

    const reordered = [...data.works];
    [reordered[index], reordered[targetIdx]] = [reordered[targetIdx], reordered[index]];
    onDataChange({ ...data, works: reordered });

    const ids = reordered.map((w) => w.id).filter((id): id is number | string => isServerWorkId(id));
    if (ids.length > 0) {
      try {
        await api.reorderWorks(ids);
        await onSiteRefresh();
        showStatus('Urutan tersimpan ✓');
      } catch (err: any) {
        if (err?.statusCode === 401) {
          onLogout();
          return;
        }
        showStatus(err?.message || 'Gagal mengurutkan karya', true);
      }
    }
  };

  // ---------- PROCESS & SOCIALS ----------
  const updateProcessItem = (index: number, patch: Partial<ProcessItem>) => {
    const next = data.process.map((item, i) => (i === index ? { ...item, ...patch } : item));
    onDataChange({ ...data, process: next });
  };

  const moveProcessItem = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= data.process.length) return;
    const next = [...data.process];
    [next[index], next[targetIdx]] = [next[targetIdx], next[index]];
    onDataChange({ ...data, process: next });
  };

  const handleSaveProcess = async () => {
    setSavingKey('process');
    showStatus('Menyimpan proses…');
    try {
      await api.saveProcess(data.process);
      await onSiteRefresh();
      showStatus('Proses tersimpan ✓');
    } catch (err: any) {
      if (err?.statusCode === 401) {
        onLogout();
        return;
      }
      showStatus(err?.message || 'Gagal menyimpan proses kerja', true);
    } finally {
      setSavingKey(null);
    }
  };

  const updateSocialItem = (index: number, patch: Partial<SocialItem>) => {
    const next = data.socials.map((item, i) => (i === index ? { ...item, ...patch } : item));
    onDataChange({ ...data, socials: next });
  };

  const moveSocialItem = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= data.socials.length) return;
    const next = [...data.socials];
    [next[index], next[targetIdx]] = [next[targetIdx], next[index]];
    onDataChange({ ...data, socials: next });
  };

  const handleSaveSocials = async () => {
    setSavingKey('socials');
    showStatus('Menyimpan sosial media…');
    try {
      await api.saveSocials(data.socials);
      await onSiteRefresh();
      showStatus('Sosial media tersimpan ✓');
    } catch (err: any) {
      if (err?.statusCode === 401) {
        onLogout();
        return;
      }
      showStatus(err?.message || 'Gagal menyimpan sosial media', true);
    } finally {
      setSavingKey(null);
    }
  };

  // ---------- PASSWORD CHANGE ----------
  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oldPassword || !newPassword) {
      showStatus('Password lama dan baru wajib diisi', true);
      return;
    }
    if (newPassword !== confirmPassword) {
      showStatus('Konfirmasi password baru tidak cocok', true);
      return;
    }

    setSavingKey('password');
    showStatus('Mengubah password…');
    try {
      await api.changePassword(oldPassword, newPassword);
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showStatus('Password berhasil diubah ✓');
    } catch (err: any) {
      if (err?.statusCode === 401) {
        onLogout();
        return;
      }
      showStatus(err?.message || 'Gagal mengubah password', true);
    } finally {
      setSavingKey(null);
    }
  };

  // ---------- BG HELPER ----------
  const renderBgCard = (
    title: string,
    bg: BgConfig,
    onChange: (next: BgConfig) => void,
    onMediaUploaded: (res: { id: number | string | null; url: string }) => Promise<void>
  ) => {
    const isColorOrGrad = bg.type === 'color' || bg.type === 'gradient';
    const isMedia = bg.type === 'image' || bg.type === 'video';

    return (
      <section className="adm-card" key={title}>
        <header>
          <b>{title}</b>
        </header>
        <div className="adm-grid">
          <label className="adm-f">
            <span>Jenis latar</span>
            <select
              value={bg.type}
              onChange={(e) => onChange({ ...bg, type: e.target.value as BgConfig['type'] })}
            >
              <option value="none">Ikuti warna bawaan</option>
              <option value="color">Warna polos</option>
              <option value="gradient">Gradien</option>
              <option value="image">Foto</option>
              <option value="video">Video</option>
            </select>
          </label>
          <span />

          {isColorOrGrad && (
            <label className="adm-f col">
              <span>Warna 1</span>
              <input
                type="color"
                value={/^#[0-9a-f]{6}$/i.test(bg.c1) ? bg.c1 : '#1b1c23'}
                onChange={(e) => onChange({ ...bg, c1: e.target.value })}
              />
              <input
                type="text"
                value={bg.c1}
                onChange={(e) => onChange({ ...bg, c1: e.target.value })}
              />
            </label>
          )}

          {bg.type === 'gradient' && (
            <>
              <label className="adm-f col">
                <span>Warna 2</span>
                <input
                  type="color"
                  value={/^#[0-9a-f]{6}$/i.test(bg.c2) ? bg.c2 : '#5a3cff'}
                  onChange={(e) => onChange({ ...bg, c2: e.target.value })}
                />
                <input
                  type="text"
                  value={bg.c2}
                  onChange={(e) => onChange({ ...bg, c2: e.target.value })}
                />
              </label>
              <label className="adm-f">
                <span>Sudut gradien (derajat)</span>
                <input
                  type="number"
                  value={bg.angle}
                  onChange={(e) => onChange({ ...bg, angle: Number(e.target.value) })}
                />
              </label>
            </>
          )}

          {isMedia && (
            <>
              <MediaField
                label={bg.type === 'video' ? 'File video' : 'File foto'}
                value={bg.url || bg.file}
                accept={bg.type === 'video' ? 'video/*' : 'image/*'}
                kind={bg.type === 'video' ? 'video' : 'img'}
                onUploaded={onMediaUploaded}
                onClear={() => onChange({ ...bg, url: '', file: '', media_id: null })}
                onStatus={showStatus}
                onAuthError={onLogout}
              />
              <label className="adm-f">
                <span>Gelapkan latar (0–90 %)</span>
                <input
                  type="number"
                  min={0}
                  max={90}
                  value={bg.dim}
                  onChange={(e) => onChange({ ...bg, dim: Number(e.target.value) })}
                />
              </label>
              <label className="adm-f">
                <span>Blur latar (0–30 px)</span>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={bg.blur}
                  onChange={(e) => onChange({ ...bg, blur: Number(e.target.value) })}
                />
              </label>
            </>
          )}
        </div>
      </section>
    );
  };

  const renderColorInput = (label: string, key: keyof SiteData['colors']) => {
    const val = data.colors[key];
    return (
      <label className="adm-f col" key={key}>
        <span>{label}</span>
        <input
          type="color"
          value={/^#[0-9a-f]{6}$/i.test(val) ? val : '#1b1c23'}
          onChange={(e) =>
            onDataChange({ ...data, colors: { ...data.colors, [key]: e.target.value } })
          }
        />
        <input
          type="text"
          value={val}
          onChange={(e) =>
            onDataChange({ ...data, colors: { ...data.colors, [key]: e.target.value } })
          }
        />
      </label>
    );
  };

  return (
    <div className="adm-shell">
      <header className="adm-top">
        <div className="adm-logo">
          Admin <i>Panel</i>
        </div>
        <div className="adm-tr">
          <span className={`adm-st${statusVisible ? ' on' : ''}${statusError ? ' err' : ''}`}>
            {statusMsg}
          </span>
          <a
            className="adm-btn o"
            href="/rizgraphy/admin"
            onClick={(e) => {
              if (onNavigate && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                onNavigate('/rizgraphy/admin');
              }
            }}
          >
            Kelola RIZGRAPHY ↗
          </a>
          <a className="adm-btn o" href="/" target="_blank" rel="noopener noreferrer">
            Buka situs ↗
          </a>
        </div>
      </header>

      <div className="adm-wrap">
        <nav className="adm-nav" aria-label="Menu Admin">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={tab === id ? 'a' : ''}
              onClick={() => {
                setTab(id);
                window.scrollTo({ top: 0 });
                if (id === 'works') refreshWorksFromApi();
              }}
            >
              {label}
            </button>
          ))}
        </nav>

        <main className="adm-main">
          {/* TAB: PROFIL & HERO */}
          {tab === 'hero' && (
            <section>
              <h1>Profil &amp; Hero</h1>
              <p className="adm-sub">
                Bagian paling atas situs. Tanda *kata* membuat teks tebal / miring berwarna.
              </p>

              <div className="adm-grid">
                <label className="adm-f">
                  <span>Nama (menu atas)</span>
                  <input
                    type="text"
                    value={data.name}
                    onChange={(e) => onDataChange({ ...data, name: e.target.value })}
                  />
                </label>

                <label className="adm-f">
                  <span>Kalimat sapaan</span>
                  <input
                    type="text"
                    placeholder="Halo, saya *Nama*"
                    value={data.hero.hello}
                    onChange={(e) =>
                      onDataChange({ ...data, hero: { ...data.hero, hello: e.target.value } })
                    }
                  />
                </label>

                <label className="adm-f">
                  <span>Judul baris 1</span>
                  <input
                    type="text"
                    value={data.hero.role1}
                    onChange={(e) =>
                      onDataChange({ ...data, hero: { ...data.hero, role1: e.target.value } })
                    }
                  />
                </label>

                <label className="adm-f">
                  <span>Kata miring tipis</span>
                  <input
                    type="text"
                    value={data.hero.cond}
                    onChange={(e) =>
                      onDataChange({ ...data, hero: { ...data.hero, cond: e.target.value } })
                    }
                  />
                </label>

                <label className="adm-f">
                  <span>Judul baris 2</span>
                  <input
                    type="text"
                    value={data.hero.role2}
                    onChange={(e) =>
                      onDataChange({ ...data, hero: { ...data.hero, role2: e.target.value } })
                    }
                  />
                </label>
                <span />

                {[0, 1, 2].map((i) => (
                  <label className="adm-f" key={`pill-${i}`}>
                    <span>Label {i + 1} (kosongkan = sembunyikan)</span>
                    <input
                      type="text"
                      value={data.hero.pills[i] ?? ''}
                      onChange={(e) => {
                        const nextPills = [...data.hero.pills];
                        nextPills[i] = e.target.value;
                        onDataChange({ ...data, hero: { ...data.hero, pills: nextPills } });
                      }}
                    />
                  </label>
                ))}

                {[0, 1].map((i) => {
                  const st = data.hero.stats[i] || { n: 0, suffix: '', label: '' };
                  return (
                    <React.Fragment key={`stat-${i}`}>
                      <label className="adm-f">
                        <span>Angka statistik {i + 1}</span>
                        <input
                          type="number"
                          value={st.n}
                          onChange={(e) => {
                            const nextStats = [...data.hero.stats];
                            nextStats[i] = { ...st, n: Number(e.target.value) };
                            onDataChange({ ...data, hero: { ...data.hero, stats: nextStats } });
                          }}
                        />
                      </label>
                      <label className="adm-f">
                        <span>Akhiran (mis. +)</span>
                        <input
                          type="text"
                          value={st.suffix}
                          onChange={(e) => {
                            const nextStats = [...data.hero.stats];
                            nextStats[i] = { ...st, suffix: e.target.value };
                            onDataChange({ ...data, hero: { ...data.hero, stats: nextStats } });
                          }}
                        />
                      </label>
                      <label className="adm-f w">
                        <span>Keterangan statistik {i + 1}</span>
                        <input
                          type="text"
                          value={st.label}
                          onChange={(e) => {
                            const nextStats = [...data.hero.stats];
                            nextStats[i] = { ...st, label: e.target.value };
                            onDataChange({ ...data, hero: { ...data.hero, stats: nextStats } });
                          }}
                        />
                      </label>
                    </React.Fragment>
                  );
                })}

                <MediaField
                  label="Foto profil (PNG transparan agar menyatu)"
                  value={data.hero.photo_url || data.hero.photo}
                  accept="image/*"
                  kind="img"
                  onUploaded={async (res) => {
                    const latest = latestDataRef.current;
                    const nextData: SiteData = {
                      ...latest,
                      hero: { ...latest.hero, photo_url: res.url, photo: res.url, photo_id: res.id },
                    };
                    onDataChange(nextData);
                    await persistSettingsData(nextData);
                  }}
                  onClear={() =>
                    onDataChange({
                      ...data,
                      hero: { ...data.hero, photo_url: '', photo: '', photo_id: null },
                    })
                  }
                  onStatus={showStatus}
                  onAuthError={onLogout}
                />

                <label className="adm-f w">
                  <span>Kalimat pengantar</span>
                  <textarea
                    rows={3}
                    value={data.intro}
                    onChange={(e) => onDataChange({ ...data, intro: e.target.value })}
                  />
                </label>
              </div>

              <div className="adm-acts" style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className="adm-btn m"
                  disabled={savingKey === 'hero'}
                  onClick={() => handleSaveSettings('hero')}
                >
                  {savingKey === 'hero' ? 'Menyimpan…' : 'Simpan Profil & Hero'}
                </button>
              </div>
            </section>
          )}

          {/* TAB: WARNA */}
          {tab === 'colors' && (
            <section>
              <h1>Warna</h1>
              <p className="adm-sub">
                Berlaku ke seluruh situs, termasuk tombol, label, dan baris proses.
              </p>

              <div className="adm-pre">
                {COLOR_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    className="adm-btn o"
                    onClick={() => onDataChange({ ...data, colors: { ...preset.colors } })}
                  >
                    <span className="adm-sw">
                      {Object.values(preset.colors)
                        .slice(0, 5)
                        .map((hex, idx) => (
                          <s key={idx} style={{ background: hex }} />
                        ))}
                    </span>
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="adm-grid">
                {renderColorInput('Latar utama', 'bg')}
                {renderColorInput('Latar kartu / tombol', 'bg2')}
                {renderColorInput('Warna teks', 'ink')}
                {renderColorInput('Aksen coral (teks miring, label)', 'coral')}
                {renderColorInput('Aksen mint (label, ikon)', 'mint')}
                {renderColorInput('Aksen violet (baris aktif, label)', 'violet')}
              </div>

              <div className="adm-acts" style={{ marginTop: 14 }}>
                <button
                  type="button"
                  className="adm-btn m"
                  disabled={savingKey === 'colors'}
                  onClick={() => handleSaveSettings('colors')}
                >
                  {savingKey === 'colors' ? 'Menyimpan…' : 'Simpan Warna'}
                </button>
              </div>
            </section>
          )}

          {/* TAB: LATAR BELAKANG */}
          {tab === 'bg' && (
            <section>
              <h1>Latar Belakang</h1>
              <p className="adm-sub">
                Atur latar seluruh halaman, atau latar tiap bagian secara terpisah. Video diputar otomatis, senyap, dan berulang.
              </p>

              {renderBgCard(
                'Latar seluruh halaman',
                data.bg,
                (nextBg) => onDataChange({ ...data, bg: nextBg }),
                async (res) => {
                  const latest = latestDataRef.current;
                  const nextData: SiteData = {
                    ...latest,
                    bg: { ...latest.bg, url: res.url, file: res.url, media_id: res.id },
                  };
                  onDataChange(nextData);
                  await persistSettingsData(nextData);
                }
              )}

              <h1 style={{ fontSize: '1.6rem', margin: '26px 0 14px' }}>Latar per bagian</h1>
              {BG_SECTIONS.map(([secKey, secTitle]) =>
                renderBgCard(
                  secTitle,
                  data.secs[secKey] || createDefaultBg(),
                  (nextSecBg) =>
                    onDataChange({
                      ...data,
                      secs: { ...data.secs, [secKey]: nextSecBg },
                    }),
                  async (res) => {
                    const latest = latestDataRef.current;
                    const prevSec = latest.secs[secKey] || createDefaultBg();
                    const nextData: SiteData = {
                      ...latest,
                      secs: {
                        ...latest.secs,
                        [secKey]: { ...prevSec, url: res.url, file: res.url, media_id: res.id },
                      },
                    };
                    onDataChange(nextData);
                    await persistSettingsData(nextData);
                  }
                )
              )}

              <div className="adm-acts" style={{ marginTop: 14 }}>
                <button
                  type="button"
                  className="adm-btn m"
                  disabled={savingKey === 'bg'}
                  onClick={() => handleSaveSettings('bg')}
                >
                  {savingKey === 'bg' ? 'Menyimpan…' : 'Simpan Latar Belakang'}
                </button>
              </div>
            </section>
          )}

          {/* TAB: KARYA */}
          {tab === 'works' && (
            <section>
              <h1>Karya</h1>
              <p className="adm-sub">
                Tiap karya punya foto sampul, video, website, tautan, deskripsi, dan penjelasan. Klik kartu di situs untuk membuka detailnya.
              </p>

              <div className="adm-card">
                <div className="adm-grid" style={{ alignItems: 'end' }}>
                  <label className="adm-f" style={{ marginBottom: 0 }}>
                    <span>Judul bagian</span>
                    <input
                      type="text"
                      value={data.workTitle}
                      onChange={(e) => onDataChange({ ...data, workTitle: e.target.value })}
                    />
                  </label>
                  <div>
                    <button
                      type="button"
                      className="adm-btn m"
                      style={{
                        backgroundColor: '#25d0a4',
                        borderColor: '#25d0a4',
                        color: '#14151a',
                        fontWeight: 700,
                      }}
                      disabled={savingKey === 'workTitle'}
                      onClick={() => handleSaveSettings('workTitle')}
                    >
                      {savingKey === 'workTitle' ? 'Menyimpan…' : 'Simpan Judul'}
                    </button>
                  </div>
                </div>
              </div>

              {data.works.map((w, i) => (
                <section className="adm-card" key={w.id ?? i}>
                  <header>
                    <b>Karya {i + 1}</b>
                    <span>
                      <button
                        type="button"
                        className="adm-ib"
                        aria-label="Naik"
                        disabled={i === 0}
                        onClick={() => handleReorderWork(i, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="adm-ib"
                        aria-label="Turun"
                        disabled={i === data.works.length - 1}
                        onClick={() => handleReorderWork(i, 1)}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="adm-ib"
                        aria-label="Hapus"
                        disabled={savingKey === `work-del-${i}`}
                        onClick={() => handleDeleteWork(i)}
                      >
                        ✕
                      </button>
                    </span>
                  </header>

                  <div className="adm-grid">
                    <label className="adm-f">
                      <span>Judul</span>
                      <input
                        type="text"
                        value={w.title}
                        onChange={(e) => updateWorkField(i, { title: e.target.value })}
                      />
                    </label>

                    <label className="adm-f col">
                      <span>Warna kartu (jika tanpa gambar)</span>
                      <input
                        type="color"
                        value={/^#[0-9a-f]{6}$/i.test(w.color) ? w.color : '#23242c'}
                        onChange={(e) => updateWorkField(i, { color: e.target.value })}
                      />
                      <input
                        type="text"
                        value={w.color}
                        onChange={(e) => updateWorkField(i, { color: e.target.value })}
                      />
                    </label>

                    <label className="adm-f w">
                      <span>Deskripsi singkat</span>
                      <input
                        type="text"
                        value={w.desc}
                        onChange={(e) => updateWorkField(i, { desc: e.target.value })}
                      />
                    </label>

                    <label className="adm-f w">
                      <span>Penjelasan lengkap</span>
                      <textarea
                        rows={5}
                        value={w.long}
                        onChange={(e) => updateWorkField(i, { long: e.target.value })}
                      />
                    </label>

                    <MediaField
                      label="Foto sampul"
                      value={w.cover_url || w.cover}
                      accept="image/*"
                      kind="img"
                      onUploaded={async (res) => {
                        await persistWorkAtIndex(i, {
                          cover_url: res.url,
                          cover: res.url,
                          cover_id: res.id,
                          cover_media_id: res.id,
                        });
                      }}
                      onClear={() =>
                        updateWorkField(i, {
                          cover_url: '',
                          cover: '',
                          cover_id: null,
                          cover_media_id: null,
                        })
                      }
                      onStatus={showStatus}
                      onAuthError={onLogout}
                    />

                    <MediaField
                      label="Video"
                      value={w.video_url || w.video}
                      accept="video/*"
                      kind="video"
                      onUploaded={async (res) => {
                        await persistWorkAtIndex(i, {
                          video_url: res.url,
                          video: res.url,
                          video_id: res.id,
                          video_media_id: res.id,
                        });
                      }}
                      onClear={() =>
                        updateWorkField(i, {
                          video_url: '',
                          video: '',
                          video_id: null,
                          video_media_id: null,
                        })
                      }
                      onStatus={showStatus}
                      onAuthError={onLogout}
                    />

                    <label className="adm-f">
                      <span>Link website</span>
                      <input
                        type="url"
                        placeholder="https://…"
                        value={w.site_url || w.site || ''}
                        onChange={(e) =>
                          updateWorkField(i, { site_url: e.target.value, site: e.target.value })
                        }
                      />
                    </label>

                    <label className="adm-f">
                      <span>Link tambahan</span>
                      <input
                        type="url"
                        placeholder="https://… (Behance, Figma, dll.)"
                        value={w.link_url || w.link || ''}
                        onChange={(e) =>
                          updateWorkField(i, { link_url: e.target.value, link: e.target.value })
                        }
                      />
                    </label>

                    <label className="adm-f">
                      <span>Teks tombol link tambahan</span>
                      <input
                        type="text"
                        value={w.link_label || w.linkLabel || ''}
                        onChange={(e) =>
                          updateWorkField(i, {
                            link_label: e.target.value,
                            linkLabel: e.target.value,
                          })
                        }
                      />
                    </label>

                    <label className="adm-f">
                      <span>Bentuk kartu</span>
                      <select
                        value={w.ratio}
                        onChange={(e) => updateWorkField(i, { ratio: e.target.value })}
                      >
                        <option value="4/5">4/5</option>
                        <option value="1/1">1/1</option>
                        <option value="16/10">16/10</option>
                        <option value="3/4">3/4</option>
                      </select>
                    </label>

                    <label className="adm-f">
                      <span>Status publikasi</span>
                      <select
                        value={w.is_published === false ? '0' : '1'}
                        onChange={(e) =>
                          updateWorkField(i, { is_published: e.target.value === '1' })
                        }
                      >
                        <option value="1">Publikasikan di situs</option>
                        <option value="0">Draf (sembunyikan)</option>
                      </select>
                    </label>
                  </div>

                  <div className="adm-acts" style={{ marginTop: 8 }}>
                    <button
                      type="button"
                      className="adm-btn m"
                      style={{
                        backgroundColor: '#25d0a4',
                        borderColor: '#25d0a4',
                        color: '#14151a',
                        fontWeight: 700,
                      }}
                      disabled={savingKey === `work-${i}`}
                      onClick={() => handleSaveWork(i)}
                    >
                      {savingKey === `work-${i}` ? 'Menyimpan…' : 'Simpan Karya'}
                    </button>
                  </div>
                </section>
              ))}

              <div className="adm-acts">
                <button
                  type="button"
                  className="adm-btn m"
                  disabled={savingKey === 'work-add'}
                  onClick={handleAddWork}
                >
                  {savingKey === 'work-add' ? 'Menambahkan…' : '+ Tambah'}
                </button>
              </div>
            </section>
          )}

          {/* TAB: TENTANG & PROSES */}
          {tab === 'about' && (
            <section>
              <h1>Tentang &amp; Proses</h1>
              <p className="adm-sub">Teks tentang, tombol CV, dan langkah kerja.</p>

              <label className="adm-f w">
                <span>Paragraf tentang</span>
                <textarea
                  rows={6}
                  value={data.about}
                  onChange={(e) => onDataChange({ ...data, about: e.target.value })}
                />
              </label>

              <div className="adm-grid">
                <label className="adm-f">
                  <span>Teks tombol CV</span>
                  <input
                    type="text"
                    value={data.cv.label}
                    onChange={(e) =>
                      onDataChange({ ...data, cv: { ...data.cv, label: e.target.value } })
                    }
                  />
                </label>
                <span />

                <MediaField
                  label="File CV (PDF)"
                  value={data.cv.url || data.cv.file}
                  accept=".pdf,.doc,.docx"
                  kind="doc"
                  onUploaded={async (res) => {
                    const latest = latestDataRef.current;
                    const nextData: SiteData = {
                      ...latest,
                      cv: { ...latest.cv, url: res.url, file: res.url, media_id: res.id },
                    };
                    onDataChange(nextData);
                    await persistSettingsData(nextData);
                  }}
                  onClear={() =>
                    onDataChange({
                      ...data,
                      cv: { ...data.cv, url: '', file: '', media_id: null },
                    })
                  }
                  onStatus={showStatus}
                  onAuthError={onLogout}
                />
              </div>

              <div className="adm-acts" style={{ marginBottom: 24 }}>
                <button
                  type="button"
                  className="adm-btn m"
                  disabled={savingKey === 'about'}
                  onClick={() => handleSaveSettings('about')}
                >
                  {savingKey === 'about' ? 'Menyimpan…' : 'Simpan Tentang & CV'}
                </button>
              </div>

              <h1 style={{ fontSize: '1.6rem', margin: '26px 0 14px' }}>Proses kerja</h1>
              {data.process.map((step, i) => (
                <section className="adm-card" key={step.id ?? i}>
                  <header>
                    <b>Langkah {i + 1}</b>
                    <span>
                      <button
                        type="button"
                        className="adm-ib"
                        aria-label="Naik"
                        disabled={i === 0}
                        onClick={() => moveProcessItem(i, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="adm-ib"
                        aria-label="Turun"
                        disabled={i === data.process.length - 1}
                        onClick={() => moveProcessItem(i, 1)}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="adm-ib"
                        aria-label="Hapus"
                        onClick={() => {
                          if (!window.confirm('Hapus langkah ini?')) return;
                          onDataChange({
                            ...data,
                            process: data.process.filter((_, idx) => idx !== i),
                          });
                        }}
                      >
                        ✕
                      </button>
                    </span>
                  </header>

                  <div className="adm-grid">
                    <label className="adm-f">
                      <span>Judul</span>
                      <input
                        type="text"
                        value={step.title || step.t || ''}
                        onChange={(e) =>
                          updateProcessItem(i, { title: e.target.value, t: e.target.value })
                        }
                      />
                    </label>
                    <label className="adm-f">
                      <span>Keterangan (pisahkan dengan " / ")</span>
                      <input
                        type="text"
                        value={step.description || step.d || ''}
                        onChange={(e) =>
                          updateProcessItem(i, {
                            description: e.target.value,
                            d: e.target.value,
                          })
                        }
                      />
                    </label>
                  </div>
                </section>
              ))}

              <div className="adm-acts">
                <button
                  type="button"
                  className="adm-btn o"
                  onClick={() =>
                    onDataChange({
                      ...data,
                      process: [
                        ...data.process,
                        { t: 'Langkah baru', title: 'Langkah baru', d: '', description: '' },
                      ],
                    })
                  }
                >
                  + Tambah
                </button>
                <button
                  type="button"
                  className="adm-btn m"
                  disabled={savingKey === 'process'}
                  onClick={handleSaveProcess}
                >
                  {savingKey === 'process' ? 'Menyimpan…' : 'Simpan Proses Kerja'}
                </button>
              </div>
            </section>
          )}

          {/* TAB: KONTAK & SOSIAL */}
          {tab === 'contact' && (
            <section>
              <h1>Kontak &amp; Sosial</h1>
              <p className="adm-sub">Dua tombol besar, info kontak, dan tautan sosial.</p>

              <div className="adm-grid">
                <label className="adm-f">
                  <span>Label kecil</span>
                  <input
                    type="text"
                    value={data.contact.eyebrow}
                    onChange={(e) =>
                      onDataChange({
                        ...data,
                        contact: { ...data.contact, eyebrow: e.target.value },
                      })
                    }
                  />
                </label>

                <label className="adm-f">
                  <span>Judul besar</span>
                  <input
                    type="text"
                    value={data.contact.title}
                    onChange={(e) =>
                      onDataChange({
                        ...data,
                        contact: { ...data.contact, title: e.target.value },
                      })
                    }
                  />
                </label>

                <label className="adm-f">
                  <span>Teks tombol 1</span>
                  <input
                    type="text"
                    value={data.contact.b1}
                    onChange={(e) =>
                      onDataChange({ ...data, contact: { ...data.contact, b1: e.target.value } })
                    }
                  />
                </label>

                <label className="adm-f">
                  <span>Link tombol 1</span>
                  <input
                    type="text"
                    placeholder="mailto:… / https://…"
                    value={data.contact.u1}
                    onChange={(e) =>
                      onDataChange({ ...data, contact: { ...data.contact, u1: e.target.value } })
                    }
                  />
                </label>

                <label className="adm-f">
                  <span>Teks tombol 2</span>
                  <input
                    type="text"
                    value={data.contact.b2}
                    onChange={(e) =>
                      onDataChange({ ...data, contact: { ...data.contact, b2: e.target.value } })
                    }
                  />
                </label>

                <label className="adm-f">
                  <span>Link tombol 2</span>
                  <input
                    type="text"
                    value={data.contact.u2}
                    onChange={(e) =>
                      onDataChange({ ...data, contact: { ...data.contact, u2: e.target.value } })
                    }
                  />
                </label>

                <label className="adm-f">
                  <span>Email</span>
                  <input
                    type="text"
                    value={data.contact.email}
                    onChange={(e) =>
                      onDataChange({
                        ...data,
                        contact: { ...data.contact, email: e.target.value },
                      })
                    }
                  />
                </label>

                <label className="adm-f">
                  <span>Telepon</span>
                  <input
                    type="text"
                    value={data.contact.phone}
                    onChange={(e) =>
                      onDataChange({
                        ...data,
                        contact: { ...data.contact, phone: e.target.value },
                      })
                    }
                  />
                </label>

                <label className="adm-f w">
                  <span>Teks kredit bawah</span>
                  <textarea
                    rows={3}
                    value={data.credit}
                    onChange={(e) => onDataChange({ ...data, credit: e.target.value })}
                  />
                </label>
              </div>

              <div className="adm-acts" style={{ marginBottom: 24 }}>
                <button
                  type="button"
                  className="adm-btn m"
                  disabled={savingKey === 'contact'}
                  onClick={() => handleSaveSettings('contact')}
                >
                  {savingKey === 'contact' ? 'Menyimpan…' : 'Simpan Kontak & Kredit'}
                </button>
              </div>

              <h1 style={{ fontSize: '1.6rem', margin: '26px 0 14px' }}>Sosial media</h1>
              {data.socials.map((soc, i) => (
                <section className="adm-card" key={soc.id ?? i}>
                  <header>
                    <b>Akun {i + 1}</b>
                    <span>
                      <button
                        type="button"
                        className="adm-ib"
                        aria-label="Naik"
                        disabled={i === 0}
                        onClick={() => moveSocialItem(i, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="adm-ib"
                        aria-label="Turun"
                        disabled={i === data.socials.length - 1}
                        onClick={() => moveSocialItem(i, 1)}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="adm-ib"
                        aria-label="Hapus"
                        onClick={() => {
                          if (!window.confirm('Hapus akun sosial ini?')) return;
                          onDataChange({
                            ...data,
                            socials: data.socials.filter((_, idx) => idx !== i),
                          });
                        }}
                      >
                        ✕
                      </button>
                    </span>
                  </header>

                  <div className="adm-grid">
                    <label className="adm-f">
                      <span>Platform</span>
                      <input
                        type="text"
                        value={soc.name || soc.n || ''}
                        onChange={(e) =>
                          updateSocialItem(i, { name: e.target.value, n: e.target.value })
                        }
                      />
                    </label>
                    <label className="adm-f">
                      <span>Handle</span>
                      <input
                        type="text"
                        value={soc.handle || soc.h || ''}
                        onChange={(e) =>
                          updateSocialItem(i, { handle: e.target.value, h: e.target.value })
                        }
                      />
                    </label>
                    <label className="adm-f w">
                      <span>Link</span>
                      <input
                        type="url"
                        value={soc.url || soc.u || ''}
                        onChange={(e) =>
                          updateSocialItem(i, { url: e.target.value, u: e.target.value })
                        }
                      />
                    </label>
                  </div>
                </section>
              ))}

              <div className="adm-acts">
                <button
                  type="button"
                  className="adm-btn o"
                  onClick={() =>
                    onDataChange({
                      ...data,
                      socials: [
                        ...data.socials,
                        { n: 'Platform', name: 'Platform', h: '@handle', handle: '@handle', u: '', url: '' },
                      ],
                    })
                  }
                >
                  + Tambah
                </button>
                <button
                  type="button"
                  className="adm-btn m"
                  disabled={savingKey === 'socials'}
                  onClick={handleSaveSocials}
                >
                  {savingKey === 'socials' ? 'Menyimpan…' : 'Simpan Sosial Media'}
                </button>
              </div>
            </section>
          )}

          {/* TAB: AKUN & SERVER */}
          {tab === 'account' && (
            <section>
              <h1>Akun &amp; Server</h1>
              <p className="adm-sub">
                Kelola password akun admin, periksa kesehatan API produksi, dan kelola sesi autentikasi.
              </p>

              {/* Kesehatan Server */}
              <section className="adm-card">
                <header>
                  <b>Kesehatan Server Backend</b>
                  <button
                    type="button"
                    className="adm-btn o"
                    disabled={healthState.loading}
                    onClick={checkServerHealth}
                  >
                    {healthState.loading ? 'Memeriksa…' : 'Cek Kesehatan Server'}
                  </button>
                </header>
                <div className="adm-note" style={{ marginBottom: 0 }}>
                  <div>
                    Endpoint API: <code>{API_BASE}</code>
                  </div>
                  <div style={{ marginTop: 8 }}>
                    Status API:{' '}
                    <strong style={{ color: healthState.success ? 'var(--mint)' : 'var(--coral)' }}>
                      {healthState.loading
                        ? 'Memeriksa koneksi…'
                        : healthState.success
                        ? 'Backend Connected'
                        : 'Backend Connection Error'}
                    </strong>
                  </div>
                  <div style={{ marginTop: 4 }}>
                    Database MySQL:{' '}
                    <strong style={{ color: healthState.database ? 'var(--mint)' : 'var(--coral)' }}>
                      {healthState.database ? 'Terhubung' : 'Tidak Terhubung'}
                    </strong>
                  </div>
                  {healthState.message && (
                    <div style={{ marginTop: 6, color: 'var(--muted)' }}>
                      Pesan: {healthState.message}
                    </div>
                  )}
                </div>
              </section>

              {/* Ganti Password */}
              <section className="adm-card">
                <header>
                  <b>Ganti Password Admin</b>
                </header>
                <form onSubmit={handlePasswordChange}>
                  <div className="adm-grid">
                    <label className="adm-f w">
                      <span>Password Lama</span>
                      <input
                        type="password"
                        required
                        autoComplete="current-password"
                        value={oldPassword}
                        onChange={(e) => setOldPassword(e.target.value)}
                      />
                    </label>
                    <label className="adm-f">
                      <span>Password Baru</span>
                      <input
                        type="password"
                        required
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                      />
                    </label>
                    <label className="adm-f">
                      <span>Konfirmasi Password Baru</span>
                      <input
                        type="password"
                        required
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                      />
                    </label>
                  </div>
                  <div className="adm-acts">
                    <button
                      type="submit"
                      className="adm-btn m"
                      disabled={savingKey === 'password'}
                    >
                      {savingKey === 'password' ? 'Mengubah…' : 'Simpan Password Baru'}
                    </button>
                  </div>
                </form>
              </section>

              {/* Logout */}
              <section className="adm-card">
                <header>
                  <b>Sesi Autentikasi</b>
                </header>
                <p className="adm-sub" style={{ marginBottom: 16 }}>
                  Akhiri sesi Bearer token saat ini dan kembali ke halaman login admin.
                </p>
                <div className="adm-acts">
                  <button
                    type="button"
                    className="adm-btn d"
                    onClick={async () => {
                      await api.logout();
                      onLogout();
                    }}
                  >
                    Logout dari Control Panel
                  </button>
                </div>
              </section>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
