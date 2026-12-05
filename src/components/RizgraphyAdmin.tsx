import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MAX_UPLOAD_SIZE, api, resolveMediaUrl } from '../services/api';
import {
  DEFAULT_COVER_TRANSFORM,
  EMPTY_RIZ_DATA,
  RIZ_COVER_RATIO_OPTIONS,
  RizCategory,
  RizCoverRatio,
  RizCoverTransform,
  RizData,
  RizFolder,
  RizItem,
  RizSiteConfig,
  buildZipBlob,
  extractVideoThumb,
  fetchRizAdminData,
  formatFolderCount,
  getFolderCover,
  getFolderFirstItemCover,
  getRizFolderZipDownloadUrl,
  getRizItemDownloadUrl,
  getRizKids,
  getRizTree,
  normalizeCoverRatio,
  normalizeRizCategories,
  normalizeRizData,
  renderCroppedCoverBlob,
  slugifyRiz,
  triggerDownload,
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

const RIZ_ADMIN_BATCH_SIZE = 18;

function RizAdminThumb({
  value,
  fallbackValue,
  fallback,
  eager = false,
  fetchPriority,
}: {
  value?: string;
  fallbackValue?: string;
  fallback: React.ReactNode;
  eager?: boolean;
  fetchPriority?: 'high' | 'low' | 'auto';
}) {
  const primarySrc = resolveMediaUrl(value);
  const secondarySrc = resolveMediaUrl(fallbackValue);
  const [activeSrc, setActiveSrc] = useState(() => primarySrc || secondarySrc);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const next = primarySrc || secondarySrc;
    setActiveSrc(next);
    setLoaded(false);
  }, [primarySrc, secondarySrc]);

  useLayoutEffect(() => {
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      setLoaded(true);
    }
  }, [activeSrc]);

  if (!activeSrc) return <>{fallback}</>;
  return (
    <img
      ref={imgRef}
      src={activeSrc}
      alt=""
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={fetchPriority}
      referrerPolicy="no-referrer"
      style={{
        opacity: loaded ? 1 : 0,
        transition: 'opacity 0.28s ease-out, transform 1s cubic-bezier(.2,.7,.2,1)',
      }}
      onLoad={() => setLoaded(true)}
      onError={() => {
        if (secondarySrc && activeSrc !== secondarySrc) {
          setActiveSrc(secondarySrc);
        } else {
          setLoaded(true);
        }
      }}
    />
  );
}

function RizAdminPreviewVideo({ value, poster }: { value: string; poster?: string }) {
  const src = resolveMediaUrl(value);
  const posterSrc = resolveMediaUrl(poster);
  if (!src) return null;
  return <video src={src} poster={posterSrc || undefined} controls playsInline />;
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
  const [data, setData] = useState<RizData>(EMPTY_RIZ_DATA);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSavingSettings, setIsSavingSettings] = useState<boolean>(false);
  const [isMutating, setIsMutating] = useState<boolean>(false);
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
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewBlobUrl, setCoverPreviewBlobUrl] = useState('');
  const [coverResetRequested, setCoverResetRequested] = useState(false);
  const [coverTransform, setCoverTransform] = useState<RizCoverTransform>({ ...DEFAULT_COVER_TRANSFORM });
  const [isDraggingCrop, setIsDraggingCrop] = useState(false);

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
  const [visibleCount, setVisibleCount] = useState<number>(RIZ_ADMIN_BATCH_SIZE);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const heroInputRef = useRef<HTMLInputElement>(null);
  const coverFileInputRef = useRef<HTMLInputElement>(null);
  const cropStageRef = useRef<HTMLDivElement>(null);
  const adminLoadMoreSentinelRef = useRef<HTMLDivElement>(null);
  const cropDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    basePanX: number;
    basePanY: number;
  } | null>(null);
  const coverPreviewBlobUrlRef = useRef('');
  coverPreviewBlobUrlRef.current = coverPreviewBlobUrl;
  const dataRef = useRef(data);
  dataRef.current = data;
  const uploadHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settingsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const modalRef = useRef(modal);
  modalRef.current = modal;
  const uploadActiveRef = useRef(false);
  uploadActiveRef.current = Boolean(uploadProgress?.active);

  const showToast = useCallback((msg: string, keep = false) => {
    setToastMsg(msg);
    setToastKeep(keep);
    setToastOn(true);
  }, []);

  useEffect(() => {
    if (!toastOn || toastKeep) return;
    const t = setTimeout(() => setToastOn(false), 2600);
    return () => clearTimeout(t);
  }, [toastOn, toastKeep, toastMsg]);

  const syncFromServer = useCallback(
    async (showLoadingState = false) => {
      if (showLoadingState) setIsLoading(true);
      try {
        const loaded = await fetchRizAdminData();
        dataRef.current = loaded;
        setData(loaded);
      } catch (err: any) {
        if (showLoadingState) {
          showToast(err?.message || 'Gagal memuat data dari server database');
        }
      } finally {
        if (showLoadingState) setIsLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'RIZGRAPHY — Admin';

    syncFromServer(true);

    const onRefresh = () => {
      if (!modalRef.current && !uploadActiveRef.current) {
        syncFromServer(false);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        onRefresh();
      }
    };

    window.addEventListener('focus', onRefresh);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener('focus', onRefresh);
      document.removeEventListener('visibilitychange', onVisibility);
      document.title = prevTitle;
      if (uploadHideTimerRef.current) clearTimeout(uploadHideTimerRef.current);
      if (settingsTimerRef.current) clearTimeout(settingsTimerRef.current);
      if (coverPreviewBlobUrlRef.current) URL.revokeObjectURL(coverPreviewBlobUrlRef.current);
    };
  }, [syncFromServer]);

  // Non-passive mouse wheel zoom on interactive crop preview stage
  useEffect(() => {
    const stageEl = cropStageRef.current;
    if (modal?.kind !== 'folder' || !stageEl) return;
    const onWheel = (e: WheelEvent) => {
      if (stageEl.dataset.hasImage !== '1') return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      setCoverTransform((prev) => ({
        ...prev,
        zoom: Number(Math.min(3, Math.max(1, prev.zoom + delta)).toFixed(2)),
      }));
    };
    stageEl.addEventListener('wheel', onWheel, { passive: false });
    return () => stageEl.removeEventListener('wheel', onWheel);
  }, [modal?.kind]);

  // Revoke local object URL when folder modal closes
  useEffect(() => {
    if (modal?.kind !== 'folder' && coverPreviewBlobUrlRef.current) {
      URL.revokeObjectURL(coverPreviewBlobUrlRef.current);
      setCoverPreviewBlobUrl('');
      setCoverFile(null);
    }
  }, [modal?.kind]);

  const setLocalData = (updater: RizData | ((prev: RizData) => RizData)) => {
    const next = typeof updater === 'function' ? updater(dataRef.current) : updater;
    dataRef.current = next;
    setData(next);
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
    return `${base}/${f.slug}`;
  };

  // ---------- Modal Openers ----------
  const clearCoverUploadPreview = () => {
    if (coverPreviewBlobUrlRef.current) {
      URL.revokeObjectURL(coverPreviewBlobUrlRef.current);
    }
    setCoverPreviewBlobUrl('');
    setCoverFile(null);
  };

  const handleSelectCoverFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      showToast('Pilih file gambar untuk foto sampul');
      return;
    }
    if (coverPreviewBlobUrlRef.current) {
      URL.revokeObjectURL(coverPreviewBlobUrlRef.current);
    }
    const objUrl = URL.createObjectURL(file);
    setCoverFile(file);
    setCoverPreviewBlobUrl(objUrl);
    setCoverResetRequested(false);
    setCoverTransform({ ...DEFAULT_COVER_TRANSFORM });
  };

  const openFolderModal = (id?: string, parent = curFolderId) => {
    const existing = id ? folderById(id) : undefined;
    clearCoverUploadPreview();
    setCoverResetRequested(false);
    setCoverTransform({ ...DEFAULT_COVER_TRANSFORM });
    setIsDraggingCrop(false);
    cropDragRef.current = null;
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

  // ---------- Media Upload (Chunked 1.5 MB up to 5000 MB + Smooth 5%->100% Progress -> Production DB) ----------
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

      const trickleTimer = setInterval(() => {
        if (currentPct < 80) {
          const next = Math.min(80, currentPct + 5);
          updateProgress(next, `Mengunggah ${fileIndex}/${totalCount}…`);
        }
      }, 140);

      try {
        const uploaded = await api.uploadMedia(file, (pct) => {
          const scaled = Math.max(currentPct, Math.min(88, Math.round(5 + pct * 0.83)));
          updateProgress(scaled, `Mengunggah ${fileIndex}/${totalCount}…`);
        });

        const mediaRef = resolveMediaUrl(uploaded?.url);
        if (!mediaRef) {
          throw new Error('Server tidak mengembalikan URL media.');
        }
        const mediaId = uploaded?.id ?? null;

        let thumbRef = '';
        let thumbId: string | number | null = null;
        if (isVideo) {
          try {
            const thumbBlob = await extractVideoThumb(file);
            if (thumbBlob) {
              const thumbFile = new File([thumbBlob], `${itemId}-thumb.webp`, {
                type: 'image/webp',
              });
              const uploadedThumb = await api.uploadMedia(thumbFile);
              if (uploadedThumb?.url) {
                thumbRef = resolveMediaUrl(uploadedThumb.url);
                thumbId = uploadedThumb.id ?? null;
              }
            }
          } catch {
            // Optional video thumbnail upload failure does not abort video upload
          }
        }

        clearInterval(trickleTimer);
        updateProgress(93, 'Menyimpan ke database…');

        const parsedFolderId = Number(curFolderId);
        const parsedMediaId = mediaId !== null && mediaId !== undefined ? Number(mediaId) : NaN;
        const parsedThumbId = thumbId !== null && thumbId !== undefined ? Number(thumbId) : NaN;

        const uploadRes = await api.uploadRizgraphyItem({
          folder_id: Number.isFinite(parsedFolderId) && parsedFolderId > 0 ? parsedFolderId : curFolderId,
          media_id:
            Number.isFinite(parsedMediaId) && parsedMediaId > 0 ? parsedMediaId : mediaId,
          thumb_media_id:
            Number.isFinite(parsedThumbId) && parsedThumbId > 0 ? parsedThumbId : null,
          name: file.name,
          cap: '',
        });

        const resPayload = uploadRes?.data ?? uploadRes;
        if (
          resPayload &&
          (Array.isArray(resPayload.folders) || Array.isArray(resPayload.categories))
        ) {
          const normalized = normalizeRizData(resPayload);
          setLocalData((prev) => ({
            site: resPayload.site ? normalized.site : prev.site,
            folders: Array.isArray(resPayload.folders) ? normalized.folders : prev.folders,
            categories: Array.isArray(resPayload.categories)
              ? normalized.categories
              : normalizeRizCategories(prev.categories, normalized.folders),
          }));
        } else if (resPayload?.folder && typeof resPayload.folder === 'object') {
          const normalizedFolder = normalizeRizData({ folders: [resPayload.folder] }).folders[0];
          setLocalData((prev) => {
            const nextFolders = prev.folders.map((f) =>
              f.id === curFolderId ? normalizedFolder : f
            );
            return {
              ...prev,
              folders: nextFolders,
              categories: Array.isArray(resPayload.categories)
                ? normalizeRizCategories(resPayload.categories, nextFolders)
                : normalizeRizCategories(prev.categories, nextFolders),
            };
          });
        } else {
          const serverItem = resPayload?.item ?? resPayload;
          const savedWidth = Number(serverItem?.width ?? serverItem?.w ?? 0);
          const savedHeight = Number(serverItem?.height ?? serverItem?.h ?? 0);
          const savedItem: RizItem = {
            id: String(serverItem?.id ?? itemId),
            type: serverItem?.type === 'video' || isVideo ? 'video' : 'image',
            media: resolveMediaUrl(serverItem?.media ?? serverItem?.media_url ?? mediaRef),
            thumb: resolveMediaUrl(serverItem?.thumb ?? serverItem?.thumb_url ?? thumbRef),
            ...(Number.isFinite(savedWidth) && savedWidth > 0 && Number.isFinite(savedHeight) && savedHeight > 0
              ? { width: savedWidth, height: savedHeight }
              : {}),
            name: String(serverItem?.name ?? file.name),
            cap: String(serverItem?.cap ?? ''),
            size: Number(serverItem?.size ?? file.size),
            at: Number(serverItem?.at ?? Date.now()),
          };

          setLocalData((prev) => {
            const nextFolders = prev.folders.map((f) =>
              f.id === curFolderId ? { ...f, items: [...f.items, savedItem] } : f
            );
            return {
              ...prev,
              folders: nextFolders,
              categories: normalizeRizCategories(prev.categories, nextFolders),
            };
          });
        }

        uploadedAny = true;
        updateProgress(100, 'Tersimpan ke database ✓', true);
        if (fileIndex < totalCount) {
          await new Promise((r) => setTimeout(r, 280));
        }
      } catch (err: any) {
        clearInterval(trickleTimer);
        showToast(`Gagal mengunggah ${file.name}: ${err?.message || 'Error server'}`);
      }
    }

    if (uploadedAny) {
      await syncFromServer(false);
      uploadHideTimerRef.current = setTimeout(() => {
        setUploadProgress(null);
      }, 1700);
    } else {
      setUploadProgress(null);
    }
  };

  const handleHeroUpload = async (file: File) => {
    try {
      showToast('Mengunggah foto beranda…', true);
      const uploaded = await api.uploadMedia(file);
      const heroUrl = resolveMediaUrl(uploaded?.url);
      if (!heroUrl) {
        throw new Error('URL foto beranda tidak valid.');
      }

      await api.saveRizgraphySetting({
        ...dataRef.current.site,
        hero: heroUrl,
        hero_url: heroUrl,
        hero_id: uploaded?.id ?? null,
      });

      setLocalData((prev) => ({
        ...prev,
        site: { ...prev.site, hero: heroUrl },
      }));
      showToast('Foto beranda disimpan ke database ✓');
    } catch (err: any) {
      showToast(err?.message || 'Gagal mengunggah foto beranda');
    }
  };

  // ---------- Clipboard, Duplicate, Delete (Synced to Production DB) ----------
  const handleDeleteFolder = async (id: string) => {
    const f = folderById(id);
    if (!f) return;
    if (!window.confirm(`Hapus folder "${f.name}" beserta isi dan subfoldernya?`)) return;

    setIsMutating(true);
    try {
      await api.deleteRizgraphy({ target: 'folder', id });
      const treeIds = new Set(getRizTree(dataRef.current.folders, f).map((x) => x.id));
      setLocalData((prev) => ({
        ...prev,
        folders: prev.folders.filter((x) => !treeIds.has(x.id)),
      }));
      if (treeIds.has(curFolderId)) {
        setCurFolderId(f.parent);
      }
      await syncFromServer(false);
      showToast('Folder dihapus ✓');
    } catch (err: any) {
      showToast(err?.message || 'Gagal menghapus folder di server');
    } finally {
      setIsMutating(false);
    }
  };

  const handleDeleteSelected = async () => {
    if (!selectedIds.size) return;
    const ids = Array.from(selectedIds);
    if (!window.confirm(`Hapus ${ids.length} file dari database?`)) return;

    setIsMutating(true);
    try {
      if (ids.length === 1) {
        const hit = findItem(ids[0]);
        await api.deleteRizgraphy({
          target: 'item',
          id: ids[0],
          folder_id: hit?.folder.id || curFolderId,
        });
      } else {
        await api.deleteRizgraphy({
          target: 'items',
          ids,
          folder_id: curFolderId,
        });
      }
      const idSet = new Set(ids);
      setLocalData((prev) => ({
        ...prev,
        folders: prev.folders.map((f) => {
          const remaining = f.items.filter((i) => !idSet.has(i.id));
          const removedCover = f.cover && !remaining.some((i) => i.id === f.cover);
          return {
            ...f,
            items: remaining,
            cover: removedCover ? '' : f.cover,
            cover_url: removedCover ? '' : f.cover_url,
          };
        }),
      }));
      setSelectedIds(new Set());
      await syncFromServer(false);
      showToast(`${ids.length} file dihapus ✓`);
    } catch (err: any) {
      showToast(err?.message || 'Gagal menghapus file di server');
    } finally {
      setIsMutating(false);
    }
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
    if (clipboard.files.length && !destFolderId) {
      showToast('Buka folder tujuan dulu');
      return;
    }

    setIsMutating(true);
    let count = 0;

    try {
      for (const fid of clipboard.folders) {
        const f = dataRef.current.folders.find((x) => x.id === fid);
        if (!f) continue;
        if (clipboard.mode === 'cut') {
          if (getRizTree(dataRef.current.folders, f).some((x) => x.id === destFolderId)) {
            showToast('Folder tidak bisa dipindah ke dalam dirinya');
            setIsMutating(false);
            return;
          }
          await api.updateRizgraphy({ target: 'folder', id: fid, parent: destFolderId || '' });
        } else {
          const cloneSubtreeToServer = async (src: RizFolder, parentId: string, sameParent: boolean) => {
            const kids = getRizKids(dataRef.current.folders, src.id);
            const newId = uid();
            const newSlug = `${slugifyRiz(src.name)}-${newId.slice(-4)}`;
            const res = await api.createRizgraphyFolder({
              id: newId,
              parent: parentId,
              name: sameParent ? `${src.name} (salinan)` : src.name,
              slug: newSlug,
              desc: src.desc,
              cat: src.cat,
              vis: src.vis,
              date: src.date,
              cover: '',
              cover_ratio: src.cover_ratio,
            });
            const createdFolderId = String(res?.data?.id ?? newId);
            for (const it of src.items) {
              await api.uploadRizgraphyItem({
                folder_id: createdFolderId,
                id: uid(),
                type: it.type,
                media: it.media,
                thumb: it.thumb,
                name: it.name,
                cap: it.cap,
                size: it.size,
                at: Date.now(),
              });
            }
            for (const kid of kids) {
              await cloneSubtreeToServer(kid, createdFolderId, false);
            }
          };
          await cloneSubtreeToServer(f, destFolderId || '', f.parent === (destFolderId || ''));
        }
        count += 1;
      }

      if (clipboard.files.length && destFolderId) {
        for (const iid of clipboard.files) {
          const hit = findItem(iid);
          if (!hit) continue;
          if (clipboard.mode === 'cut') {
            if (hit.folder.id !== destFolderId) {
              await api.updateRizgraphy({
                target: 'item',
                id: iid,
                folder_id: destFolderId,
              });
            }
          } else {
            const dupName =
              hit.folder.id === destFolderId
                ? hit.item.name.replace(/(\.[^.]+)?$/, ' (salinan)$1')
                : hit.item.name;
            await api.uploadRizgraphyItem({
              folder_id: destFolderId,
              id: uid(),
              type: hit.item.type,
              media: hit.item.media,
              thumb: hit.item.thumb,
              name: dupName,
              cap: hit.item.cap,
              size: hit.item.size,
              at: Date.now(),
            });
          }
          count += 1;
        }
      }

      if (clipboard.mode === 'cut') setClipboard(null);
      setSelectedIds(new Set());
      await syncFromServer(false);
      showToast(`${count} item ditempel ✓`);
    } catch (err: any) {
      showToast(err?.message || 'Gagal menempel item ke server');
    } finally {
      setIsMutating(false);
    }
  };

  const handleDuplicateItems = async (targetId: string) => {
    const ids = !targetId || selectedIds.has(targetId) ? Array.from(selectedIds) : [targetId];
    if (!ids.length) return;

    setIsMutating(true);
    try {
      for (const iid of ids) {
        const hit = findItem(iid);
        if (!hit) continue;
        await api.uploadRizgraphyItem({
          folder_id: hit.folder.id,
          id: uid(),
          type: hit.item.type,
          media: hit.item.media,
          thumb: hit.item.thumb,
          name: hit.item.name.replace(/(\.[^.]+)?$/, ' (salinan)$1'),
          cap: hit.item.cap,
          size: hit.item.size,
          at: Date.now(),
        });
      }
      setSelectedIds(new Set());
      await syncFromServer(false);
      showToast('Diduplikat ✓');
    } catch (err: any) {
      showToast(err?.message || 'Gagal menduplikat file');
    } finally {
      setIsMutating(false);
    }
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
    showToast('Menyiapkan paket backup…', true);
    const current = dataRef.current;
    const byId = (id: string) => current.folders.find((x) => x.id === id);
    const isExportable = (f: RizFolder): boolean =>
      f.vis !== 'private' && (!f.parent || (Boolean(byId(f.parent)) && isExportable(byId(f.parent)!)));

    const exportObj = structuredClone(current);
    exportObj.folders = current.folders.filter(isExportable).map((f) => structuredClone(f));

    const zipFiles: Array<{ name: string; data: Uint8Array }> = [];
    const seen = new Set<string>();

    const fetchBinary = async (urlStr: string, fallbackName: string) => {
      if (!urlStr || seen.has(urlStr)) return;
      seen.add(urlStr);
      try {
        const res = await fetch(urlStr, { cache: 'no-store' });
        if (!res.ok) return;
        const buf = await res.arrayBuffer();
        const rawExt =
          (urlStr.split('?')[0].split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') ||
          'bin';
        zipFiles.push({
          name: `media/${fallbackName}.${rawExt}`,
          data: new Uint8Array(buf),
        });
      } catch {
        // Skip binary download if blocked
      }
    };

    if (exportObj.site.hero) {
      await fetchBinary(exportObj.site.hero, 'hero');
    }
    for (const f of exportObj.folders) {
      for (const it of f.items) {
        if (it.media) await fetchBinary(it.media, `item-${it.id}`);
        if (it.thumb && it.thumb !== it.media) await fetchBinary(it.thumb, `thumb-${it.id}`);
      }
    }

    zipFiles.unshift({
      name: 'rizgraphy-data.js',
      data: new TextEncoder().encode(`window.RIZ_DATA=${JSON.stringify(exportObj)};`),
    });

    const blob = buildZipBlob(zipFiles);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'rizgraphy-paket.zip';
    a.click();
    showToast('Paket backup diunduh ✓');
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

  const visibleItems = useMemo(
    () => matchedItems.slice(0, visibleCount),
    [matchedItems, visibleCount]
  );
  const remainingItemsCount = Math.max(0, matchedItems.length - visibleItems.length);

  // Reset progressive batch limit when switching folder, search query, or sort order
  useEffect(() => {
    setVisibleCount(RIZ_ADMIN_BATCH_SIZE);
  }, [curFolderId, qLower, sortKey]);

  // Progressive batch auto-load on scroll in Drive tab
  useEffect(() => {
    const sentinelEl = adminLoadMoreSentinelRef.current;
    if (tab !== 'drive' || !sentinelEl || visibleCount >= matchedItems.length) return;
    if (!('IntersectionObserver' in window)) return;

    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((prev) => Math.min(matchedItems.length, prev + RIZ_ADMIN_BATCH_SIZE));
        }
      },
      { rootMargin: '400px' }
    );
    io.observe(sentinelEl);
    return () => io.disconnect();
  }, [tab, visibleCount, matchedItems.length, viewMode, qLower]);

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
    try {
      const res = await api.mutateRizgraphyCategory({ action: 'create', name: trimmed });
      let created: RizCategory = {
        id: String(res?.data?.id ?? `cat-${uid()}`),
        name: String(res?.data?.name ?? trimmed),
        slug: String(res?.data?.slug ?? (slugifyRiz(trimmed) || `cat-${uid()}`)),
        folder_count: Number(res?.data?.folder_count ?? 0),
      };

      if (Array.isArray(res?.categories)) {
        const synced = normalizeRizCategories(res.categories, dataRef.current.folders);
        const match = synced.find((c) => c.name.toLowerCase() === trimmed.toLowerCase());
        if (match) created = match;
        setLocalData((prev) => ({ ...prev, categories: synced }));
      } else {
        setLocalData((prev) => ({
          ...prev,
          categories: [...(prev.categories || []), created],
        }));
      }
      await syncFromServer(false);
      showToast('Kategori ditambahkan ke database ✓');
      return created;
    } catch (err: any) {
      showToast(err?.message || 'Gagal menambah kategori ke database');
      return null;
    } finally {
      setIsMutatingCategory(false);
    }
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
      setLocalData((prev) => ({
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
      await syncFromServer(false);
      showToast('Kategori diperbarui di database ✓');
    } catch (err: any) {
      showToast(err?.message || 'Gagal memperbarui kategori');
    } finally {
      setIsMutatingCategory(false);
    }
  };

  const handleDeleteCategory = async (cat: RizCategory) => {
    if (!window.confirm(`Hapus kategori "${cat.name}" dari daftar kategori database?`)) return;
    setIsMutatingCategory(true);

    try {
      await api.mutateRizgraphyCategory({ action: 'delete', id: cat.id });
      setLocalData((prev) => ({
        ...prev,
        categories: (prev.categories || []).filter((c) => c.id !== cat.id),
      }));
      await syncFromServer(false);
      showToast('Kategori dihapus dari database ✓');
    } catch (err: any) {
      showToast(err?.message || 'Gagal menghapus kategori');
    } finally {
      setIsMutatingCategory(false);
    }
  };

  const handleDownloadItem = (it: RizItem) => {
    const fileName = (it.name || it.cap || 'file').trim();
    showToast(`Mengunduh ${fileName}…`);
    triggerDownload(getRizItemDownloadUrl(it.id), fileName);
  };

  const handleDownloadFolderZip = (f: RizFolder) => {
    const zipName = `${(f.name || f.slug || 'rizgraphy-folder').trim()}.zip`;
    showToast(`Mengunduh ${zipName}…`);
    triggerDownload(getRizFolderZipDownloadUrl(f.id), zipName);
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
          <RizAdminThumb
            value={cov}
            fallback={<div className="ph">{f.name[0] || 'R'}</div>}
            eager={idx < 6}
            fetchPriority={idx < 6 ? 'high' : undefined}
          />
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
          <button type="button" onClick={() => handleDownloadFolderZip(f)}>
            Download (.ZIP)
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
        <div className="fl-acts">
          <button
            type="button"
            title="Lihat / edit detail file"
            aria-label={`Lihat ${it.name}`}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              openFileModal(it.id);
            }}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z" />
              <circle cx="12" cy="12" r="2.8" />
            </svg>
          </button>
          <button
            type="button"
            title="Download file asli"
            aria-label={`Download ${it.name}`}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleDownloadItem(it);
            }}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 4v12m0 0-4.5-4.5M12 16l4.5-4.5M5 20h14" />
            </svg>
          </button>
        </div>
        <a
          className="im"
          href={`#file-${it.id}`}
          style={
            it.width && it.height
              ? { aspectRatio: `${it.width}/${it.height}` }
              : undefined
          }
          onClick={(e) => {
            e.preventDefault();
            openFileModal(it.id);
          }}
        >
          <RizAdminThumb
            value={it.thumb || (it.type === 'image' ? it.media : '')}
            fallbackValue={it.type === 'image' ? it.media : ''}
            fallback={<div className="ph">▶</div>}
            eager={idx < 6}
            fetchPriority={idx < 6 ? 'high' : undefined}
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

  const renderItemListRow = (it: RizItem, idx = 0) => {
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
            fallbackValue={it.type === 'image' ? it.media : ''}
            fallback={<div className="ph">▶</div>}
            eager={idx < 6}
            fetchPriority={idx < 6 ? 'high' : undefined}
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

  const saveSiteToServer = useCallback(
    async (sitePayload: RizSiteConfig, showSuccessToast = true) => {
      setIsSavingSettings(true);
      try {
        await api.saveRizgraphySetting({
          ...sitePayload,
          hero_url: sitePayload.hero,
          portfolio_url: sitePayload.portfolioUrl,
          public_url: sitePayload.publicUrl,
        });
        if (showSuccessToast) showToast('Pengaturan disimpan ke database ✓');
      } catch (err: any) {
        showToast(err?.message || 'Gagal menyimpan pengaturan ke server');
      } finally {
        setIsSavingSettings(false);
      }
    },
    [showToast]
  );

  const updateSiteField = (key: keyof RizSiteConfig, val: string) => {
    const nextSite: RizSiteConfig = { ...dataRef.current.site, [key]: val };
    setLocalData((prev) => ({
      ...prev,
      site: nextSite,
    }));
    if (settingsTimerRef.current) clearTimeout(settingsTimerRef.current);
    settingsTimerRef.current = setTimeout(() => {
      saveSiteToServer(nextSite, false);
    }, 900);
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
                  <>
                    <p className="mt">
                      Folder privat hanya terlihat di admin dan tidak ikut diekspor.
                    </p>
                    <div className="acts">
                      <button
                        type="button"
                        className="bt o"
                        onClick={() => handleDownloadFolderZip(currentFolder)}
                      >
                        Download Semua (.ZIP)
                      </button>
                    </div>
                  </>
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
                    <button
                      type="button"
                      className="bt o"
                      onClick={() => handleDownloadFolderZip(currentFolder)}
                    >
                      Download Semua (.ZIP)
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

            {isLoading ? (
              <p className="em">Memuat data RIZGRAPHY dari server database…</p>
            ) : qLower ? (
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
                    <h4>File · {matchedItems.length}</h4>
                    {viewMode === 'grid' ? (
                      <div className="gr">{visibleItems.map(renderItemCard)}</div>
                    ) : (
                      <div className="lt">
                        {renderListHeader()}
                        {visibleItems.map((it, idx) => renderItemListRow(it, idx))}
                      </div>
                    )}
                    {remainingItemsCount > 0 && (
                      <div ref={adminLoadMoreSentinelRef} className="riz-adm-more">
                        <button
                          type="button"
                          className="bt o"
                          onClick={() =>
                            setVisibleCount((prev) =>
                              Math.min(matchedItems.length, prev + RIZ_ADMIN_BATCH_SIZE)
                            )
                          }
                        >
                          Tampilkan Foto Lainnya ({remainingItemsCount})
                        </button>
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
                    <div className="gr">{visibleItems.map(renderItemCard)}</div>
                    {remainingItemsCount > 0 && (
                      <div ref={adminLoadMoreSentinelRef} className="riz-adm-more">
                        <button
                          type="button"
                          className="bt o"
                          onClick={() =>
                            setVisibleCount((prev) =>
                              Math.min(matchedItems.length, prev + RIZ_ADMIN_BATCH_SIZE)
                            )
                          }
                        >
                          Tampilkan Foto Lainnya ({remainingItemsCount})
                        </button>
                      </div>
                    )}
                  </>
                )}
                {!currentFolder && !matchedFolders.length && (
                  <p className="em">Belum ada folder di database. Buat folder pertamamu.</p>
                )}
              </>
            ) : (
              <>
                {matchedFolders.length > 0 || matchedItems.length > 0 ? (
                  <>
                    <div className="lt">
                      {renderListHeader()}
                      {matchedFolders.map(renderFolderListRow)}
                      {visibleItems.map((it, idx) => renderItemListRow(it, idx))}
                    </div>
                    {remainingItemsCount > 0 && (
                      <div ref={adminLoadMoreSentinelRef} className="riz-adm-more">
                        <button
                          type="button"
                          className="bt o"
                          onClick={() =>
                            setVisibleCount((prev) =>
                              Math.min(matchedItems.length, prev + RIZ_ADMIN_BATCH_SIZE)
                            )
                          }
                        >
                          Tampilkan Foto Lainnya ({remainingItemsCount})
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  !currentFolder && <p className="em">Belum ada folder di database. Buat folder pertamamu.</p>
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
                      disabled={isSavingSettings}
                      onClick={async () => {
                        const nextSite = { ...dataRef.current.site, hero: '' };
                        setLocalData((prev) => ({ ...prev, site: nextSite }));
                        await saveSiteToServer(nextSite, true);
                      }}
                    >
                      Hapus
                    </button>
                  )}
                </div>
              </div>

              <div className="acts" style={{ marginTop: 24 }}>
                <button
                  type="button"
                  className="bt"
                  disabled={isSavingSettings}
                  onClick={() => {
                    if (settingsTimerRef.current) clearTimeout(settingsTimerRef.current);
                    saveSiteToServer(dataRef.current.site, true);
                  }}
                >
                  {isSavingSettings ? 'Menyimpan…' : 'Simpan Pengaturan'}
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'pub' && (
          <div>
            <h1>Publikasi</h1>
            <div className="wd" style={{ marginTop: 28 }}>
              <div className="note">
                <b>Sinkronisasi Database Produksi Aktif:</b>
                <ol>
                  <li>
                    Seluruh folder, foto, video, kategori, dan pengaturan langsung disimpan ke server
                    database <code>api-portofolio.mkverse.my.id</code>.
                  </li>
                  <li>
                    Folder <b>Publik</b> langsung tampil di <code>/rizgraphy</code> pada seluruh
                    perangkat dan jaringan.
                  </li>
                  <li>
                    Folder <b>Tautan</b> tidak tampil di daftar publik, hanya dapat dibuka lewat
                    tautan uniknya. Folder <b>Privat</b> hanya tampil di Admin Panel.
                  </li>
                </ol>
              </div>

              <p className="mt" style={{ marginBottom: 22 }}>
                {`Terhubung ke server database · ${data.folders.length} folder · ${data.folders.reduce(
                  (acc, f) => acc + f.items.length,
                  0
                )} media · ${masterCategories.length} kategori.`}
              </p>

              <div className="acts">
                <button
                  type="button"
                  className="bt"
                  onClick={async () => {
                    await syncFromServer(true);
                    showToast('Data disegarkan dari database ✓');
                  }}
                >
                  Segarkan dari server
                </button>
                <button type="button" className="bt o" onClick={handlePackZip}>
                  Unduh backup paket (.zip)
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
              const activeCoverPreview = coverPreviewBlobUrl
                ? coverPreviewBlobUrl
                : coverResetRequested
                  ? editingFolder
                    ? getFolderFirstItemCover(data.folders, editingFolder)
                    : ''
                  : editingFolder
                    ? getFolderCover(data.folders, editingFolder)
                    : '';
              const hasCoverImage = Boolean(activeCoverPreview);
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
                  <div className="riz-cover-section">
                    <div className="riz-cover-head">
                      <span>Foto Sampul &amp; Crop Thumbnail</span>
                      <div className="riz-cover-btns">
                        <button
                          type="button"
                          className="bt o"
                          onClick={() => coverFileInputRef.current?.click()}
                        >
                          Unggah Foto Sampul
                        </button>
                        <button
                          type="button"
                          className="bt o"
                          disabled={coverResetRequested || (!coverFile && !editingFolder?.cover && !editingFolder?.cover_url)}
                          onClick={() => {
                            clearCoverUploadPreview();
                            setCoverResetRequested(true);
                            setCoverTransform({ ...DEFAULT_COVER_TRANSFORM });
                          }}
                        >
                          Reset Sampul
                        </button>
                      </div>
                    </div>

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

                    <div className="riz-crop-grid">
                      <div className="riz-crop-stage-wrap">
                        <div
                          ref={cropStageRef}
                          data-has-image={hasCoverImage ? '1' : '0'}
                          className={`riz-crop-stage${!hasCoverImage ? ' empty' : ''}${
                            isDraggingCrop ? ' dragging' : ''
                          }`}
                          style={{ '--ratio': folderRatio } as React.CSSProperties}
                          onPointerDown={(e) => {
                            if (!hasCoverImage) return;
                            e.preventDefault();
                            e.currentTarget.setPointerCapture(e.pointerId);
                            cropDragRef.current = {
                              pointerId: e.pointerId,
                              startX: e.clientX,
                              startY: e.clientY,
                              basePanX: coverTransform.x,
                              basePanY: coverTransform.y,
                            };
                            setIsDraggingCrop(true);
                          }}
                          onPointerMove={(e) => {
                            const drag = cropDragRef.current;
                            const stageEl = cropStageRef.current;
                            if (!drag || drag.pointerId !== e.pointerId || !stageEl) return;
                            const rect = stageEl.getBoundingClientRect();
                            const dxPct = ((e.clientX - drag.startX) / Math.max(1, rect.width)) * 100;
                            const dyPct = ((e.clientY - drag.startY) / Math.max(1, rect.height)) * 100;
                            setCoverTransform((prev) => ({
                              ...prev,
                              x: Math.round(Math.min(50, Math.max(-50, drag.basePanX + dxPct))),
                              y: Math.round(Math.min(50, Math.max(-50, drag.basePanY + dyPct))),
                            }));
                          }}
                          onPointerUp={() => {
                            cropDragRef.current = null;
                            setIsDraggingCrop(false);
                          }}
                          onPointerCancel={() => {
                            cropDragRef.current = null;
                            setIsDraggingCrop(false);
                          }}
                        >
                          {hasCoverImage ? (
                            <div
                              className="riz-crop-layer"
                              style={{
                                transform: `translate(${coverTransform.x}%, ${coverTransform.y}%) scale(${coverTransform.zoom})`,
                              }}
                            >
                              <img src={activeCoverPreview} alt={folderName || 'Sampul folder'} draggable={false} />
                            </div>
                          ) : (
                            <div className="ph" style={{ fontSize: 40 }}>
                              {folderName[0] || 'R'}
                            </div>
                          )}
                          {hasCoverImage && <div className="riz-crop-guides" aria-hidden="true" />}
                          {hasCoverImage && <span className="riz-crop-hint">Drag / Scroll</span>}
                          <span className="riz-ratio-badge">{folderRatio}</span>
                        </div>
                      </div>

                      <div className="riz-crop-controls">
                        <label className="riz-slider-field">
                          <div className="riz-slider-top">
                            <span>Zoom</span>
                            <b>{`${coverTransform.zoom.toFixed(2)}×`}</b>
                          </div>
                          <input
                            type="range"
                            min={1}
                            max={3}
                            step={0.01}
                            disabled={!hasCoverImage}
                            value={coverTransform.zoom}
                            onChange={(e) => {
                              const z = Number(e.target.value);
                              setCoverTransform((prev) => ({ ...prev, zoom: z }));
                            }}
                          />
                        </label>

                        <label className="riz-slider-field">
                          <div className="riz-slider-top">
                            <span>Geser Horizontal</span>
                            <b>{`${coverTransform.x > 0 ? '+' : ''}${Math.round(coverTransform.x)}%`}</b>
                          </div>
                          <input
                            type="range"
                            min={-50}
                            max={50}
                            step={1}
                            disabled={!hasCoverImage}
                            value={coverTransform.x}
                            onChange={(e) => {
                              const x = Number(e.target.value);
                              setCoverTransform((prev) => ({ ...prev, x }));
                            }}
                          />
                        </label>

                        <label className="riz-slider-field">
                          <div className="riz-slider-top">
                            <span>Geser Vertikal</span>
                            <b>{`${coverTransform.y > 0 ? '+' : ''}${Math.round(coverTransform.y)}%`}</b>
                          </div>
                          <input
                            type="range"
                            min={-50}
                            max={50}
                            step={1}
                            disabled={!hasCoverImage}
                            value={coverTransform.y}
                            onChange={(e) => {
                              const y = Number(e.target.value);
                              setCoverTransform((prev) => ({ ...prev, y }));
                            }}
                          />
                        </label>

                        <div className="riz-crop-foot">
                          <button
                            type="button"
                            className="bt o"
                            style={{ padding: '.55em 1.05em', fontSize: 10 }}
                            disabled={
                              !hasCoverImage ||
                              (coverTransform.zoom === 1 &&
                                coverTransform.x === 0 &&
                                coverTransform.y === 0)
                            }
                            onClick={() => setCoverTransform({ ...DEFAULT_COVER_TRANSFORM })}
                          >
                            Reset Posisi
                          </button>
                          <small>
                            {coverFile
                              ? `File: ${coverFile.name}`
                              : coverResetRequested
                                ? 'Pakai foto pertama folder'
                                : hasCoverImage
                                  ? 'Seret pratinjau untuk atur crop'
                                  : 'Belum ada foto sampul'}
                          </small>
                        </div>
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
                      disabled={isMutating}
                      onClick={async () => {
                        const trimmed = folderName.trim();
                        if (!trimmed) {
                          showToast('Isi nama folder');
                          return;
                        }
                        setIsMutating(true);
                        try {
                          const hasTransformChanged =
                            coverTransform.zoom !== 1 ||
                            coverTransform.x !== 0 ||
                            coverTransform.y !== 0;
                          const cropSource: File | string | null = coverFile
                            ? coverFile
                            : hasTransformChanged && activeCoverPreview
                              ? activeCoverPreview
                              : null;

                          let uploadedCoverMediaId: number | string | null | undefined = undefined;
                          let uploadedCoverUrl = '';

                          if (cropSource) {
                            const croppedBlob = await renderCroppedCoverBlob(
                              cropSource,
                              folderRatio,
                              coverTransform,
                              1000
                            );
                            const safeBase = slugifyRiz(trimmed) || 'folder-cover';
                            const croppedFile = new File([croppedBlob], `${safeBase}-cover.webp`, {
                              type: croppedBlob.type || 'image/webp',
                            });
                            const mediaRes = await api.uploadMedia(croppedFile);
                            if (!mediaRes?.url || mediaRes.id === null || mediaRes.id === undefined) {
                              throw new Error('Gagal mengunggah hasil crop foto sampul ke server.');
                            }
                            const numId = Number(mediaRes.id);
                            uploadedCoverMediaId =
                              Number.isFinite(numId) && numId > 0 ? numId : mediaRes.id;
                            uploadedCoverUrl = resolveMediaUrl(mediaRes.url);
                          }

                          if (modal.id) {
                            const targetId = modal.id;
                            const updatePayload: Record<string, any> = {
                              target: 'folder',
                              id: targetId,
                              name: trimmed,
                              desc: folderDesc,
                              cat: folderCat.trim(),
                              date: folderDate,
                              vis: folderVis,
                              cover_ratio: folderRatio,
                              cover_transform: coverTransform,
                            };
                            if (uploadedCoverMediaId !== undefined) {
                              updatePayload.cover_media_id = uploadedCoverMediaId;
                              updatePayload.cover_url = uploadedCoverUrl;
                              updatePayload.cover = uploadedCoverUrl;
                            } else if (coverResetRequested) {
                              updatePayload.cover_media_id = null;
                              updatePayload.cover = '';
                              updatePayload.cover_url = '';
                            }

                            await api.updateRizgraphy(updatePayload as any);
                            setLocalData((prev) => ({
                              ...prev,
                              folders: prev.folders.map((f) => {
                                if (f.id !== targetId) return f;
                                return {
                                  ...f,
                                  name: trimmed,
                                  desc: folderDesc,
                                  cat: folderCat.trim(),
                                  date: folderDate,
                                  vis: folderVis,
                                  cover_ratio: folderRatio,
                                  cover_transform: coverTransform,
                                  ...(uploadedCoverMediaId !== undefined
                                    ? { cover: uploadedCoverUrl, cover_url: uploadedCoverUrl }
                                    : coverResetRequested
                                      ? { cover: '', cover_url: '' }
                                      : {}),
                                };
                              }),
                            }));
                            clearCoverUploadPreview();
                            await syncFromServer(false);
                            showToast('Folder diperbarui di database ✓');
                          } else {
                            const newId = uid();
                            const slug = `${slugifyRiz(trimmed)}-${newId.slice(-4)}`;
                            const res = await api.createRizgraphyFolder({
                              id: newId,
                              parent: modal.parent,
                              name: trimmed,
                              slug,
                              desc: folderDesc,
                              cat: folderCat.trim(),
                              vis: folderVis,
                              date: folderDate,
                              cover: uploadedCoverUrl || '',
                              cover_url: uploadedCoverUrl || '',
                              cover_media_id: uploadedCoverMediaId ?? null,
                              cover_ratio: folderRatio,
                              cover_transform: coverTransform,
                            });
                            const created = res?.data;
                            const newFolder: RizFolder = {
                              id: String(created?.id ?? newId),
                              parent: String(created?.parent ?? modal.parent),
                              name: String(created?.name ?? trimmed),
                              slug: String(created?.slug ?? slug),
                              desc: String(created?.desc ?? folderDesc),
                              cat: String(created?.cat ?? folderCat.trim()),
                              vis: created?.vis === 'private' || created?.vis === 'link' ? created.vis : folderVis,
                              date: String(created?.date ?? folderDate),
                              cover: String(created?.cover ?? uploadedCoverUrl ?? ''),
                              cover_url: resolveMediaUrl(created?.cover_url ?? uploadedCoverUrl ?? ''),
                              cover_ratio: normalizeCoverRatio(created?.cover_ratio ?? folderRatio),
                              cover_transform: coverTransform,
                              items: [],
                            };
                            setLocalData((prev) => ({
                              ...prev,
                              folders: [...prev.folders, newFolder],
                            }));
                            clearCoverUploadPreview();
                            await syncFromServer(false);
                            showToast('Folder disimpan ke database ✓');
                          }
                          setModal(null);
                        } catch (err: any) {
                          showToast(err?.message || 'Gagal menyimpan folder ke database');
                        } finally {
                          setIsMutating(false);
                        }
                      }}
                    >
                      {isMutating ? 'Menyimpan…' : 'Simpan'}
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
                    <RizAdminPreviewVideo
                      value={modalItemResult.item.media}
                      poster={modalItemResult.item.thumb}
                    />
                  ) : (
                    <RizAdminThumb
                      value={modalItemResult.item.media}
                      fallback={null}
                      eager
                    />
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
                    disabled={isMutating}
                    onClick={async () => {
                      const nextName = fileNameInput.trim() || modalItemResult.item.name;
                      setIsMutating(true);
                      try {
                        await api.updateRizgraphy({
                          target: 'item',
                          id: modalItemResult.item.id,
                          name: nextName,
                          cap: fileCapInput,
                          folder_id: fileFolderInput,
                        });
                        const updatedItem: RizItem = {
                          ...modalItemResult.item,
                          cap: fileCapInput,
                          name: nextName,
                        };
                        setLocalData((prev) => ({
                          ...prev,
                          folders: prev.folders.map((f) => {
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
                          }),
                        }));
                        await syncFromServer(false);
                        setModal(null);
                        showToast('File diperbarui ✓');
                      } catch (err: any) {
                        showToast(err?.message || 'Gagal memperbarui file');
                      } finally {
                        setIsMutating(false);
                      }
                    }}
                  >
                    Simpan
                  </button>
                  <button
                    type="button"
                    className="bt o"
                    disabled={isMutating}
                    onClick={async () => {
                      const targetFolder = modalItemResult.folder;
                      const coverItem = modalItemResult.item;
                      const coverUrl = coverItem.thumb || (coverItem.type === 'image' ? coverItem.media : '');
                      setIsMutating(true);
                      try {
                        await api.updateRizgraphy({
                          target: 'folder',
                          id: targetFolder.id,
                          cover: coverItem.id,
                          cover_url: coverUrl,
                          cover_ratio: targetFolder.cover_ratio || '1/1.02',
                        });
                        setLocalData((prev) => ({
                          ...prev,
                          folders: prev.folders.map((f) =>
                            f.id === targetFolder.id
                              ? { ...f, cover: coverItem.id, cover_url: coverUrl }
                              : f
                          ),
                        }));
                        await syncFromServer(false);
                        setModal(null);
                        showToast('Sampul diatur ke database ✓');
                      } catch (err: any) {
                        showToast(err?.message || 'Gagal mengatur sampul');
                      } finally {
                        setIsMutating(false);
                      }
                    }}
                  >
                    Jadikan sampul
                  </button>
                  <button
                    type="button"
                    className="bt o"
                    onClick={() => handleDownloadItem(modalItemResult.item)}
                  >
                    Download File
                  </button>
                  <button
                    type="button"
                    className="bt d"
                    disabled={isMutating}
                    onClick={async () => {
                      if (!window.confirm('Hapus file ini dari database?')) return;
                      setIsMutating(true);
                      try {
                        await api.deleteRizgraphy({
                          target: 'item',
                          id: modalItemResult.item.id,
                          folder_id: modalItemResult.folder.id,
                        });
                        setLocalData((prev) => ({
                          ...prev,
                          folders: prev.folders.map((f) => {
                            if (f.id !== modalItemResult.folder.id) return f;
                            const remaining = f.items.filter((i) => i.id !== modalItemResult.item.id);
                            const removedCover = f.cover === modalItemResult.item.id;
                            return {
                              ...f,
                              items: remaining,
                              cover: removedCover ? '' : f.cover,
                              cover_url: removedCover ? '' : f.cover_url,
                            };
                          }),
                        }));
                        await syncFromServer(false);
                        setModal(null);
                        showToast('File dihapus ✓');
                      } catch (err: any) {
                        showToast(err?.message || 'Gagal menghapus file');
                      } finally {
                        setIsMutating(false);
                      }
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
                    disabled={isMutating}
                    onClick={async () => {
                      setIsMutating(true);
                      try {
                        if (modal.targetKind === 'f') {
                          await api.updateRizgraphy({
                            target: 'folder',
                            id: modal.targetId,
                            parent: moveTargetId,
                          });
                          setLocalData((prev) => ({
                            ...prev,
                            folders: prev.folders.map((f) =>
                              f.id === modal.targetId ? { ...f, parent: moveTargetId } : f
                            ),
                          }));
                        } else if (moveTargetId) {
                          const ids =
                            !modal.targetId || selectedIds.has(modal.targetId)
                              ? Array.from(selectedIds)
                              : [modal.targetId];
                          for (const iid of ids) {
                            await api.updateRizgraphy({
                              target: 'item',
                              id: iid,
                              folder_id: moveTargetId,
                            });
                          }
                          setSelectedIds(new Set());
                        }
                        await syncFromServer(false);
                        setModal(null);
                        showToast('Dipindahkan ✓');
                      } catch (err: any) {
                        showToast(err?.message || 'Gagal memindahkan ke server');
                      } finally {
                        setIsMutating(false);
                      }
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
                    onKeyDown={async (e) => {
                      if (e.key === 'Enter') {
                        const v = renameInput.trim();
                        if (!v) return;
                        setIsMutating(true);
                        try {
                          await api.updateRizgraphy({
                            target: modal.targetKind === 'f' ? 'folder' : 'item',
                            id: modal.targetId,
                            name: v,
                          });
                          if (modal.targetKind === 'f') {
                            setLocalData((prev) => ({
                              ...prev,
                              folders: prev.folders.map((f) =>
                                f.id === modal.targetId ? { ...f, name: v } : f
                              ),
                            }));
                          } else {
                            setLocalData((prev) => ({
                              ...prev,
                              folders: prev.folders.map((f) => ({
                                ...f,
                                items: f.items.map((i) =>
                                  i.id === modal.targetId ? { ...i, name: v } : i
                                ),
                              })),
                            }));
                          }
                          await syncFromServer(false);
                          setModal(null);
                          showToast('Nama diperbarui ✓');
                        } catch (err: any) {
                          showToast(err?.message || 'Gagal mengganti nama');
                        } finally {
                          setIsMutating(false);
                        }
                      }
                    }}
                  />
                </label>
                <div className="acts">
                  <button
                    type="button"
                    className="bt"
                    disabled={isMutating}
                    onClick={async () => {
                      const v = renameInput.trim();
                      if (!v) {
                        setModal(null);
                        return;
                      }
                      setIsMutating(true);
                      try {
                        await api.updateRizgraphy({
                          target: modal.targetKind === 'f' ? 'folder' : 'item',
                          id: modal.targetId,
                          name: v,
                        });
                        if (modal.targetKind === 'f') {
                          setLocalData((prev) => ({
                            ...prev,
                            folders: prev.folders.map((f) =>
                              f.id === modal.targetId ? { ...f, name: v } : f
                            ),
                          }));
                        } else {
                          setLocalData((prev) => ({
                            ...prev,
                            folders: prev.folders.map((f) => ({
                              ...f,
                              items: f.items.map((i) =>
                                i.id === modal.targetId ? { ...i, name: v } : i
                              ),
                            })),
                          }));
                        }
                        await syncFromServer(false);
                        setModal(null);
                        showToast('Nama diperbarui ✓');
                      } catch (err: any) {
                        showToast(err?.message || 'Gagal mengganti nama');
                      } finally {
                        setIsMutating(false);
                      }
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
                  if (hit) handleDownloadItem(hit.item);
                  setCtxMenu(null);
                }}
              >
                Download File Asli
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
                onClick={async () => {
                  const hit = findItem(ctxMenu.targetId);
                  setCtxMenu(null);
                  if (hit) {
                    const coverUrl =
                      hit.item.thumb || (hit.item.type === 'image' ? hit.item.media : '');
                    try {
                      await api.updateRizgraphy({
                        target: 'folder',
                        id: hit.folder.id,
                        cover: hit.item.id,
                        cover_url: coverUrl,
                        cover_ratio: hit.folder.cover_ratio || '1/1.02',
                      });
                      setLocalData((prev) => ({
                        ...prev,
                        folders: prev.folders.map((f) =>
                          f.id === hit.folder.id
                            ? { ...f, cover: hit.item.id, cover_url: coverUrl }
                            : f
                        ),
                      }));
                      await syncFromServer(false);
                      showToast('Sampul diatur ke database ✓');
                    } catch (err: any) {
                      showToast(err?.message || 'Gagal mengatur sampul');
                    }
                  }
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
              <button
                type="button"
                onClick={() => {
                  const f = folderById(ctxMenu.targetId);
                  if (f) handleDownloadFolderZip(f);
                  setCtxMenu(null);
                }}
              >
                Download Semua (.ZIP)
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
      <input
        ref={coverFileInputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleSelectCoverFile(f);
          e.target.value = '';
        }}
      />
    </div>
  );
}
