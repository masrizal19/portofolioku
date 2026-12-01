import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MAX_UPLOAD_SIZE, api } from '../services/api';
import {
  DEFAULT_RIZ_DATA,
  RIZ_COVER_RATIO_OPTIONS,
  RIZ_STORAGE_KEY,
  RizCategory,
  RizCoverRatio,
  RizData,
  RizFolder,
  RizItem,
  RizSiteConfig,
  buildZipBlob,
  extractVideoThumb,
  fetchRizData,
  formatFolderCount,
  getFolderCover,
  getRizKids,
  getRizTree,
  idbDeleteMedia,
  idbGetMedia,
  idbPutMedia,
  normalizeCoverRatio,
  normalizeRizCategories,
  persistRizData,
  resizeImageBlob,
  resolveRizMediaUrl,
  slugifyRiz,
  uid,
} from '../data/rizgraphy';

interface RizgraphyAdminProps {
  onNavigate: (targetPath: '/' | '/admin' | '/rizgraphy' | '/rizgraphy/admin' | '/admin/rizgraphy') => void;
}

type AdminTab = 'drive' | 'cat' | 'set' | 'pub';
type ViewMode = 'grid' | 'list';
type SortKey = 'orig' | 'name' | 'new' | 'size' | 'type';

interface ClipboardState {
  mode: 'copy' | 'cut';
  files: string[];
  folders: string[];
}

type ModalState =
  | null
  | { kind: 'folder'; id?: string; parent: string }
  | { kind: 'file'; itemId: string }
  | { kind: 'move'; targetKind: 'f' | 'i'; targetId: string }
  | { kind: 'rename'; targetKind: 'f' | 'i'; targetId: string; initial: string };

interface ContextMenuState {
  x: number;
  y: number;
  targetKind: 'f' | 'i' | 'e';
  targetId: string;
}

interface UploadProgressState {
  active: boolean;
  currentIndex: number;
  totalCount: number;
  fileName: string;
  percent: number;
  done: boolean;
  statusText: string;
}

const VIS_LABELS: Record<RizFolder['vis'], string> = {
  public: 'Publik',
  link: 'Tautan',
  private: 'Privat',
};

function RizAdminThumb({ value, fallback }: { value?: string; fallback: React.ReactNode }) {
  const [src, setSrc] = useState<string>('');

  useEffect(() => {
    let active = true;
    if (!value) {
      setSrc('');
      return;
    }
    resolveRizMediaUrl(value).then((u) => {
      if (active) setSrc(u);
    });
    return () => {
      active = false;
    };
  }, [value]);

  if (!value || !src) return <>{fallback}</>;
  return <img src={src} alt="" referrerPolicy="no-referrer" />;
}

function RizAdminPreviewVideo({ value }: { value: string }) {
  const [src, setSrc] = useState<string>('');

  useEffect(() => {
    let active = true;
    resolveRizMediaUrl(value).then((u) => {
      if (active) setSrc(u);
    });
    return () => {
      active = false;
    };
  }, [value]);

  if (!src) return null;
  return <video src={src} controls playsInline />;
}

function formatSize(bytes?: number): string {
  if (!bytes) return '—';
  if (bytes > 1e6) return `${(bytes / 1e6).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

function formatDateShort(ts?: number): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export default function RizgraphyAdmin({ onNavigate }: RizgraphyAdminProps) {
  const [data, setData] = useState<RizData>(DEFAULT_RIZ_DATA);
  const [tab, setTab] = useState<AdminTab>('drive');
  const [curFolderId, setCurFolderId] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    try {
      return localStorage.getItem('riz_vm') === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const [sortKey, setSortKey] = useState<SortKey>('orig');
  const [clipboard, setClipboard] = useState<ClipboardState | null>(null);
  const [modal, setModal] = useState<ModalState>(null);
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [storageInfo, setStorageInfo] = useState('Menghitung penyimpanan…');

  // Toast & upload progress state
  const [toastMsg, setToastMsg] = useState('');
  const [toastOn, setToastOn] = useState(false);
  const [toastKeep, setToastKeep] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<UploadProgressState | null>(null);

  // Modal form inputs
  const [folderName, setFolderName] = useState('');
  const [folderDesc, setFolderDesc] = useState('');
  const [folderCat, setFolderCat] = useState('');
  const [folderDate, setFolderDate] = useState('');
  const [folderVis, setFolderVis] = useState<RizFolder['vis']>('public');
  const [folderRatio, setFolderRatio] = useState<RizCoverRatio>('1/1.02');

  const [fileNameInput, setFileNameInput] = useState('');
  const [fileCapInput, setFileCapInput] = useState('');
  const [fileFolderInput, setFileFolderInput] = useState('');

  const [moveTargetId, setMoveTargetId] = useState('');
  const [renameInput, setRenameInput] = useState('');

  // Category CRUD state
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [modalQuickCategory, setModalQuickCategory] = useState('');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatName, setEditingCatName] = useState('');
  const [isMutatingCategory, setIsMutatingCategory] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const heroInputRef = useRef<HTMLInputElement>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const uploadHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (msg: string, keep = false) => {
    setToastMsg(msg);
    setToastKeep(keep);
    setToastOn(true);
  };

  useEffect(() => {
    if (!toastOn || toastKeep) return;
    const t = setTimeout(() => setToastOn(false), 2400);
    return () => clearTimeout(t);
  }, [toastOn, toastKeep, toastMsg]);

  useEffect(() => {
    let active = true;
    const prevTitle = document.title;
    document.title = 'RIZGRAPHY — Admin';

    try {
      navigator.storage?.persist?.();
    } catch {
      // Ignore storage persistence errors
    }

    fetchRizData().then((loaded) => {
      if (active) setData(loaded);
    });

    return () => {
      active = false;
      document.title = prevTitle;
      if (uploadHideTimerRef.current) {
        clearTimeout(uploadHideTimerRef.current);
      }
    };
  }, []);

  // Storage quota check on Publish tab
  useEffect(() => {
    if (tab !== 'pub') return;
    if (navigator.storage?.estimate) {
      navigator.storage.estimate().then((est) => {
        const fmt = (n = 0) => (n > 1e9 ? `${(n / 1e9).toFixed(2)} GB` : `${(n / 1e6).toFixed(1)} MB`);
        setStorageInfo(
          `Penyimpanan browser: terpakai ${fmt(est.usage)} dari kuota sekitar ${fmt(est.quota)}.`
        );
      });
    } else {
      setStorageInfo('Penyimpanan browser aktif.');
    }
  }, [tab, data]);

  const commitData = (updater: RizData | ((prev: RizData) => RizData)) => {
    const next = typeof updater === 'function' ? updater(dataRef.current) : updater;
    dataRef.current = next;
    setData(next);
    persistRizData(next);
  };

  const folderById = (id: string) => data.folders.find((f) => f.id === id);

  const findItem = (itemId: string): { item: RizItem; folder: RizFolder } | null => {
    for (const f of dataRef.current.folders) {
      const it = f.items.find((i) => i.id === itemId);
      if (it) return { item: it, folder: f };
    }
    return null;
  };

  const currentFolder = curFolderId ? folderById(curFolderId) : undefined;

  const breadcrumbs = useMemo(() => {
    const list: RizFolder[] = [];
    let f = curFolderId ? data.folders.find((x) => x.id === curFolderId) : undefined;
    while (f) {
      list.unshift(f);
      f = f.parent ? data.folders.find((x) => x.id === f!.parent) : undefined;
    }
    return list;
  }, [curFolderId, data.folders]);

  const sortItems = (items: RizItem[]) => {
    return [...items].sort((x, y) => {
      if (sortKey === 'new') return (y.at || 0) - (x.at || 0);
      if (sortKey === 'size') return (y.size || 0) - (x.size || 0);
      if (sortKey === 'type') return x.type.localeCompare(y.type) || x.name.localeCompare(y.name);
      if (sortKey === 'name') return x.name.localeCompare(y.name, undefined, { numeric: true });
      return 0;
    });
  };

  const getPublicShareLink = (f: RizFolder) => {
    const base =
      typeof window !== 'undefined' ? `${window.location.origin}/rizgraphy` : '/rizgraphy';
    return `${base}#/p/${f.slug}`;
  };

  // ---------- Modal Openers ----------
  const openFolderModal = (id?: string, parent = curFolderId) => {
    const existing = id ? folderById(id) : undefined;
    setFolderName(existing?.name || '');
    setFolderDesc(existing?.desc || '');
    setFolderCat(existing?.cat || '');
    setFolderDate(existing?.date || new Date().toISOString().slice(0, 10));
    setFolderVis(existing?.vis || 'public');
    setFolderRatio(existing?.cover_ratio || '1/1.02');
    setModalQuickCategory('');
    setModal({ kind: 'folder', id, parent });
  };

  const openFileModal = (itemId: string) => {
    const found = findItem(itemId);
    if (!found) return;
    setFileNameInput(found.item.name);
    setFileCapInput(found.item.cap || '');
    setFileFolderInput(found.folder.id);
    setModal({ kind: 'file', itemId });
  };

  const openMoveModal = (targetKind: 'f' | 'i', targetId: string) => {
    const firstDest =
      targetKind === 'f'
        ? ''
        : dataRef.current.folders.find((f) => f.id !== curFolderId)?.id ||
          dataRef.current.folders[0]?.id ||
          '';
    setMoveTargetId(firstDest);
    setModal({ kind: 'move', targetKind, targetId });
  };

  const openRenameModal = (targetKind: 'f' | 'i', targetId: string, initial: string) => {
    setRenameInput(initial);
    setModal({ kind: 'rename', targetKind, targetId, initial });
  };

  // ---------- Media Upload (Chunked 1.5 MB up to 5000 MB + Smooth 5%->100% Progress) ----------
  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const folder = dataRef.current.folders.find((f) => f.id === curFolderId);
    if (!folder) {
      showToast('Buka folder dulu');
      return;
    }
    const rawFiles = Array.from(fileList).filter((x) => /^(image|video)\//.test(x.type));
    if (!rawFiles.length) {
      showToast('Pilih file foto atau video');
      return;
    }

    const oversized = rawFiles.find((f) => f.size > MAX_UPLOAD_SIZE);
    if (oversized) {
      showToast(`"${oversized.name}" melebihi batas maksimal 5000 MB (5 GB).`);
      return;
    }

    if (uploadHideTimerRef.current) {
      clearTimeout(uploadHideTimerRef.current);
      uploadHideTimerRef.current = null;
    }

    let n = 0;
    let uploadedAny = false;

    for (const file of rawFiles) {
      n += 1;
      const fileIndex = n;
      const totalCount = rawFiles.length;
      const isVideo = file.type.startsWith('video/');
      const itemId = uid();

      let currentPct = 5;
      const updateProgress = (pct: number, statusText: string, done = false) => {
        currentPct = Math.max(5, Math.min(100, Math.round(pct)));
        setUploadProgress({
          active: true,
          currentIndex: fileIndex,
          totalCount,
          fileName: file.name,
          percent: currentPct,
          done,
          statusText,
        });
      };

      updateProgress(5, `Mengunggah ${fileIndex}/${totalCount}…`);

      // Smooth stepped progression (5% -> 10% -> 15% ...) during active transfer/processing
      const trickleTimer = setInterval(() => {
        if (currentPct < 80) {
          const next = Math.min(80, currentPct + 5);
          updateProgress(next, `Mengunggah ${fileIndex}/${totalCount}…`);
        }
      }, 140);

      try {
        let mediaRef = '';
        let mediaId: string | number | null = null;
        let thumbRef = '';

        // Try backend chunked/direct upload first (1.5 MB chunks up to 5000 MB)
        try {
          const uploaded = await api.uploadMedia(file, (pct) => {
            const scaled = Math.max(currentPct, Math.min(90, Math.round(5 + pct * 0.85)));
            updateProgress(scaled, `Mengunggah ${fileIndex}/${totalCount}…`);
          });
          if (uploaded?.url) {
            mediaRef = uploaded.url;
            mediaId = uploaded.id ?? null;
          }
        } catch {
          mediaRef = '';
        }

        if (!mediaRef) {
          updateProgress(Math.max(currentPct, 45), 'Memproses media…');
          let mediaBlob: Blob = file;
          let thumbBlob: Blob | null = null;
          if (isVideo) {
            thumbBlob = await extractVideoThumb(file);
          } else {
            const [resized, thumb] = await Promise.all([
              resizeImageBlob(file, 2400, 0.86),
              resizeImageBlob(file, 800, 0.8),
            ]);
            mediaBlob = resized;
            thumbBlob = thumb;
          }
          updateProgress(Math.max(currentPct, 75), 'Menyimpan media…');
          await idbPutMedia(`m${itemId}`, mediaBlob, file.name);
          mediaRef = `idb:m${itemId}`;
          if (thumbBlob) {
            await idbPutMedia(`t${itemId}`, thumbBlob, 'thumb');
            thumbRef = `idb:t${itemId}`;
          }
        } else if (isVideo) {
          const thumbBlob = await extractVideoThumb(file);
          if (thumbBlob) {
            await idbPutMedia(`t${itemId}`, thumbBlob, 'thumb');
            thumbRef = `idb:t${itemId}`;
          }
        }

        clearInterval(trickleTimer);
        updateProgress(92, 'Menyimpan ke database…');

        const newItem: RizItem = {
          id: itemId,
          type: isVideo ? 'video' : 'image',
          media: mediaRef,
          thumb: thumbRef,
          name: file.name,
          cap: '',
          size: file.size,
          at: Date.now(),
        };

        if (!mediaRef.startsWith('idb:')) {
          api
            .uploadRizgraphyItem({
              folder_id: curFolderId,
              id: newItem.id,
              type: newItem.type,
              media: newItem.media,
              media_id: mediaId,
              thumb: newItem.thumb,
              name: newItem.name,
              cap: newItem.cap,
              size: newItem.size,
              at: newItem.at,
            })
            .catch(() => {});
        }

        commitData((prev) => ({
          ...prev,
          folders: prev.folders.map((f) =>
            f.id === curFolderId ? { ...f, items: [...f.items, newItem] } : f
          ),
        }));

        uploadedAny = true;
        updateProgress(100, 'Tersimpan ke database ✓', true);
        if (fileIndex < totalCount) {
          await new Promise((r) => setTimeout(r, 280));
        }
      } catch {
        clearInterval(trickleTimer);
        showToast(`Gagal: ${file.name}`);
      }
    }

    if (uploadedAny) {
      uploadHideTimerRef.current = setTimeout(() => {
        setUploadProgress(null);
      }, 1700);
    } else {
      setUploadProgress(null);
    }
  };

  const handleHeroUpload = async (file: File) => {
    try {
      let heroRef = '';
      try {
        const uploaded = await api.uploadMedia(file);
        if (uploaded?.url) heroRef = uploaded.url;
      } catch {
        heroRef = '';
      }

      if (!heroRef) {
        const resized = await resizeImageBlob(file, 2400, 0.86);
        const hid = `h${uid()}`;
        await idbPutMedia(hid, resized, file.name);
        heroRef = `idb:${hid}`;
      }

      await idbDeleteMedia(dataRef.current.site.hero);
      commitData((prev) => ({
        ...prev,
        site: { ...prev.site, hero: heroRef },
      }));
      showToast('Foto beranda diperbarui ✓');
    } catch {
      showToast('Gagal mengunggah foto beranda');
    }
  };

  // ---------- Clipboard, Duplicate, Delete ----------
  const duplicateBlobRef = async (ref?: string): Promise<string> => {
    if (!ref || !ref.startsWith('idb:')) return ref || '';
    const entry = await idbGetMedia(ref.slice(4));
    if (!entry) return '';
    const newId = `${ref[4]}${uid()}`;
    await idbPutMedia(newId, entry.blob, entry.name || 'media');
    return `idb:${newId}`;
  };

  const duplicateItem = async (item: RizItem, appendSuffix: boolean): Promise<RizItem> => ({
    ...item,
    id: uid(),
    media: await duplicateBlobRef(item.media),
    thumb: await duplicateBlobRef(item.thumb),
    name: appendSuffix ? item.name.replace(/(\.[^.]+)?$/, ' (salinan)$1') : item.name,
    at: Date.now(),
  });

  const deleteItemsFromFolder = async (folder: RizFolder, ids: Set<string>): Promise<RizFolder> => {
    for (const it of folder.items.filter((i) => ids.has(i.id))) {
      await idbDeleteMedia(it.media);
      await idbDeleteMedia(it.thumb);
    }
    const remaining = folder.items.filter((i) => !ids.has(i.id));
    return {
      ...folder,
      items: remaining,
      cover: remaining.some((i) => i.id === folder.cover) ? folder.cover : '',
    };
  };

  const handleDeleteFolder = async (id: string) => {
    const f = folderById(id);
    if (!f) return;
    if (!window.confirm(`Hapus folder "${f.name}" beserta isi dan subfoldernya?`)) return;

    const treeFolders = getRizTree(dataRef.current.folders, f);
    for (const x of treeFolders) {
      for (const it of x.items) {
        await idbDeleteMedia(it.media);
        await idbDeleteMedia(it.thumb);
      }
    }
    const treeIds = new Set(treeFolders.map((x) => x.id));
    commitData((prev) => ({
      ...prev,
      folders: prev.folders.filter((x) => !treeIds.has(x.id)),
    }));
    if (treeIds.has(curFolderId)) {
      setCurFolderId(f.parent);
    }
  };

  const handleDeleteSelected = async () => {
    if (!selectedIds.size) return;
    if (!window.confirm(`Hapus ${selectedIds.size} file?`)) return;
    const nextFolders: RizFolder[] = [];
    for (const f of dataRef.current.folders) {
      const toRemove = new Set(f.items.filter((i) => selectedIds.has(i.id)).map((i) => i.id));
      nextFolders.push(toRemove.size ? await deleteItemsFromFolder(f, toRemove) : f);
    }
    setSelectedIds(new Set());
    commitData((prev) => ({ ...prev, folders: nextFolders }));
  };

  const handleSetClipboard = (mode: 'copy' | 'cut', kind: 'f' | 'i', id: string) => {
    if (kind === 'f') {
      const next: ClipboardState = { mode, files: [], folders: [id] };
      setClipboard(next);
      showToast(`${mode === 'cut' ? 'Dipotong' : 'Disalin'}: 1 item`);
    } else {
      const ids = !id || selectedIds.has(id) ? Array.from(selectedIds) : [id];
      if (!ids.length) {
        showToast('Pilih file dulu');
        return;
      }
      setClipboard({ mode, files: ids, folders: [] });
      showToast(`${mode === 'cut' ? 'Dipotong' : 'Disalin'}: ${ids.length} item`);
    }
  };

  const handlePaste = async (targetKind: 'f' | 'i' | 'e', targetId: string) => {
    if (!clipboard) {
      showToast('Clipboard kosong');
      return;
    }
    const destFolderId = targetKind === 'f' ? targetId : curFolderId;
    let count = 0;
    let nextFolders = structuredClone(dataRef.current.folders) as RizFolder[];

    for (const fid of clipboard.folders) {
      const f = nextFolders.find((x) => x.id === fid);
      if (!f) continue;
      if (clipboard.mode === 'cut') {
        if (getRizTree(nextFolders, f).some((x) => x.id === destFolderId)) {
          showToast('Folder tidak bisa dipindah ke dalam dirinya');
          return;
        }
        f.parent = destFolderId || '';
      } else {
        const cloneSubtree = async (src: RizFolder, parentId: string, sameParent: boolean) => {
          const kids = getRizKids(nextFolders, src.id);
          const newId = uid();
          const newFolder: RizFolder = {
            ...structuredClone(src),
            id: newId,
            parent: parentId,
            slug: `${slugifyRiz(src.name)}-${newId.slice(-4)}`,
            name: sameParent ? `${src.name} (salinan)` : src.name,
            cover: '',
            items: [],
          };
          const idMap: Record<string, string> = {};
          for (const it of src.items) {
            const dup = await duplicateItem(it, false);
            idMap[it.id] = dup.id;
            newFolder.items.push(dup);
          }
          newFolder.cover = idMap[src.cover] || '';
          nextFolders.push(newFolder);
          for (const kid of kids) {
            await cloneSubtree(kid, newId, false);
          }
        };
        await cloneSubtree(f, destFolderId || '', f.parent === (destFolderId || ''));
      }
      count += 1;
    }

    if (clipboard.files.length) {
      if (!destFolderId) {
        showToast('Buka folder tujuan dulu');
        return;
      }
      const destFolder = nextFolders.find((x) => x.id === destFolderId);
      if (destFolder) {
        for (const iid of clipboard.files) {
          let srcFolder: RizFolder | undefined;
          let srcItem: RizItem | undefined;
          for (const f of nextFolders) {
            const hit = f.items.find((i) => i.id === iid);
            if (hit) {
              srcFolder = f;
              srcItem = hit;
              break;
            }
          }
          if (!srcFolder || !srcItem) continue;
          if (clipboard.mode === 'cut') {
            if (srcFolder.id !== destFolderId) {
              srcFolder.items = srcFolder.items.filter((i) => i.id !== iid);
              destFolder.items.push(srcItem);
              if (srcFolder.cover === iid) srcFolder.cover = '';
            }
          } else {
            destFolder.items.push(await duplicateItem(srcItem, srcFolder.id === destFolderId));
          }
          count += 1;
        }
      }
    }

    if (clipboard.mode === 'cut') setClipboard(null);
    setSelectedIds(new Set());
    commitData((prev) => ({ ...prev, folders: nextFolders }));
    showToast(`${count} item ditempel`);
  };

  const handleDuplicateItems = async (targetId: string) => {
    const ids = !targetId || selectedIds.has(targetId) ? Array.from(selectedIds) : [targetId];
    if (!ids.length) return;
    const nextFolders = structuredClone(dataRef.current.folders) as RizFolder[];
    for (const iid of ids) {
      for (const f of nextFolders) {
        const hit = f.items.find((i) => i.id === iid);
        if (hit) {
          f.items.push(await duplicateItem(hit, true));
          break;
        }
      }
    }
    setSelectedIds(new Set());
    commitData((prev) => ({ ...prev, folders: nextFolders }));
    showToast('Diduplikat ✓');
  };

  const handleCopyOrShareFolder = async (f: RizFolder, share: boolean) => {
    if (f.vis === 'private') {
      showToast('Folder privat tidak punya link');
      return;
    }
    const linkUrl = getPublicShareLink(f);
    if (share && navigator.share) {
      try {
        await navigator.share({ title: f.name, url: linkUrl });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(linkUrl);
      showToast('Link disalin');
    } catch {
      window.prompt('Salin link:', linkUrl);
    }
  };

  const handlePackZip = async () => {
    showToast('Menyiapkan paket…', true);
    const current = dataRef.current;
    const byId = (id: string) => current.folders.find((x) => x.id === id);
    const isExportable = (f: RizFolder): boolean =>
      f.vis !== 'private' && (!f.parent || (Boolean(byId(f.parent)) && isExportable(byId(f.parent)!)));

    const exportObj = structuredClone(current);
    exportObj.folders = current.folders.filter(isExportable).map((f) => structuredClone(f));

    const zipFiles: Array<{ name: string; data: Uint8Array }> = [];
    const seen = new Set<string>();

    const walk = async (obj: Record<string, any>) => {
      for (const k of Object.keys(obj)) {
        const v = obj[k];
        if (typeof v === 'string' && v.startsWith('idb:')) {
          const id = v.slice(4);
          const entry = await idbGetMedia(id);
          if (entry) {
            const rawExt = (entry.name?.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
            const ext = entry.blob.type === 'image/webp' ? 'webp' : rawExt;
            const path = `media/${id}.${ext}`;
            if (!seen.has(id)) {
              seen.add(id);
              zipFiles.push({
                name: path,
                data: new Uint8Array(await entry.blob.arrayBuffer()),
              });
            }
            obj[k] = path;
          } else {
            obj[k] = '';
          }
        } else if (v && typeof v === 'object') {
          await walk(v);
        }
      }
    };

    await walk(exportObj as unknown as Record<string, any>);
    zipFiles.unshift({
      name: 'rizgraphy-data.js',
      data: new TextEncoder().encode(`window.RIZ_DATA=${JSON.stringify(exportObj)};`),
    });

    const blob = buildZipBlob(zipFiles);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'rizgraphy-paket.zip';
    a.click();
    showToast('Paket diunduh ✓');
  };

  // Global keyboard shortcuts inside Drive tab
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCtxMenu(null);
        setModal(null);
        return;
      }
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName || '';
      const isTextInput =
        /INPUT|TEXTAREA|SELECT/.test(tag) && (target as HTMLInputElement).type !== 'checkbox';
      if (isTextInput || modal !== null || tab !== 'drive') return;

      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'c' && selectedIds.size) {
        e.preventDefault();
        handleSetClipboard('copy', 'i', '');
      } else if (mod && k === 'x' && selectedIds.size) {
        e.preventDefault();
        handleSetClipboard('cut', 'i', '');
      } else if (mod && k === 'v' && clipboard) {
        e.preventDefault();
        handlePaste('e', '');
      } else if (mod && k === 'a' && curFolderId) {
        e.preventDefault();
        const folder = folderById(curFolderId);
        if (folder) setSelectedIds(new Set(folder.items.map((i) => i.id)));
      } else if (e.key === 'Delete' && selectedIds.size) {
        handleDeleteSelected();
      } else if (e.key === 'F2' && selectedIds.size === 1) {
        e.preventDefault();
        const onlyId = Array.from(selectedIds)[0];
        const found = findItem(onlyId);
        if (found) openRenameModal('i', onlyId, found.item.name);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal, tab, selectedIds, clipboard, curFolderId, data.folders]);

  // ---------- Computed Drive Lists ----------
  const qLower = search.trim().toLowerCase();
  const matchedFolders = useMemo(() => {
    if (qLower) {
      return data.folders.filter((x) => `${x.name} ${x.cat} ${x.desc}`.toLowerCase().includes(qLower));
    }
    const kids = getRizKids(data.folders, curFolderId);
    if (sortKey === 'name') {
      return [...kids].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    }
    return kids;
  }, [data.folders, curFolderId, qLower, sortKey]);

  const matchedItems = useMemo(() => {
    if (qLower) {
      return sortItems(
        data.folders.flatMap((x) =>
          x.items.filter((i) => `${i.cap || ''} ${i.name}`.toLowerCase().includes(qLower))
        )
      );
    }
    return currentFolder ? sortItems(currentFolder.items) : [];
  }, [data.folders, currentFolder, qLower, sortKey]);

  const masterCategories = useMemo(() => {
    const list = data.categories || [];
    return list.map((c) => ({
      ...c,
      folder_count: data.folders.filter(
        (f) => f.cat.trim().toLowerCase() === c.name.trim().toLowerCase()
      ).length,
    }));
  }, [data.categories, data.folders]);

  const handleCreateCategory = async (rawName: string): Promise<RizCategory | null> => {
    const trimmed = rawName.trim();
    if (!trimmed) {
      showToast('Isi nama kategori');
      return null;
    }

    const existing = (dataRef.current.categories || []).find(
      (c) => c.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) {
      showToast(`Kategori "${existing.name}" sudah ada`);
      return existing;
    }

    setIsMutatingCategory(true);
    let created: RizCategory = {
      id: `cat-${uid()}`,
      name: trimmed,
      slug: slugifyRiz(trimmed) || `cat-${uid()}`,
      folder_count: 0,
    };

    try {
      const res = await api.mutateRizgraphyCategory({ action: 'create', name: trimmed });
      if (Array.isArray(res?.categories)) {
        const synced = normalizeRizCategories(res.categories, dataRef.current.folders);
        const match = synced.find((c) => c.name.toLowerCase() === trimmed.toLowerCase());
        if (match) created = match;
        commitData((prev) => ({ ...prev, categories: synced }));
        setIsMutatingCategory(false);
        showToast('Kategori ditambahkan ✓');
        return created;
      }
      const item = res?.data;
      if (item && (item.id != null || item.name)) {
        created = {
          id: String(item.id ?? created.id),
          name: String(item.name ?? trimmed),
          slug: String(item.slug ?? created.slug),
          folder_count: Number(item.folder_count ?? 0),
        };
      }
    } catch {
      // Fallback to local persistence when /api/rizgraphy/category is unavailable
    }

    commitData((prev) => ({
      ...prev,
      categories: [...(prev.categories || []), created],
    }));
    setIsMutatingCategory(false);
    showToast('Kategori ditambahkan ✓');
    return created;
  };

  const handleRenameCategory = async (cat: RizCategory, rawNewName: string) => {
    const nextName = rawNewName.trim();
    if (!nextName) {
      showToast('Nama kategori tidak boleh kosong');
      return;
    }
    if (nextName === cat.name) {
      setEditingCatId(null);
      return;
    }
    const conflict = (dataRef.current.categories || []).find(
      (c) => c.id !== cat.id && c.name.trim().toLowerCase() === nextName.toLowerCase()
    );
    if (conflict) {
      showToast(`Kategori "${conflict.name}" sudah digunakan`);
      return;
    }

    setIsMutatingCategory(true);
    const oldKey = cat.name.trim().toLowerCase();
    const nextSlug = slugifyRiz(nextName) || cat.slug;

    try {
      await api.mutateRizgraphyCategory({ action: 'update', id: cat.id, name: nextName });
    } catch {
      // Silent local fallback if backend endpoint is unavailable
    }

    commitData((prev) => ({
      ...prev,
      categories: (prev.categories || []).map((c) =>
        c.id === cat.id ? { ...c, name: nextName, slug: nextSlug } : c
      ),
      folders: prev.folders.map((f) =>
        f.cat.trim().toLowerCase() === oldKey ? { ...f, cat: nextName } : f
      ),
    }));

    setEditingCatId(null);
    setEditingCatName('');
    setIsMutatingCategory(false);
    showToast('Kategori diperbarui ✓');
  };

  const handleDeleteCategory = async (cat: RizCategory) => {
    if (!window.confirm(`Hapus kategori "${cat.name}" dari daftar kategori?`)) return;
    setIsMutatingCategory(true);

    try {
      await api.mutateRizgraphyCategory({ action: 'delete', id: cat.id });
    } catch {
      // Silent local fallback
    }

    commitData((prev) => ({
      ...prev,
      categories: (prev.categories || []).filter((c) => c.id !== cat.id),
    }));
    setIsMutatingCategory(false);
    showToast('Kategori dihapus ✓');
  };

  // ---------- Render Helpers ----------
  const renderFolderCard = (f: RizFolder, idx: number) => {
    const cov = getFolderCover(data.folders, f);
    return (
      <div
        key={f.id}
        className="fc"
        style={{ animationDelay: `${idx * 0.04}s` }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setCtxMenu({ x: e.clientX, y: e.clientY, targetKind: 'f', targetId: f.id });
        }}
      >
        <a
          className="im"
          href={`#open-${f.id}`}
          style={{ '--ratio': f.cover_ratio || '1/1.02' } as React.CSSProperties}
          onClick={(e) => {
            e.preventDefault();
            setCurFolderId(f.id);
            setSelectedIds(new Set());
            setSearch('');
            window.scrollTo(0, 0);
          }}
        >
          <RizAdminThumb value={cov} fallback={<div className="ph">{f.name[0] || 'R'}</div>} />
        </a>
        <div className="nm">
          <b>{f.name}</b>
          <span className={`vb ${f.vis}`}>{VIS_LABELS[f.vis]}</span>
        </div>
        <div className="mt">
          {formatFolderCount(data.folders, f, true)}
          {f.cat ? ` · ${f.cat}` : ''}
        </div>
        <span className="ln" />
        <div className="ac">
          <button type="button" onClick={() => openFolderModal(f.id)}>
            Edit
          </button>
          <button type="button" onClick={() => handleCopyOrShareFolder(f, false)}>
            Salin link
          </button>
          <button type="button" onClick={() => handleDeleteFolder(f.id)}>
            Hapus
          </button>
        </div>
      </div>
    );
  };

  const renderItemCard = (it: RizItem, idx: number) => {
    const isSel = selectedIds.has(it.id);
    return (
      <div
        key={it.id}
        className={`fl${isSel ? ' sel' : ''}`}
        style={{ animationDelay: `${idx * 0.03}s` }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!selectedIds.has(it.id)) setSelectedIds(new Set([it.id]));
          setCtxMenu({ x: e.clientX, y: e.clientY, targetKind: 'i', targetId: it.id });
        }}
      >
        <label className="ck">
          <input
            type="checkbox"
            checked={isSel}
            aria-label="Pilih"
            onChange={(e) => {
              const next = new Set(selectedIds);
              if (e.target.checked) next.add(it.id);
              else next.delete(it.id);
              setSelectedIds(next);
            }}
          />
        </label>
        <a
          className="im"
          href={`#file-${it.id}`}
          onClick={(e) => {
            e.preventDefault();
            openFileModal(it.id);
          }}
        >
          <RizAdminThumb
            value={it.thumb || (it.type === 'image' ? it.media : '')}
            fallback={<div className="ph">▶</div>}
          />
          {it.type === 'video' && <span className="vtag">Video</span>}
        </a>
        <div className="nm">
          <b>{it.name}</b>
        </div>
      </div>
    );
  };

  const renderListHeader = () => (
    <div className="lh">
      <span />
      <span />
      <span>Nama</span>
      <span>Jenis</span>
      <span>Ukuran</span>
      <span>Ditambahkan</span>
    </div>
  );

  const renderFolderListRow = (f: RizFolder) => {
    const cov = getFolderCover(data.folders, f);
    const totalFiles = getRizTree(data.folders, f).reduce((n, x) => n + x.items.length, 0);
    return (
      <div
        key={f.id}
        className="lr"
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setCtxMenu({ x: e.clientX, y: e.clientY, targetKind: 'f', targetId: f.id });
        }}
      >
        <span />
        <a
          className="th"
          href={`#open-${f.id}`}
          onClick={(e) => {
            e.preventDefault();
            setCurFolderId(f.id);
            setSelectedIds(new Set());
            setSearch('');
            window.scrollTo(0, 0);
          }}
        >
          <RizAdminThumb value={cov} fallback={<div className="ph">{f.name[0] || 'R'}</div>} />
        </a>
        <a
          className="lnm"
          href={`#open-${f.id}`}
          onClick={(e) => {
            e.preventDefault();
            setCurFolderId(f.id);
            setSelectedIds(new Set());
            setSearch('');
            window.scrollTo(0, 0);
          }}
        >
          {f.name}
        </a>
        <span>Folder</span>
        <span>{totalFiles} file</span>
        <span className={`vb ${f.vis}`}>{VIS_LABELS[f.vis]}</span>
      </div>
    );
  };

  const renderItemListRow = (it: RizItem) => {
    const isSel = selectedIds.has(it.id);
    return (
      <div
        key={it.id}
        className={`lr${isSel ? ' sel' : ''}`}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!selectedIds.has(it.id)) setSelectedIds(new Set([it.id]));
          setCtxMenu({ x: e.clientX, y: e.clientY, targetKind: 'i', targetId: it.id });
        }}
      >
        <label className="ck">
          <input
            type="checkbox"
            checked={isSel}
            aria-label="Pilih"
            onChange={(e) => {
              const next = new Set(selectedIds);
              if (e.target.checked) next.add(it.id);
              else next.delete(it.id);
              setSelectedIds(next);
            }}
          />
        </label>
        <a
          className="th"
          href={`#file-${it.id}`}
          onClick={(e) => {
            e.preventDefault();
            openFileModal(it.id);
          }}
        >
          <RizAdminThumb
            value={it.thumb || (it.type === 'image' ? it.media : '')}
            fallback={<div className="ph">▶</div>}
          />
        </a>
        <a
          className="lnm"
          href={`#file-${it.id}`}
          onClick={(e) => {
            e.preventDefault();
            openFileModal(it.id);
          }}
        >
          {it.name}
        </a>
        <span>{it.type === 'video' ? 'Video' : 'Foto'}</span>
        <span>{formatSize(it.size)}</span>
        <span>{formatDateShort(it.at)}</span>
      </div>
    );
  };

  const updateSiteField = (key: keyof RizSiteConfig, val: string) => {
    commitData((prev) => ({
      ...prev,
      site: { ...prev.site, [key]: val },
    }));
  };

  const modalItemResult = modal?.kind === 'file' ? findItem(modal.itemId) : null;

  // Build move folder options recursively
  const moveOptions = useMemo(() => {
    if (modal?.kind !== 'move') return [];
    const srcFolder = modal.targetKind === 'f' ? folderById(modal.targetId) : undefined;
    const opts: Array<{ id: string; label: string }> = [];
    const walkOpts = (parentId: string, depth: number) => {
      getRizKids(data.folders, parentId).forEach((f) => {
        if (srcFolder && getRizTree(data.folders, srcFolder).some((x) => x.id === f.id)) return;
        opts.push({ id: f.id, label: `${'— '.repeat(depth)}${f.name}` });
        walkOpts(f.id, depth + 1);
      });
    };
    walkOpts('', 0);
    return opts;
  }, [modal, data.folders]);

  return (
    <div
      className="riz-root riz-adm"
      onClick={() => setCtxMenu(null)}
    >
      <aside className="sb">
        <div className="lg">
          Riz
          <br />
          graphy
          <small>Admin</small>
        </div>

        <nav className="nv" aria-label="Menu admin">
          {(
            [
              ['drive', 'Semua file'],
              ['cat', 'Kategori'],
              ['set', 'Pengaturan'],
              ['pub', 'Publikasi'],
            ] as Array<[AdminTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={tab === id ? 'on' : ''}
              onClick={() => {
                setTab(id);
                window.scrollTo(0, 0);
              }}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="sbf">
          <a
            href="/rizgraphy"
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                onNavigate('/rizgraphy');
              }
            }}
          >
            Lihat web publik ↗
          </a>
          <a
            href="/admin"
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                onNavigate('/admin');
              }
            }}
          >
            ← Web portofolio
          </a>
        </div>
      </aside>

      <main
        onContextMenu={(e) => {
          const target = e.target as HTMLElement | null;
          if (tab !== 'drive' || modal !== null) return;
          if (
            target &&
            /INPUT|TEXTAREA|SELECT/.test(target.tagName) &&
            (target as HTMLInputElement).type !== 'checkbox'
          ) {
            return;
          }
          e.preventDefault();
          setCtxMenu({ x: e.clientX, y: e.clientY, targetKind: 'e', targetId: '' });
        }}
      >
        {tab === 'drive' && (
          <div>
            <div className="crumbs">
              <a
                href="#root"
                onClick={(e) => {
                  e.preventDefault();
                  setCurFolderId('');
                  setSelectedIds(new Set());
                  setSearch('');
                  window.scrollTo(0, 0);
                }}
              >
                Semua file
              </a>
              {breadcrumbs.map((b) => (
                <React.Fragment key={b.id}>
                  {' / '}
                  <a
                    href={`#open-${b.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      setCurFolderId(b.id);
                      setSelectedIds(new Set());
                      setSearch('');
                      window.scrollTo(0, 0);
                    }}
                  >
                    {b.name}
                  </a>
                </React.Fragment>
              ))}
            </div>

            <div className="hd">
              <h1>{currentFolder ? currentFolder.name : 'Semua file'}</h1>
              <div className="acts">
                {currentFolder && (
                  <button
                    type="button"
                    className="bt"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Unggah foto / video
                  </button>
                )}
                <button
                  type="button"
                  className="bt o"
                  onClick={() => openFolderModal(undefined, curFolderId)}
                >
                  + Folder{currentFolder ? ' di sini' : ' baru'}
                </button>
                {currentFolder && (
                  <button
                    type="button"
                    className="bt o"
                    onClick={() => openFolderModal(currentFolder.id)}
                  >
                    Edit folder
                  </button>
                )}
                {clipboard && (currentFolder || clipboard.folders.length > 0) && (
                  <button
                    type="button"
                    className="bt o"
                    onClick={() => handlePaste('e', '')}
                  >
                    Tempel
                  </button>
                )}
              </div>
            </div>

            <div className="tb">
              <label className="sr">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4">
                  <circle cx="11" cy="11" r="6.5" />
                  <path d="m16 16 4.5 4.5" />
                </svg>
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari folder atau file…"
                />
              </label>

              <div className="vt" role="group" aria-label="Mode tampilan">
                <button
                  type="button"
                  className={viewMode === 'grid' ? 'on' : ''}
                  onClick={() => {
                    setViewMode('grid');
                    try {
                      localStorage.setItem('riz_vm', 'grid');
                    } catch {
                      // ignore
                    }
                  }}
                >
                  Grid
                </button>
                <button
                  type="button"
                  className={viewMode === 'list' ? 'on' : ''}
                  onClick={() => {
                    setViewMode('list');
                    try {
                      localStorage.setItem('riz_vm', 'list');
                    } catch {
                      // ignore
                    }
                  }}
                >
                  List
                </button>
              </div>

              <select
                className="so"
                value={sortKey}
                aria-label="Urutkan"
                onChange={(e) => setSortKey(e.target.value as SortKey)}
              >
                <option value="orig">Urutan unggah</option>
                <option value="name">Nama</option>
                <option value="new">Terbaru</option>
                <option value="size">Ukuran</option>
                <option value="type">Jenis</option>
              </select>
            </div>

            {!qLower && currentFolder && (
              <div className="info">
                <div className="nm" style={{ margin: 0 }}>
                  <span>
                    {[currentFolder.cat, currentFolder.date].filter(Boolean).join(' · ') ||
                      'Tanpa kategori'}
                  </span>
                  <span className={`vb ${currentFolder.vis}`}>
                    {VIS_LABELS[currentFolder.vis]}
                  </span>
                </div>
                {currentFolder.desc && <p>{currentFolder.desc}</p>}
                {currentFolder.vis === 'private' ? (
                  <p className="mt">
                    Folder privat hanya terlihat di admin dan tidak ikut diekspor.
                  </p>
                ) : (
                  <div className="shr">
                    <input
                      readOnly
                      value={getPublicShareLink(currentFolder)}
                      aria-label="Link"
                    />
                    <button
                      type="button"
                      className="bt o"
                      onClick={() => handleCopyOrShareFolder(currentFolder, false)}
                    >
                      Salin link
                    </button>
                    <button
                      type="button"
                      className="bt o"
                      onClick={() => handleCopyOrShareFolder(currentFolder, true)}
                    >
                      Bagikan
                    </button>
                  </div>
                )}
              </div>
            )}

            {!qLower && selectedIds.size > 0 && (
              <div className="bulk">
                {selectedIds.size} dipilih
                <button type="button" onClick={() => handleSetClipboard('copy', 'i', '')}>
                  Salin
                </button>
                <button type="button" onClick={() => handleSetClipboard('cut', 'i', '')}>
                  Potong
                </button>
                {clipboard && (
                  <button type="button" onClick={() => handlePaste('e', '')}>
                    Tempel
                  </button>
                )}
                <button type="button" onClick={() => openMoveModal('i', '')}>
                  Pindahkan
                </button>
                <button type="button" onClick={handleDeleteSelected}>
                  Hapus
                </button>
                <button type="button" onClick={() => setSelectedIds(new Set())}>
                  Batal
                </button>
              </div>
            )}

            {!qLower && currentFolder && (
              <div
                className={`drop${dragOver ? ' on' : ''}${uploadProgress?.active ? ' uploading' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  if (e.dataTransfer?.files?.length) {
                    handleUploadFiles(e.dataTransfer.files);
                  }
                }}
              >
                {uploadProgress?.active ? (
                  <div>
                    <div className="riz-prog-head">
                      <b>
                        Mengunggah {uploadProgress.currentIndex}/{uploadProgress.totalCount}
                      </b>
                      <span className="riz-prog-pct">{uploadProgress.percent}%</span>
                    </div>
                    <div className="riz-prog-file">{uploadProgress.fileName}</div>
                    <div className="riz-prog-track" role="progressbar" aria-valuenow={uploadProgress.percent} aria-valuemin={0} aria-valuemax={100}>
                      <div
                        className={`riz-prog-fill${uploadProgress.done ? ' done' : ''}`}
                        style={{ width: `${uploadProgress.percent}%` }}
                      />
                    </div>
                    <div className={`riz-prog-status${uploadProgress.done ? ' done' : ''}`}>
                      <span>{uploadProgress.statusText}</span>
                    </div>
                  </div>
                ) : (
                  'Tarik & lepas foto / video di sini, atau klik kanan untuk menu'
                )}
              </div>
            )}

            {qLower ? (
              <>
                {matchedFolders.length > 0 && (
                  <>
                    <h4>Folder</h4>
                    {viewMode === 'grid' ? (
                      <div className="gr">{matchedFolders.map(renderFolderCard)}</div>
                    ) : (
                      <div className="lt">
                        {renderListHeader()}
                        {matchedFolders.map(renderFolderListRow)}
                      </div>
                    )}
                  </>
                )}
                {matchedItems.length > 0 && (
                  <>
                    <h4>File</h4>
                    {viewMode === 'grid' ? (
                      <div className="gr">{matchedItems.map(renderItemCard)}</div>
                    ) : (
                      <div className="lt">
                        {renderListHeader()}
                        {matchedItems.map(renderItemListRow)}
                      </div>
                    )}
                  </>
                )}
                {!matchedFolders.length && !matchedItems.length && (
                  <p className="em">Tidak ada hasil.</p>
                )}
              </>
            ) : viewMode === 'grid' ? (
              <>
                {matchedFolders.length > 0 && (
                  <>
                    <h4>Folder</h4>
                    <div className="gr">{matchedFolders.map(renderFolderCard)}</div>
                  </>
                )}
                {matchedItems.length > 0 && (
                  <>
                    <h4>File · {matchedItems.length}</h4>
                    <div className="gr">{matchedItems.map(renderItemCard)}</div>
                  </>
                )}
                {!currentFolder && !matchedFolders.length && (
                  <p className="em">Belum ada folder. Buat folder pertamamu.</p>
                )}
              </>
            ) : (
              <>
                {matchedFolders.length > 0 || matchedItems.length > 0 ? (
                  <div className="lt">
                    {renderListHeader()}
                    {matchedFolders.map(renderFolderListRow)}
                    {matchedItems.map(renderItemListRow)}
                  </div>
                ) : (
                  !currentFolder && <p className="em">Belum ada folder. Buat folder pertamamu.</p>
                )}
              </>
            )}
          </div>
        )}

        {tab === 'cat' && (
          <div>
            <h1>Kategori</h1>
            <div className="wd" style={{ marginTop: 28 }}>
              <form
                className="riz-cat-add"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const created = await handleCreateCategory(newCategoryInput);
                  if (created) setNewCategoryInput('');
                }}
              >
                <label className="f">
                  <span>Tambah Kategori Baru</span>
                  <input
                    type="text"
                    placeholder="Mis. Wedding, Prewedding, Wisuda…"
                    value={newCategoryInput}
                    onChange={(e) => setNewCategoryInput(e.target.value)}
                    disabled={isMutatingCategory}
                  />
                </label>
                <button type="submit" className="bt" disabled={isMutatingCategory}>
                  Tambah
                </button>
              </form>

              {masterCategories.length > 0 ? (
                <div className="riz-cat-list">
                  {masterCategories.map((cat) => {
                    const isEditing = editingCatId === cat.id;
                    return (
                      <div key={cat.id} className="riz-cat-row">
                        {isEditing ? (
                          <div className="riz-cat-edit">
                            <input
                              type="text"
                              autoFocus
                              value={editingCatName}
                              onChange={(e) => setEditingCatName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleRenameCategory(cat, editingCatName);
                                } else if (e.key === 'Escape') {
                                  setEditingCatId(null);
                                }
                              }}
                            />
                            <button
                              type="button"
                              className="bt"
                              disabled={isMutatingCategory}
                              onClick={() => handleRenameCategory(cat, editingCatName)}
                            >
                              Simpan
                            </button>
                            <button
                              type="button"
                              className="bt o"
                              onClick={() => setEditingCatId(null)}
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="riz-cat-meta">
                              <b>{cat.name}</b>
                              <small>
                                {cat.folder_count ?? 0} project · slug: {cat.slug} · id: {cat.id}
                              </small>
                            </div>
                            <div className="riz-cat-acts">
                              <button
                                type="button"
                                disabled={isMutatingCategory}
                                onClick={() => {
                                  setEditingCatId(cat.id);
                                  setEditingCatName(cat.name);
                                }}
                              >
                                Ganti Nama
                              </button>
                              <button
                                type="button"
                                className="del"
                                disabled={isMutatingCategory}
                                onClick={() => handleDeleteCategory(cat)}
                              >
                                Hapus
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="em">Belum ada kategori tersimpan.</p>
              )}
            </div>
          </div>
        )}

        {tab === 'set' && (
          <div>
            <h1>Pengaturan</h1>
            <div className="wd" style={{ marginTop: 28 }}>
              <div className="cols">
                <label className="f">
                  <span>Judul kecil beranda</span>
                  <input
                    type="text"
                    value={data.site.tagline}
                    onChange={(e) => updateSiteField('tagline', e.target.value)}
                  />
                </label>
                <label className="f">
                  <span>Telepon</span>
                  <input
                    type="text"
                    value={data.site.phone}
                    onChange={(e) => updateSiteField('phone', e.target.value)}
                  />
                </label>
              </div>

              <label className="f">
                <span>Kalimat pengantar beranda</span>
                <textarea
                  rows={3}
                  value={data.site.lead}
                  onChange={(e) => updateSiteField('lead', e.target.value)}
                />
              </label>

              <label className="f">
                <span>Teks tentang</span>
                <textarea
                  rows={3}
                  value={data.site.about}
                  onChange={(e) => updateSiteField('about', e.target.value)}
                />
              </label>

              <div className="cols">
                <label className="f">
                  <span>Email</span>
                  <input
                    type="text"
                    value={data.site.email}
                    onChange={(e) => updateSiteField('email', e.target.value)}
                  />
                </label>
                <label className="f">
                  <span>Alamat web portofolio (tombol kembali)</span>
                  <input
                    type="text"
                    value={data.site.portfolioUrl}
                    onChange={(e) => updateSiteField('portfolioUrl', e.target.value)}
                  />
                </label>
              </div>

              <label className="f">
                <span>Alamat web publik (untuk link bagikan)</span>
                <input
                  type="text"
                  value={data.site.publicUrl}
                  onChange={(e) => updateSiteField('publicUrl', e.target.value)}
                />
              </label>

              <div className="f">
                <span>Foto beranda (opsional, jika kosong pakai sampul project)</span>
                <div className="up">
                  {data.site.hero && <RizAdminThumb value={data.site.hero} fallback={null} />}
                  <button
                    type="button"
                    className="bt o"
                    onClick={() => heroInputRef.current?.click()}
                  >
                    Pilih dari file manager
                  </button>
                  {data.site.hero && (
                    <button
                      type="button"
                      className="bt d"
                      onClick={async () => {
                        await idbDeleteMedia(data.site.hero);
                        updateSiteField('hero', '');
                      }}
                    >
                      Hapus
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'pub' && (
          <div>
            <h1>Publikasi</h1>
            <div className="wd" style={{ marginTop: 28 }}>
              <div className="note">
                <b>Agar web publik bisa dilihat orang lain:</b>
                <ol>
                  <li>
                    Klik <b>Unduh paket (.zip)</b>.
                  </li>
                  <li>
                    Ekstrak. Isinya <code>rizgraphy-data.js</code> dan folder <code>media/</code>.
                  </li>
                  <li>
                    Unggah keduanya ke folder yang sama dengan <code>rizgraphy.html</code>.
                  </li>
                </ol>
                <br />
                Folder <b>Publik</b> tampil di beranda dan pencarian. Folder <b>Tautan</b> tidak
                tampil di daftar, hanya terbuka lewat link-nya, tetapi datanya tetap ada di file
                paket, jadi jangan dipakai untuk rahasia. Folder <b>Privat</b> tidak ikut diekspor
                sama sekali.
                <br />
                <br />
                Foto dan video disimpan secara lokal dan disinkronkan saat koneksi tersedia.
                Cadangkan lewat paket .zip secara berkala.
              </div>

              <p className="mt" style={{ marginBottom: 22 }}>
                {storageInfo}
              </p>

              <div className="acts">
                <button type="button" className="bt" onClick={handlePackZip}>
                  Unduh paket (.zip)
                </button>
                <button
                  type="button"
                  className="bt d"
                  onClick={() => {
                    if (!window.confirm('Hapus SEMUA folder, foto, dan video di browser ini?'))
                      return;
                    try {
                      localStorage.removeItem(RIZ_STORAGE_KEY);
                    } catch {
                      // ignore
                    }
                    indexedDB.deleteDatabase('rizgraphy_media');
                    setTimeout(() => window.location.reload(), 300);
                  }}
                >
                  Hapus semua data
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Modals */}
      <div
        className="md"
        hidden={modal === null}
        onClick={(e) => {
          if (e.target === e.currentTarget) setModal(null);
        }}
      >
        {modal && (
          <div className="mb">
            {modal.kind === 'folder' && (() => {
              const editingFolder = modal.id ? folderById(modal.id) : undefined;
              const previewCover = editingFolder ? getFolderCover(data.folders, editingFolder) : '';
              return (
                <>
                  <h2>{modal.id ? 'Edit folder' : 'Folder baru'}</h2>
                  <label className="f">
                    <span>Nama</span>
                    <input
                      type="text"
                      autoFocus
                      value={folderName}
                      onChange={(e) => setFolderName(e.target.value)}
                    />
                  </label>
                  <label className="f">
                    <span>Deskripsi</span>
                    <textarea
                      rows={3}
                      value={folderDesc}
                      onChange={(e) => setFolderDesc(e.target.value)}
                    />
                  </label>
                  <div className="cols">
                    <div className="f">
                      <div className="riz-cat-head-row">
                        <span>Kategori / kegiatan</span>
                        <button
                          type="button"
                          className="riz-cat-manage"
                          onClick={() => {
                            setModal(null);
                            setTab('cat');
                            window.scrollTo(0, 0);
                          }}
                        >
                          Kelola Kategori
                        </button>
                      </div>
                      <input
                        type="text"
                        placeholder="Ketik atau pilih kategori di bawah…"
                        value={folderCat}
                        onChange={(e) => setFolderCat(e.target.value)}
                      />
                      {masterCategories.length > 0 && (
                        <div className="riz-cat-pills" aria-label="Pilihan cepat kategori">
                          {masterCategories.map((c) => {
                            const active =
                              folderCat.trim().toLowerCase() === c.name.trim().toLowerCase();
                            return (
                              <button
                                key={c.id}
                                type="button"
                                className={`riz-cat-pill${active ? ' on' : ''}`}
                                onClick={() => setFolderCat(c.name)}
                              >
                                {c.name}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <div className="riz-cat-quick">
                        <input
                          type="text"
                          placeholder="Kategori baru…"
                          value={modalQuickCategory}
                          onChange={(e) => setModalQuickCategory(e.target.value)}
                          onKeyDown={async (e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const created = await handleCreateCategory(modalQuickCategory);
                              if (created) {
                                setFolderCat(created.name);
                                setModalQuickCategory('');
                              }
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="bt o"
                          disabled={isMutatingCategory}
                          onClick={async () => {
                            const created = await handleCreateCategory(modalQuickCategory);
                            if (created) {
                              setFolderCat(created.name);
                              setModalQuickCategory('');
                            }
                          }}
                        >
                          + Buat Kategori Baru
                        </button>
                      </div>
                    </div>
                    <label className="f">
                      <span>Tanggal</span>
                      <input
                        type="date"
                        value={folderDate}
                        onChange={(e) => setFolderDate(e.target.value)}
                      />
                    </label>
                  </div>
                  <div className="riz-ratio-row">
                    <label className="f" style={{ marginBottom: 0 }}>
                      <span>Rasio Crop Thumbnail Sampul</span>
                      <select
                        value={folderRatio}
                        onChange={(e) => setFolderRatio(normalizeCoverRatio(e.target.value))}
                      >
                        {RIZ_COVER_RATIO_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="riz-ratio-prev-wrap">
                      <span>Pratinjau Crop</span>
                      <div
                        className="riz-ratio-box"
                        style={{ '--ratio': folderRatio } as React.CSSProperties}
                      >
                        {previewCover ? (
                          <RizAdminThumb
                            value={previewCover}
                            fallback={<div className="ph">{folderName[0] || 'R'}</div>}
                          />
                        ) : (
                          <div className="ph" style={{ fontSize: 34 }}>
                            {folderName[0] || 'R'}
                          </div>
                        )}
                        <span className="riz-ratio-badge">{folderRatio}</span>
                      </div>
                    </div>
                  </div>
                  <div className="f">
                    <span>Akses</span>
                    <div className="rd">
                      {(
                        [
                          ['public', 'Tampil di web publik dan pencarian'],
                          ['link', 'Hanya yang punya link'],
                          ['private', 'Hanya admin, tidak diekspor'],
                        ] as Array<[RizFolder['vis'], string]>
                      ).map(([v, desc]) => (
                        <label key={v}>
                          <input
                            type="radio"
                            name="fv"
                            value={v}
                            checked={folderVis === v}
                            onChange={() => setFolderVis(v)}
                          />
                          <span>
                            <b>{VIS_LABELS[v]}</b>
                            <small>{desc}</small>
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div className="acts">
                    <button
                      type="button"
                      className="bt"
                      onClick={() => {
                        const trimmed = folderName.trim();
                        if (!trimmed) {
                          showToast('Isi nama folder');
                          return;
                        }
                        if (modal.id) {
                          const targetId = modal.id;
                          commitData((prev) => ({
                            ...prev,
                            folders: prev.folders.map((f) =>
                              f.id === targetId
                                ? {
                                    ...f,
                                    name: trimmed,
                                    desc: folderDesc,
                                    cat: folderCat.trim(),
                                    date: folderDate,
                                    vis: folderVis,
                                    cover_ratio: folderRatio,
                                  }
                                : f
                            ),
                          }));
                          api
                            .updateRizgraphy({
                              target: 'folder',
                              id: targetId,
                              name: trimmed,
                              desc: folderDesc,
                              cat: folderCat.trim(),
                              date: folderDate,
                              vis: folderVis,
                              cover_ratio: folderRatio,
                            })
                            .catch(() => {});
                        } else {
                          const newId = uid();
                          const newFolder: RizFolder = {
                            id: newId,
                            parent: modal.parent,
                            name: trimmed,
                            slug: `${slugifyRiz(trimmed)}-${newId.slice(-4)}`,
                            desc: folderDesc,
                            cat: folderCat.trim(),
                            vis: folderVis,
                            date: folderDate,
                            cover: '',
                            cover_ratio: folderRatio,
                            items: [],
                          };
                          commitData((prev) => ({
                            ...prev,
                            folders: [...prev.folders, newFolder],
                          }));
                          api
                            .createRizgraphyFolder({
                              id: newFolder.id,
                              parent: newFolder.parent,
                              name: newFolder.name,
                              slug: newFolder.slug,
                              desc: newFolder.desc,
                              cat: newFolder.cat,
                              vis: newFolder.vis,
                              date: newFolder.date,
                              cover: newFolder.cover,
                              cover_ratio: newFolder.cover_ratio,
                            })
                            .catch(() => {});
                        }
                        setModal(null);
                      }}
                    >
                      Simpan
                    </button>
                    <button type="button" className="bt o" onClick={() => setModal(null)}>
                      Batal
                    </button>
                  </div>
                </>
              );
            })()}

            {modal.kind === 'file' && modalItemResult && (
              <>
                <div className="pv">
                  {modalItemResult.item.type === 'video' ? (
                    <RizAdminPreviewVideo value={modalItemResult.item.media} />
                  ) : (
                    <RizAdminThumb value={modalItemResult.item.media} fallback={null} />
                  )}
                </div>
                <label className="f">
                  <span>Nama file</span>
                  <input
                    type="text"
                    value={fileNameInput}
                    onChange={(e) => setFileNameInput(e.target.value)}
                  />
                </label>
                <label className="f">
                  <span>Keterangan (tampil di web publik)</span>
                  <input
                    type="text"
                    value={fileCapInput}
                    placeholder={modalItemResult.item.name}
                    onChange={(e) => setFileCapInput(e.target.value)}
                  />
                </label>
                <label className="f">
                  <span>Pindahkan ke folder</span>
                  <select
                    value={fileFolderInput}
                    onChange={(e) => setFileFolderInput(e.target.value)}
                  >
                    {data.folders.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="acts">
                  <button
                    type="button"
                    className="bt"
                    onClick={() => {
                      const updatedItem: RizItem = {
                        ...modalItemResult.item,
                        cap: fileCapInput,
                        name: fileNameInput.trim() || modalItemResult.item.name,
                      };
                      commitData((prev) => {
                        let nextFolders = prev.folders.map((f) => {
                          if (f.id === modalItemResult.folder.id && fileFolderInput !== f.id) {
                            return {
                              ...f,
                              items: f.items.filter((i) => i.id !== updatedItem.id),
                            };
                          }
                          if (f.id === fileFolderInput && modalItemResult.folder.id === f.id) {
                            return {
                              ...f,
                              items: f.items.map((i) => (i.id === updatedItem.id ? updatedItem : i)),
                            };
                          }
                          if (f.id === fileFolderInput && modalItemResult.folder.id !== f.id) {
                            return {
                              ...f,
                              items: [...f.items, updatedItem],
                            };
                          }
                          return f;
                        });
                        return { ...prev, folders: nextFolders };
                      });
                      setModal(null);
                    }}
                  >
                    Simpan
                  </button>
                  <button
                    type="button"
                    className="bt o"
                    onClick={() => {
                      const targetFolder = modalItemResult.folder;
                      const coverItemId = modalItemResult.item.id;
                      commitData((prev) => ({
                        ...prev,
                        folders: prev.folders.map((f) =>
                          f.id === targetFolder.id
                            ? { ...f, cover: coverItemId }
                            : f
                        ),
                      }));
                      api
                        .updateRizgraphy({
                          target: 'folder',
                          id: targetFolder.id,
                          cover: coverItemId,
                          cover_ratio: targetFolder.cover_ratio || '1/1.02',
                        })
                        .catch(() => {});
                      setModal(null);
                      showToast('Sampul diatur ✓');
                    }}
                  >
                    Jadikan sampul
                  </button>
                  <button
                    type="button"
                    className="bt d"
                    onClick={async () => {
                      if (!window.confirm('Hapus file ini?')) return;
                      const updated = await deleteItemsFromFolder(
                        modalItemResult.folder,
                        new Set([modalItemResult.item.id])
                      );
                      commitData((prev) => ({
                        ...prev,
                        folders: prev.folders.map((f) =>
                          f.id === modalItemResult.folder.id ? updated : f
                        ),
                      }));
                      setModal(null);
                    }}
                  >
                    Hapus
                  </button>
                  <button type="button" className="bt o" onClick={() => setModal(null)}>
                    Tutup
                  </button>
                </div>
              </>
            )}

            {modal.kind === 'move' && (
              <>
                <h2>Pindahkan ke…</h2>
                <label className="f">
                  <span>Folder tujuan</span>
                  <select
                    value={moveTargetId}
                    onChange={(e) => setMoveTargetId(e.target.value)}
                  >
                    {modal.targetKind === 'f' && <option value="">Semua file (root)</option>}
                    {moveOptions.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="acts">
                  <button
                    type="button"
                    className="bt"
                    onClick={() => {
                      if (modal.targetKind === 'f') {
                        commitData((prev) => ({
                          ...prev,
                          folders: prev.folders.map((f) =>
                            f.id === modal.targetId ? { ...f, parent: moveTargetId } : f
                          ),
                        }));
                      } else if (moveTargetId) {
                        const ids =
                          !modal.targetId || selectedIds.has(modal.targetId)
                            ? new Set(selectedIds)
                            : new Set([modal.targetId]);
                        const movedItems: RizItem[] = [];
                        let nextFolders = dataRef.current.folders.map((f) => {
                          if (f.id === moveTargetId) return f;
                          const matched = f.items.filter((i) => ids.has(i.id));
                          if (!matched.length) return f;
                          movedItems.push(...matched);
                          const remaining = f.items.filter((i) => !ids.has(i.id));
                          return {
                            ...f,
                            items: remaining,
                            cover: remaining.some((i) => i.id === f.cover) ? f.cover : '',
                          };
                        });
                        nextFolders = nextFolders.map((f) =>
                          f.id === moveTargetId ? { ...f, items: [...f.items, ...movedItems] } : f
                        );
                        setSelectedIds(new Set());
                        commitData((prev) => ({ ...prev, folders: nextFolders }));
                      }
                      setModal(null);
                      showToast('Dipindahkan ✓');
                    }}
                  >
                    Pindahkan
                  </button>
                  <button type="button" className="bt o" onClick={() => setModal(null)}>
                    Batal
                  </button>
                </div>
              </>
            )}

            {modal.kind === 'rename' && (
              <>
                <h2>{modal.targetKind === 'f' ? 'Ganti nama folder' : 'Ganti nama file'}</h2>
                <label className="f">
                  <input
                    type="text"
                    autoFocus
                    value={renameInput}
                    onChange={(e) => setRenameInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const v = renameInput.trim();
                        if (v) {
                          if (modal.targetKind === 'f') {
                            commitData((prev) => ({
                              ...prev,
                              folders: prev.folders.map((f) =>
                                f.id === modal.targetId ? { ...f, name: v } : f
                              ),
                            }));
                          } else {
                            commitData((prev) => ({
                              ...prev,
                              folders: prev.folders.map((f) => ({
                                ...f,
                                items: f.items.map((i) =>
                                  i.id === modal.targetId ? { ...i, name: v } : i
                                ),
                              })),
                            }));
                          }
                        }
                        setModal(null);
                      }
                    }}
                  />
                </label>
                <div className="acts">
                  <button
                    type="button"
                    className="bt"
                    onClick={() => {
                      const v = renameInput.trim();
                      if (v) {
                        if (modal.targetKind === 'f') {
                          commitData((prev) => ({
                            ...prev,
                            folders: prev.folders.map((f) =>
                              f.id === modal.targetId ? { ...f, name: v } : f
                            ),
                          }));
                        } else {
                          commitData((prev) => ({
                            ...prev,
                            folders: prev.folders.map((f) => ({
                              ...f,
                              items: f.items.map((i) =>
                                i.id === modal.targetId ? { ...i, name: v } : i
                              ),
                            })),
                          }));
                        }
                      }
                      setModal(null);
                    }}
                  >
                    Simpan
                  </button>
                  <button type="button" className="bt o" onClick={() => setModal(null)}>
                    Batal
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Context Menu */}
      {ctxMenu && (
        <div
          className="cm"
          role="menu"
          style={{
            left: Math.max(
              8,
              Math.min(ctxMenu.x, (typeof window !== 'undefined' ? window.innerWidth : 1000) - 240)
            ),
            top: Math.max(
              8,
              Math.min(ctxMenu.y, (typeof window !== 'undefined' ? window.innerHeight : 800) - 260)
            ),
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {ctxMenu.targetKind === 'i' && (
            <>
              <button
                type="button"
                disabled={selectedIds.size !== 1}
                onClick={() => {
                  openFileModal(ctxMenu.targetId);
                  setCtxMenu(null);
                }}
              >
                Buka
              </button>
              <button
                type="button"
                disabled={selectedIds.size !== 1}
                onClick={() => {
                  const hit = findItem(ctxMenu.targetId);
                  if (hit) openRenameModal('i', ctxMenu.targetId, hit.item.name);
                  setCtxMenu(null);
                }}
              >
                Ganti nama <kbd>F2</kbd>
              </button>
              <hr />
              <button
                type="button"
                onClick={() => {
                  handleSetClipboard('copy', 'i', ctxMenu.targetId);
                  setCtxMenu(null);
                }}
              >
                Salin <kbd>Ctrl+C</kbd>
              </button>
              <button
                type="button"
                onClick={() => {
                  handleSetClipboard('cut', 'i', ctxMenu.targetId);
                  setCtxMenu(null);
                }}
              >
                Potong <kbd>Ctrl+X</kbd>
              </button>
              <button
                type="button"
                disabled={!clipboard}
                onClick={() => {
                  handlePaste('i', ctxMenu.targetId);
                  setCtxMenu(null);
                }}
              >
                Tempel <kbd>Ctrl+V</kbd>
              </button>
              <button
                type="button"
                onClick={() => {
                  handleDuplicateItems(ctxMenu.targetId);
                  setCtxMenu(null);
                }}
              >
                Duplikat
              </button>
              <button
                type="button"
                onClick={() => {
                  openMoveModal('i', ctxMenu.targetId);
                  setCtxMenu(null);
                }}
              >
                Pindahkan ke…
              </button>
              <hr />
              <button
                type="button"
                disabled={selectedIds.size !== 1}
                onClick={() => {
                  const hit = findItem(ctxMenu.targetId);
                  if (hit) {
                    commitData((prev) => ({
                      ...prev,
                      folders: prev.folders.map((f) =>
                        f.id === hit.folder.id ? { ...f, cover: hit.item.id } : f
                      ),
                    }));
                    api
                      .updateRizgraphy({
                        target: 'folder',
                        id: hit.folder.id,
                        cover: hit.item.id,
                        cover_ratio: hit.folder.cover_ratio || '1/1.02',
                      })
                      .catch(() => {});
                    showToast('Sampul diatur ✓');
                  }
                  setCtxMenu(null);
                }}
              >
                Jadikan sampul
              </button>
              <button
                type="button"
                onClick={() => {
                  handleDeleteSelected();
                  setCtxMenu(null);
                }}
              >
                {selectedIds.size === 1 ? 'Hapus' : `Hapus ${selectedIds.size} file`} <kbd>Del</kbd>
              </button>
            </>
          )}

          {ctxMenu.targetKind === 'f' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setCurFolderId(ctxMenu.targetId);
                  setSelectedIds(new Set());
                  setSearch('');
                  setCtxMenu(null);
                }}
              >
                Buka
              </button>
              <button
                type="button"
                onClick={() => {
                  openFolderModal(ctxMenu.targetId);
                  setCtxMenu(null);
                }}
              >
                Edit folder
              </button>
              <button
                type="button"
                onClick={() => {
                  const f = folderById(ctxMenu.targetId);
                  if (f) openRenameModal('f', f.id, f.name);
                  setCtxMenu(null);
                }}
              >
                Ganti nama
              </button>
              <button
                type="button"
                onClick={() => {
                  const f = folderById(ctxMenu.targetId);
                  if (f) handleCopyOrShareFolder(f, false);
                  setCtxMenu(null);
                }}
              >
                Salin link
              </button>
              <hr />
              <button
                type="button"
                onClick={() => {
                  handleSetClipboard('copy', 'f', ctxMenu.targetId);
                  setCtxMenu(null);
                }}
              >
                Salin
              </button>
              <button
                type="button"
                onClick={() => {
                  handleSetClipboard('cut', 'f', ctxMenu.targetId);
                  setCtxMenu(null);
                }}
              >
                Potong
              </button>
              <button
                type="button"
                disabled={!clipboard}
                onClick={() => {
                  handlePaste('f', ctxMenu.targetId);
                  setCtxMenu(null);
                }}
              >
                Tempel di sini
              </button>
              <button
                type="button"
                onClick={() => {
                  openMoveModal('f', ctxMenu.targetId);
                  setCtxMenu(null);
                }}
              >
                Pindahkan ke…
              </button>
              <hr />
              <button
                type="button"
                onClick={() => {
                  handleDeleteFolder(ctxMenu.targetId);
                  setCtxMenu(null);
                }}
              >
                Hapus
              </button>
            </>
          )}

          {ctxMenu.targetKind === 'e' && (
            <>
              <button
                type="button"
                disabled={!clipboard || (!curFolderId && !clipboard.folders.length)}
                onClick={() => {
                  handlePaste('e', '');
                  setCtxMenu(null);
                }}
              >
                Tempel
              </button>
              <button
                type="button"
                onClick={() => {
                  openFolderModal(undefined, curFolderId);
                  setCtxMenu(null);
                }}
              >
                Folder baru
              </button>
              {curFolderId && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      fileInputRef.current?.click();
                      setCtxMenu(null);
                    }}
                  >
                    Unggah foto / video
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const f = folderById(curFolderId);
                      if (f) setSelectedIds(new Set(f.items.map((i) => i.id)));
                      setCtxMenu(null);
                    }}
                  >
                    Pilih semua <kbd>Ctrl+A</kbd>
                  </button>
                </>
              )}
            </>
          )}
        </div>
      )}

      {uploadProgress?.active && (
        <div className="riz-upload-panel" role="status" aria-live="polite">
          <div className="riz-prog-head">
            <b>
              Mengunggah {uploadProgress.currentIndex}/{uploadProgress.totalCount}
            </b>
            <span className="riz-prog-pct">{uploadProgress.percent}%</span>
          </div>
          <div className="riz-prog-file">{uploadProgress.fileName}</div>
          <div
            className="riz-prog-track"
            role="progressbar"
            aria-valuenow={uploadProgress.percent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={`riz-prog-fill${uploadProgress.done ? ' done' : ''}`}
              style={{ width: `${uploadProgress.percent}%` }}
            />
          </div>
          <div className={`riz-prog-status${uploadProgress.done ? ' done' : ''}`}>
            <span>{uploadProgress.statusText}</span>
          </div>
        </div>
      )}

      <div className={`ts${toastOn ? ' on' : ''}`} role="status">
        {toastMsg}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,video/*"
        hidden
        onChange={(e) => {
          if (e.target.files?.length) handleUploadFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={heroInputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleHeroUpload(f);
          e.target.value = '';
        }}
      />
    </div>
  );
}
