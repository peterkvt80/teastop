import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { TeletextGrid } from './components/TeletextGrid';
import {
  DEFAULT_PROJECTS,
  DEFAULT_SERVICES,
  GUIDE_PAGES,
  SLUG_TO_PAGE,
} from './data/teletextData';
import {
  checkIsAdmin,
  DEFAULT_NEWSFLASH_TEXT,
  deleteProjectFromCloud,
  deleteServiceFromCloud,
  NEWSFLASH_MAX_LEN,
  saveNewsflashToCloud,
  saveProjectToCloud,
  saveServiceToCloud,
  SERVICE_CAPTION_MAX_LEN,
  SERVICE_DESC_MAX_LEN,
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
  subscribeNewsflash,
  subscribePublicProjects,
  subscribePublicServices,
  syncDefaultsToCloud,
  URL_MAX_LEN,
} from './firebase';
import type {
  ProjectCategory,
  TeletextProject,
  TeletextRun,
  TeletextService,
} from './types/teletext';
import {
  formatTeletextClock,
  getLineIndexForCaret,
  layoutNotesLines,
  wrapWords,
} from './utils/gridHelpers';
import {
  buildTeletextScreen,
  buildTtiViewerScreen,
  overlayContextMenu,
  TTI_VIEWER_VISIBLE_ROWS,
  type FormState,
  type Pg2EditState,
  type ServiceFormState,
} from './utils/pageBuilder';
import {
  buildEditTfUrl,
  buildTtiSource,
  buildZxnetEditorUrl,
  wrapTtiLinesForGrid,
} from './utils/zxnetExport';

const OVERVIEW_WIDTH = 33;
const OVERVIEW_VISIBLE_ROWS = 3;
const OVERVIEW_MAX_LEN = 216;
const NEWSFLASH_WIDTH = 30;
const NEWSFLASH_VISIBLE_ROWS = 6;

function nextAvailableServicePage(services: TeletextService[]): string {
  const used = new Set(services.map((s) => s.page));
  for (let n = 402; n <= 499; n++) {
    const s = String(n);
    if (!used.has(s)) return s;
  }
  return '499';
}

function nextAvailablePage(projects: TeletextProject[]): string {
  const used = new Set(projects.map((p) => p.page));
  for (let n = 310; n <= 399; n++) {
    const s = String(n);
    if (!used.has(s)) return s;
  }
  return '399';
}

function resolveInitialPage(): string {
  const hash = window.location.hash.replace(/^#/, '').toLowerCase();
  if (!hash) return '100';
  if (/^\d{3}$/.test(hash)) return hash;
  if (SLUG_TO_PAGE[hash]) return SLUG_TO_PAGE[hash];
  return '100';
}

export default function App() {
  const [cloudProjects, setCloudProjects] = useState<TeletextProject[]>([]);
  const [cloudServices, setCloudServices] = useState<TeletextService[]>([]);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [cloudStatusMsg, setCloudStatusMsg] = useState<string | null>(null);
  const [asyncError, setAsyncError] = useState<Error | null>(null);

  if (asyncError) {
    throw asyncError;
  }

  const projects = useMemo<TeletextProject[]>(() => {
    const byPage = new Map<string, TeletextProject>();
    for (const def of DEFAULT_PROJECTS) {
      byPage.set(def.page, def);
    }
    for (const cloud of cloudProjects) {
      byPage.set(cloud.page, cloud);
    }
    return Array.from(byPage.values());
  }, [cloudProjects]);

  const services = useMemo<TeletextService[]>(() => {
    const byPage = new Map<string, TeletextService>();
    for (const def of DEFAULT_SERVICES) {
      byPage.set(def.page, def);
    }
    for (const cloud of cloudServices) {
      byPage.set(cloud.page, cloud);
    }
    return Array.from(byPage.values());
  }, [cloudServices]);

  const cloudPageSet = useMemo(
    () => new Set(cloudProjects.map((p) => p.page)),
    [cloudProjects]
  );

  const cloudServicePageSet = useMemo(
    () => new Set(cloudServices.map((s) => s.page)),
    [cloudServices]
  );

  const hasUnsyncedDefaults = useMemo(
    () => DEFAULT_PROJECTS.some((d) => !cloudPageSet.has(d.page)),
    [cloudPageSet]
  );

  const [currentPage, setCurrentPage] = useState<string>(resolveInitialPage);
  const [subpageIndex, setSubpageIndex] = useState<number>(0);
  const [pageBuffer, setPageBuffer] = useState<string>('');
  const [isPageInputActive, setIsPageInputActive] = useState<boolean>(false);
  const [clock, setClock] = useState<string>(() => formatTeletextClock(new Date()));

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<ProjectCategory | 'ALL'>('ALL');
  const [isSearchActive, setIsSearchActive] = useState<boolean>(false);
  const [activeCaret, setActiveCaret] = useState<number>(0);
  const [notesScrollTop, setNotesScrollTop] = useState<number>(0);
  const [pg2Edit, setPg2Edit] = useState<Pg2EditState | null>(null);
  const [pageHistory, setPageHistory] = useState<string[]>([]);
  const [contextMenu, setContextMenu] = useState<{
    open: boolean;
    anchorRow: number;
  }>({ open: false, anchorRow: 6 });
  const [ttiViewer, setTtiViewer] = useState<{
    open: boolean;
    scrollTop: number;
    statusMsg: string | null;
  }>({ open: false, scrollTop: 0, statusMsg: null });

  const [newsflashText, setNewsflashText] = useState<string>(DEFAULT_NEWSFLASH_TEXT);
  const [isNewsflashActive, setIsNewsflashActive] = useState<boolean>(false);
  const [newsflashScrollTop, setNewsflashScrollTop] = useState<number>(0);
  const [newsflashStatusMsg, setNewsflashStatusMsg] = useState<string>('CLICK BOX TO TYPE');

  const newsflashDirtyRef = useRef<boolean>(false);
  const newsflashSyncedRef = useRef<string>(DEFAULT_NEWSFLASH_TEXT);
  const newsflashSaveTimerRef = useRef<number | null>(null);

  const [formState, setFormState] = useState<FormState>(() => ({
    mode: 'add',
    page: nextAvailablePage(DEFAULT_PROJECTS),
    title: '',
    shortDesc: '',
    category: 'TOOL',
    year: String(new Date().getFullYear()),
    url: 'https://',
    notes: '',
    activeField: 'title',
  }));

  const [serviceFormState, setServiceFormState] = useState<ServiceFormState>(() => ({
    mode: 'add',
    page: nextAvailableServicePage(DEFAULT_SERVICES),
    title: '',
    serviceType: 'Broadcast',
    description: '',
    linkCaption: '',
    url: 'https://',
    activeField: 'svcTitle',
  }));
  const [serviceDescScrollTop, setServiceDescScrollTop] = useState<number>(0);

  const tuneTimerRef = useRef<number | null>(null);
  const statusTimerRef = useRef<number | null>(null);
  const ttiStatusTimerRef = useRef<number | null>(null);
  const currentPageRef = useRef<string>(currentPage);
  currentPageRef.current = currentPage;

  const flashTtiStatus = useCallback((msg: string) => {
    setTtiViewer((prev) => ({ ...prev, statusMsg: msg.slice(0, 38).toUpperCase() }));
    if (ttiStatusTimerRef.current) {
      window.clearTimeout(ttiStatusTimerRef.current);
    }
    ttiStatusTimerRef.current = window.setTimeout(() => {
      setTtiViewer((prev) => ({ ...prev, statusMsg: null }));
    }, 3000);
  }, []);

  const flashStatus = useCallback((msg: string) => {
    setCloudStatusMsg(msg.slice(0, 38).toUpperCase());
    if (statusTimerRef.current) {
      window.clearTimeout(statusTimerRef.current);
    }
    statusTimerRef.current = window.setTimeout(() => {
      setCloudStatusMsg(null);
    }, 4000);
  }, []);

  // Auth listener & admin check
  useEffect(() => {
    const unsub = subscribeAuth((nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        checkIsAdmin(nextUser)
          .then(setIsAdmin)
          .catch(() => setIsAdmin(false));
      } else {
        setIsAdmin(false);
      }
    });
    return unsub;
  }, []);

  // Live Firestore subscription for global public teletext projects
  useEffect(() => {
    if (!authReady) return;
    const unsub = subscribePublicProjects(
      (list) => {
        setCloudProjects(list);
      },
      (err) => {
        setAsyncError(err);
      }
    );
    return unsub;
  }, [authReady]);

  // Live Firestore subscription for magazine 400 browsable services
  useEffect(() => {
    if (!authReady) return;
    const unsub = subscribePublicServices(
      (list) => {
        setCloudServices(list);
      },
      (err) => {
        setAsyncError(err);
      }
    );
    return unsub;
  }, [authReady]);

  // Live Firestore subscription for P150 Newsflash only while viewing page 150
  useEffect(() => {
    if (currentPage !== '150') return;
    setNewsflashStatusMsg('LOADING LIVE...');
    const unsub = subscribeNewsflash(
      (text) => {
        newsflashSyncedRef.current = text;
        if (!newsflashDirtyRef.current) {
          setNewsflashText(text);
          setNewsflashStatusMsg('SAVED LIVE');
        }
      },
      () => {
        setNewsflashStatusMsg('ERROR LOADING');
      }
    );
    return unsub;
  }, [currentPage]);

  const persistNewsflash = useCallback(async (text: string) => {
    if (newsflashSaveTimerRef.current !== null) {
      window.clearTimeout(newsflashSaveTimerRef.current);
      newsflashSaveTimerRef.current = null;
    }
    const clean = text.replace(/[\r\n]+/g, ' ').slice(0, NEWSFLASH_MAX_LEN);
    setNewsflashStatusMsg('SAVING...');
    try {
      const saved = await saveNewsflashToCloud(clean);
      newsflashSyncedRef.current = saved;
      newsflashDirtyRef.current = false;
      setNewsflashStatusMsg('SAVED LIVE');
    } catch {
      setNewsflashStatusMsg('ERROR SAVING');
    }
  }, []);

  useEffect(() => {
    return () => {
      if (newsflashSaveTimerRef.current !== null) {
        window.clearTimeout(newsflashSaveTimerRef.current);
      }
    };
  }, []);

  // Live Teletext clock
  useEffect(() => {
    const id = window.setInterval(() => {
      setClock(formatTeletextClock(new Date()));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Sync URL hash
  useEffect(() => {
    const onHashChange = () => {
      const next = resolveInitialPage();
      const prev = currentPageRef.current;
      if (next !== prev) {
        setPageHistory((hist) =>
          hist[hist.length - 1] === prev ? hist : [...hist.slice(-49), prev]
        );
      }
      setCurrentPage(next);
      setSubpageIndex(0);
      setContextMenu((m) => (m.open ? { ...m, open: false } : m));
      setTtiViewer((v) => (v.open ? { open: false, scrollTop: 0, statusMsg: null } : v));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Dismiss right-click context menu when clicking outside it
  useEffect(() => {
    if (!contextMenu.open) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('[data-ttx-menu="true"]')) return;
      setContextMenu((m) => (m.open ? { ...m, open: false } : m));
    };
    window.addEventListener('mousedown', onMouseDown);
    return () => window.removeEventListener('mousedown', onMouseDown);
  }, [contextMenu.open]);

  const navigateToPage = useCallback(
    (page: string, options?: { recordHistory?: boolean }) => {
      const clean = page.padStart(3, '0').slice(0, 3);
      const prev = currentPageRef.current;
      if (options?.recordHistory !== false && clean !== prev) {
        setPageHistory((hist) =>
          hist[hist.length - 1] === prev ? hist : [...hist.slice(-49), prev]
        );
      }
      setCurrentPage(clean);
      setSubpageIndex(0);
      setPageBuffer('');
      setIsPageInputActive(false);
      setIsSearchActive(false);
      setIsNewsflashActive(false);
      setPg2Edit(null);
      setContextMenu((m) => (m.open ? { ...m, open: false } : m));
      setTtiViewer((v) => (v.open ? { open: false, scrollTop: 0, statusMsg: null } : v));
      window.location.hash = clean;

      if (clean === '301') {
        const keepEdit = formState.mode === 'edit' && Boolean(formState.originalPage);
        if (!keepEdit) {
          setActiveCaret(0);
          setNotesScrollTop(0);
          setFormState({
            mode: 'add',
            page: nextAvailablePage(projects),
            title: '',
            shortDesc: '',
            category: 'TOOL',
            year: String(new Date().getFullYear()),
            url: 'https://',
            notes: '',
            activeField: 'title',
            errorMsg: undefined,
          });
        }
      } else if (clean === '401') {
        const keepSvcEdit =
          serviceFormState.mode === 'edit' && Boolean(serviceFormState.originalPage);
        if (!keepSvcEdit) {
          setActiveCaret(0);
          setServiceDescScrollTop(0);
          setServiceFormState({
            mode: 'add',
            page: nextAvailableServicePage(services),
            title: '',
            serviceType: 'Broadcast',
            description: '',
            linkCaption: '',
            url: 'https://',
            activeField: 'svcTitle',
            errorMsg: undefined,
          });
        }
      }
    },
    [
      formState.mode,
      formState.originalPage,
      projects,
      serviceFormState.mode,
      serviceFormState.originalPage,
      services,
    ]
  );

  const commitPageBuffer = useCallback(
    (digits: string) => {
      if (tuneTimerRef.current) {
        window.clearTimeout(tuneTimerRef.current);
      }
      tuneTimerRef.current = window.setTimeout(() => {
        navigateToPage(digits);
      }, 240);
    },
    [navigateToPage]
  );

  const { rows, totalSubpages } = useMemo(
    () =>
      buildTeletextScreen({
        currentPage,
        subpageIndex,
        pageBuffer,
        isPageInputActive,
        clock,
        projects,
        services,
        searchQuery,
        categoryFilter,
        isSearchActive,
        formState,
        serviceFormState,
        serviceDescScrollTop,
        activeCaret,
        notesScrollTop,
        pg2Edit,
        authReady,
        userUid: user?.uid ?? null,
        isAdmin,
        isSaving,
        cloudStatusMsg,
        hasUnsyncedDefaults,
        newsflashText,
        isNewsflashActive,
        newsflashScrollTop,
        newsflashStatusMsg,
      }),
    [
      currentPage,
      subpageIndex,
      pageBuffer,
      isPageInputActive,
      clock,
      projects,
      services,
      searchQuery,
      categoryFilter,
      isSearchActive,
      formState,
      serviceFormState,
      serviceDescScrollTop,
      activeCaret,
      notesScrollTop,
      pg2Edit,
      authReady,
      user?.uid,
      isAdmin,
      isSaving,
      cloudStatusMsg,
      hasUnsyncedDefaults,
      newsflashText,
      isNewsflashActive,
      newsflashScrollTop,
      newsflashStatusMsg,
    ]
  );

  const existingPages = useMemo<string[]>(() => {
    const set = new Set<string>(['100', '150', '300', '301', '400', '401']);
    for (const p of Object.keys(GUIDE_PAGES)) set.add(p);
    for (const p of projects) set.add(p.page);
    for (const s of services) set.add(s.page);
    return Array.from(set).sort((a, b) => Number(a) - Number(b));
  }, [projects, services]);

  const nextExistingPage = useMemo<string>(() => {
    const cur = Number(currentPage);
    for (const p of existingPages) {
      if (Number(p) > cur) return p;
    }
    return existingPages[0] ?? '100';
  }, [existingPages, currentPage]);

  const prevHistoryPage = pageHistory.length > 0 ? pageHistory[pageHistory.length - 1] : null;

  const zxnetUrl = useMemo(
    () => (contextMenu.open ? buildZxnetEditorUrl(rows) : ''),
    [contextMenu.open, rows]
  );

  const editTfUrl = useMemo(
    () => (contextMenu.open ? buildEditTfUrl(rows) : ''),
    [contextMenu.open, rows]
  );

  const ttiSource = useMemo(
    () => (ttiViewer.open ? buildTtiSource(rows, currentPage, subpageIndex) : ''),
    [ttiViewer.open, rows, currentPage, subpageIndex]
  );

  const ttiLines = useMemo(
    () => (ttiViewer.open ? wrapTtiLinesForGrid(ttiSource, 38) : []),
    [ttiViewer.open, ttiSource]
  );

  const displayRows = useMemo(() => {
    if (ttiViewer.open) {
      const ttiScreen = buildTtiViewerScreen({
        currentPage,
        clock,
        pageBuffer,
        isPageInputActive,
        ttiLines,
        scrollTop: ttiViewer.scrollTop,
        statusMsg: ttiViewer.statusMsg,
      });
      return contextMenu.open
        ? overlayContextMenu(ttiScreen, {
            currentPage,
            prevPage: prevHistoryPage,
            nextPage: nextExistingPage,
            zxnetUrl,
            editTfUrl,
            anchorRow: contextMenu.anchorRow,
          })
        : ttiScreen;
    }
    return contextMenu.open
      ? overlayContextMenu(rows, {
          currentPage,
          prevPage: prevHistoryPage,
          nextPage: nextExistingPage,
          zxnetUrl,
          editTfUrl,
          anchorRow: contextMenu.anchorRow,
        })
      : rows;
  }, [
    ttiViewer.open,
    ttiViewer.scrollTop,
    ttiViewer.statusMsg,
    ttiLines,
    contextMenu.open,
    contextMenu.anchorRow,
    currentPage,
    clock,
    pageBuffer,
    isPageInputActive,
    prevHistoryPage,
    nextExistingPage,
    zxnetUrl,
    editTfUrl,
    rows,
  ]);

  // Auto-cycle subpage carousels every 15 seconds (paused while editing/searching/tuning/exporting)
  useEffect(() => {
    if (totalSubpages <= 1) return;
    const isEditingCurrentPg2 = Boolean(pg2Edit && pg2Edit.page === currentPage);
    if (
      isEditingCurrentPg2 ||
      isSearchActive ||
      isPageInputActive ||
      contextMenu.open ||
      ttiViewer.open ||
      pageBuffer.length > 0
    ) {
      return;
    }

    const id = window.setTimeout(() => {
      setSubpageIndex((prev) => (prev + 1) % totalSubpages);
    }, 15000);

    return () => window.clearTimeout(id);
  }, [
    totalSubpages,
    currentPage,
    subpageIndex,
    pg2Edit,
    isSearchActive,
    isPageInputActive,
    contextMenu.open,
    ttiViewer.open,
    pageBuffer.length,
  ]);

  // Global Teletext keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTypingInField =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') &&
        !(target.getAttribute('aria-label')?.includes('3-digit'));

      if (isTypingInField) return;

      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        setPageBuffer((prev) => {
          const next = (prev + e.key).slice(0, 3);
          if (next.length === 3) {
            commitPageBuffer(next);
          }
          return next;
        });
        return;
      }

      if (ttiViewer.open) {
        const maxScroll = Math.max(0, ttiLines.length - TTI_VIEWER_VISIBLE_ROWS);
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setTtiViewer((v) => ({ ...v, scrollTop: Math.min(maxScroll, v.scrollTop + 1) }));
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          setTtiViewer((v) => ({ ...v, scrollTop: Math.max(0, v.scrollTop - 1) }));
          return;
        }
        if (e.key === 'PageDown') {
          e.preventDefault();
          setTtiViewer((v) => ({ ...v, scrollTop: Math.min(maxScroll, v.scrollTop + 8) }));
          return;
        }
        if (e.key === 'PageUp') {
          e.preventDefault();
          setTtiViewer((v) => ({ ...v, scrollTop: Math.max(0, v.scrollTop - 8) }));
          return;
        }
      }

      if (e.key === 'ArrowRight') {
        if (totalSubpages > 1) {
          e.preventDefault();
          setSubpageIndex((prev) => (prev + 1) % totalSubpages);
        }
      } else if (e.key === 'ArrowLeft') {
        if (totalSubpages > 1) {
          e.preventDefault();
          setSubpageIndex((prev) => (prev - 1 + totalSubpages) % totalSubpages);
        }
      } else if (e.key === 'Escape' && contextMenu.open) {
        e.preventDefault();
        setContextMenu((m) => ({ ...m, open: false }));
      } else if (e.key === 'Escape' && ttiViewer.open) {
        e.preventDefault();
        setTtiViewer({ open: false, scrollTop: 0, statusMsg: null });
      } else if (e.key === 'Home' || e.key === 'Escape') {
        e.preventDefault();
        setPageBuffer('');
        setIsPageInputActive(false);
        navigateToPage('100');
      } else if (e.key === 'Backspace' && pageBuffer.length > 0) {
        e.preventDefault();
        setPageBuffer((prev) => prev.slice(0, -1));
      } else if (e.key === '/' && currentPage === '300') {
        e.preventDefault();
        setIsSearchActive(true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    commitPageBuffer,
    contextMenu.open,
    currentPage,
    navigateToPage,
    pageBuffer.length,
    totalSubpages,
    ttiLines.length,
    ttiViewer.open,
  ]);

  const handleSaveForm = useCallback(async () => {
    if (isSaving) return;
    if (!user || !user.emailVerified) {
      setFormState((prev) => ({
        ...prev,
        errorMsg: 'VERIFIED GOOGLE SIGN-IN REQUIRED',
      }));
      return;
    }

    const cleanPage = formState.page.replace(/\D/g, '').padStart(3, '0').slice(0, 3);
    const cleanTitle = formState.title.trim().toUpperCase();
    const cleanDesc = formState.shortDesc.trim();
    const cleanUrl = formState.url.trim();
    const cleanNotes = formState.notes.trim();

    if (!/^\d{3}$/.test(cleanPage) || Number(cleanPage) < 100 || Number(cleanPage) > 899) {
      setFormState((prev) => ({
        ...prev,
        errorMsg: 'PAGE MUST BE 100-899',
      }));
      return;
    }

    if (
      cleanPage === '100' ||
      cleanPage === '150' ||
      cleanPage === '300' ||
      cleanPage === '301' ||
      /^4\d{2}$/.test(cleanPage) ||
      Boolean(GUIDE_PAGES[cleanPage])
    ) {
      setFormState((prev) => ({
        ...prev,
        errorMsg: /^4\d{2}$/.test(cleanPage)
          ? 'MAG 400 RESERVED FOR SERVICES'
          : `PAGE ${cleanPage} IS RESERVED`,
      }));
      return;
    }

    if (!cleanTitle) {
      setFormState((prev) => ({
        ...prev,
        errorMsg: 'PROJECT TITLE REQUIRED',
      }));
      return;
    }

    if (
      formState.mode === 'add' &&
      projects.some((p) => p.page === cleanPage)
    ) {
      setFormState((prev) => ({
        ...prev,
        errorMsg: `PAGE ${cleanPage} ALREADY EXISTS`,
      }));
      return;
    }

    const wrappedSummary = wrapWords(
      cleanNotes || `${cleanTitle} teletext project indexed on TEASTOP.`,
      36
    );

    const existing = projects.find((p) => p.page === cleanPage);
    const nextProject: TeletextProject = {
      page: cleanPage,
      slug: cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      title: cleanTitle.slice(0, 14),
      shortDesc: (cleanDesc || 'Teletext Project').slice(0, 18),
      category: formState.category,
      year: formState.year.trim() || String(new Date().getFullYear()),
      url: cleanUrl === 'https://' ? '' : cleanUrl,
      summary: wrappedSummary,
      highlights: existing?.highlights ?? [
        `Indexed on TEASTOP page P${cleanPage}`,
        `Category: ${formState.category}`,
      ],
      isCore: existing?.isCore,
      isPublic: true,
    };

    const isCreate = !cloudPageSet.has(cleanPage);

    setIsSaving(true);
    try {
      await saveProjectToCloud(nextProject, {
        isCreate,
        uid: user.uid,
        isAdmin,
      });
      setFormState({
        mode: 'add',
        page: nextAvailablePage([...projects, nextProject]),
        title: '',
        shortDesc: '',
        category: 'TOOL',
        year: String(new Date().getFullYear()),
        url: 'https://',
        notes: '',
        activeField: 'title',
      });
      flashStatus(`SAVED P${cleanPage} GLOBALLY`);
      navigateToPage(cleanPage);
    } catch (err) {
      setFormState((prev) => ({
        ...prev,
        errorMsg:
          err instanceof Error && err.message.includes('Missing or insufficient')
            ? 'PERMISSION DENIED BY RULES'
            : 'SAVE FAILED - CHECK NETWORK',
      }));
    } finally {
      setIsSaving(false);
    }
  }, [
    cloudPageSet,
    flashStatus,
    formState,
    isAdmin,
    isSaving,
    navigateToPage,
    projects,
    user,
  ]);

  const handleSavePg2 = useCallback(async () => {
    if (isSaving || !pg2Edit) return;
    if (!user || !user.emailVerified) {
      setPg2Edit((prev) =>
        prev ? { ...prev, errorMsg: 'VERIFIED GOOGLE SIGN-IN REQUIRED' } : prev
      );
      return;
    }

    const project = projects.find((p) => p.page === pg2Edit.page);
    if (!project) return;

    const cleanedHighlights = pg2Edit.lines
      .map((l) => l.trim().slice(0, 38))
      .filter(Boolean)
      .slice(0, 8);

    if (cleanedHighlights.length === 0) {
      setPg2Edit((prev) =>
        prev ? { ...prev, errorMsg: 'ENTER AT LEAST 1 LINE OF TEXT' } : prev
      );
      return;
    }

    const nextProject: TeletextProject = {
      ...project,
      highlights: cleanedHighlights,
      isPublic: true,
    };

    const isCreate = !cloudPageSet.has(project.page);
    setIsSaving(true);
    try {
      await saveProjectToCloud(nextProject, {
        isCreate,
        uid: user.uid,
        isAdmin,
      });
      setPg2Edit(null);
      flashStatus(`SAVED P${project.page} PG2/2 GLOBALLY`);
    } catch (err) {
      setPg2Edit((prev) =>
        prev
          ? {
              ...prev,
              errorMsg:
                err instanceof Error && err.message.includes('Missing or insufficient')
                  ? 'PERMISSION DENIED BY RULES'
                  : 'SAVE FAILED - CHECK NETWORK',
            }
          : prev
      );
    } finally {
      setIsSaving(false);
    }
  }, [cloudPageSet, flashStatus, isAdmin, isSaving, pg2Edit, projects, user]);

  const handleSaveServiceForm = useCallback(async () => {
    if (isSaving) return;
    if (!user || !user.emailVerified) {
      setServiceFormState((prev) => ({
        ...prev,
        errorMsg: 'VERIFIED GOOGLE SIGN-IN REQUIRED',
      }));
      return;
    }

    const cleanPage = serviceFormState.page
      .replace(/\D/g, '')
      .padStart(3, '0')
      .slice(0, 3);
    const cleanTitle = serviceFormState.title.trim().toUpperCase();
    const cleanDesc = serviceFormState.description
      .replace(/[\r\n]+/g, ' ')
      .trim()
      .slice(0, SERVICE_DESC_MAX_LEN);
    const cleanCaption = serviceFormState.linkCaption
      .replace(/[\r\n]+/g, ' ')
      .trim()
      .slice(0, SERVICE_CAPTION_MAX_LEN);
    const cleanUrl = serviceFormState.url.trim().slice(0, URL_MAX_LEN);

    if (!/^4\d{2}$/.test(cleanPage) || cleanPage === '400' || cleanPage === '401') {
      setServiceFormState((prev) => ({
        ...prev,
        errorMsg: 'PAGE MUST BE 402-499',
      }));
      return;
    }

    if (!cleanTitle) {
      setServiceFormState((prev) => ({
        ...prev,
        errorMsg: 'SERVICE TITLE REQUIRED',
      }));
      return;
    }

    if (!cleanCaption) {
      setServiceFormState((prev) => ({
        ...prev,
        errorMsg: 'LINK CAPTION REQUIRED',
      }));
      return;
    }

    if (!cleanUrl || cleanUrl === 'https://' || cleanUrl === 'http://') {
      setServiceFormState((prev) => ({
        ...prev,
        errorMsg: 'VALID HTTP(S) URL REQUIRED',
      }));
      return;
    }

    if (!/^https?:\/\/.+/i.test(cleanUrl)) {
      setServiceFormState((prev) => ({
        ...prev,
        errorMsg: 'URL MUST START WITH HTTPS://',
      }));
      return;
    }

    if (
      serviceFormState.mode === 'add' &&
      services.some((s) => s.page === cleanPage)
    ) {
      setServiceFormState((prev) => ({
        ...prev,
        errorMsg: `PAGE ${cleanPage} ALREADY EXISTS`,
      }));
      return;
    }

    const existing = services.find((s) => s.page === cleanPage);
    const nextService: TeletextService = {
      page: cleanPage,
      title: cleanTitle.slice(0, 14),
      serviceType: serviceFormState.serviceType,
      description: cleanDesc || `${cleanTitle} live teletext service.`,
      linkCaption: cleanCaption,
      url: cleanUrl,
      isCore: existing?.isCore,
      isPublic: true,
    };

    const isCreate = !cloudServicePageSet.has(cleanPage);
    setIsSaving(true);
    try {
      await saveServiceToCloud(nextService, {
        isCreate,
        uid: user.uid,
        isAdmin,
      });
      setServiceFormState({
        mode: 'add',
        page: nextAvailableServicePage([...services, nextService]),
        title: '',
        serviceType: 'Broadcast',
        description: '',
        linkCaption: '',
        url: 'https://',
        activeField: 'svcTitle',
      });
      setServiceDescScrollTop(0);
      flashStatus(`SAVED P${cleanPage} GLOBALLY`);
      navigateToPage(cleanPage);
    } catch (err) {
      setServiceFormState((prev) => ({
        ...prev,
        errorMsg:
          err instanceof Error && err.message.includes('Missing or insufficient')
            ? 'PERMISSION DENIED BY RULES'
            : 'SAVE FAILED - CHECK NETWORK',
      }));
    } finally {
      setIsSaving(false);
    }
  }, [
    cloudServicePageSet,
    flashStatus,
    isAdmin,
    isSaving,
    navigateToPage,
    serviceFormState,
    services,
    user,
  ]);

  const activeFieldId = useMemo(() => {
    if (isSearchActive && currentPage === '300') return 'search';
    if (isNewsflashActive && currentPage === '150') return 'newsflash';
    if (currentPage === '301' && user) return formState.activeField;
    if (currentPage === '401' && user) return serviceFormState.activeField;
    if (pg2Edit && pg2Edit.page === currentPage) return pg2Edit.activeField;
    return '';
  }, [
    currentPage,
    formState.activeField,
    isNewsflashActive,
    isSearchActive,
    pg2Edit,
    serviceFormState.activeField,
    user,
  ]);

  const getFieldValueLength = useCallback(
    (fieldId: string): number => {
      if (fieldId === 'search') return searchQuery.length;
      if (fieldId === 'newsflash') return newsflashText.length;
      if (fieldId === 'page') return formState.page.length;
      if (fieldId === 'year') return formState.year.length;
      if (fieldId === 'title') return formState.title.length;
      if (fieldId === 'shortDesc') return formState.shortDesc.length;
      if (fieldId === 'url') return formState.url.length;
      if (fieldId === 'notes') return formState.notes.length;
      if (fieldId === 'svcPage') return serviceFormState.page.length;
      if (fieldId === 'svcTitle') return serviceFormState.title.length;
      if (fieldId === 'svcCaption') return serviceFormState.linkCaption.length;
      if (fieldId === 'svcUrl') return serviceFormState.url.length;
      if (fieldId === 'svcDesc') return serviceFormState.description.length;
      if (fieldId.startsWith('pg2line') && pg2Edit) {
        const idx = Number(fieldId.slice(7));
        return (pg2Edit.lines[idx] ?? '').length;
      }
      return 0;
    },
    [formState, newsflashText.length, pg2Edit, searchQuery.length, serviceFormState]
  );

  const handleAction = useCallback(
    (action: NonNullable<TeletextRun['action']>) => {
      switch (action.type) {
        case 'page':
          if (action.page !== '301') {
            setFormState((prev) => ({ ...prev, mode: 'add', originalPage: undefined }));
          }
          if (action.page !== '401') {
            setServiceFormState((prev) => ({
              ...prev,
              mode: 'add',
              originalPage: undefined,
            }));
          }
          navigateToPage(action.page);
          break;
        case 'subpage':
          setPg2Edit(null);
          setSubpageIndex((prev) => prev + action.delta);
          break;
        case 'filter':
          setCategoryFilter(action.category);
          setSubpageIndex(0);
          break;
        case 'setSearch':
          setSearchQuery(action.value);
          setActiveCaret(action.value.length);
          setSubpageIndex(0);
          break;
        case 'focusField':
          if (action.fieldId === '__page_tune__') {
            setIsPageInputActive(true);
            setPageBuffer('');
          } else if (action.fieldId === 'search') {
            setIsSearchActive(true);
            setActiveCaret(
              typeof action.caret === 'number' ? action.caret : searchQuery.length
            );
          } else if (action.fieldId === 'newsflash') {
            const nextCaret =
              typeof action.caret === 'number' ? action.caret : newsflashText.length;
            setIsNewsflashActive(true);
            setActiveCaret(nextCaret);
            const lines = layoutNotesLines(newsflashText, NEWSFLASH_WIDTH);
            const lineIdx = getLineIndexForCaret(lines, nextCaret);
            const maxScroll = Math.max(0, lines.length - NEWSFLASH_VISIBLE_ROWS);
            setNewsflashScrollTop((prev) => {
              if (lineIdx < prev) return lineIdx;
              if (lineIdx >= prev + NEWSFLASH_VISIBLE_ROWS) {
                return Math.min(maxScroll, lineIdx - NEWSFLASH_VISIBLE_ROWS + 1);
              }
              return Math.min(prev, maxScroll);
            });
          } else if (action.fieldId.startsWith('pg2line')) {
            setPg2Edit((prev) =>
              prev ? { ...prev, activeField: action.fieldId, errorMsg: undefined } : prev
            );
            setActiveCaret(
              typeof action.caret === 'number'
                ? action.caret
                : getFieldValueLength(action.fieldId)
            );
          } else if (action.fieldId.startsWith('svc')) {
            const nextCaret =
              typeof action.caret === 'number'
                ? action.caret
                : getFieldValueLength(action.fieldId);
            setServiceFormState((prev) => ({ ...prev, activeField: action.fieldId }));
            setActiveCaret(nextCaret);
            if (action.fieldId === 'svcDesc') {
              const lines = layoutNotesLines(serviceFormState.description, OVERVIEW_WIDTH);
              const lineIdx = getLineIndexForCaret(lines, nextCaret);
              const maxScroll = Math.max(0, lines.length - OVERVIEW_VISIBLE_ROWS);
              setServiceDescScrollTop((prev) => {
                if (lineIdx < prev) return lineIdx;
                if (lineIdx >= prev + OVERVIEW_VISIBLE_ROWS) {
                  return Math.min(maxScroll, lineIdx - OVERVIEW_VISIBLE_ROWS + 1);
                }
                return Math.min(prev, maxScroll);
              });
            }
          } else {
            const nextCaret =
              typeof action.caret === 'number'
                ? action.caret
                : getFieldValueLength(action.fieldId);
            setFormState((prev) => ({ ...prev, activeField: action.fieldId }));
            setActiveCaret(nextCaret);
            if (action.fieldId === 'notes') {
              const lines = layoutNotesLines(formState.notes, OVERVIEW_WIDTH);
              const lineIdx = getLineIndexForCaret(lines, nextCaret);
              const maxScroll = Math.max(0, lines.length - OVERVIEW_VISIBLE_ROWS);
              setNotesScrollTop((prev) => {
                if (lineIdx < prev) return lineIdx;
                if (lineIdx >= prev + OVERVIEW_VISIBLE_ROWS) {
                  return Math.min(maxScroll, lineIdx - OVERVIEW_VISIBLE_ROWS + 1);
                }
                return Math.min(prev, maxScroll);
              });
            }
          }
          break;
        case 'scrollNotes': {
          const lines = layoutNotesLines(formState.notes, OVERVIEW_WIDTH);
          const maxScroll = Math.max(0, lines.length - OVERVIEW_VISIBLE_ROWS);
          setNotesScrollTop((prev) =>
            Math.max(0, Math.min(maxScroll, prev + action.delta))
          );
          break;
        }
        case 'scrollServiceDesc': {
          const lines = layoutNotesLines(serviceFormState.description, OVERVIEW_WIDTH);
          const maxScroll = Math.max(0, lines.length - OVERVIEW_VISIBLE_ROWS);
          setServiceDescScrollTop((prev) =>
            Math.max(0, Math.min(maxScroll, prev + action.delta))
          );
          break;
        }
        case 'editPg2': {
          const proj = projects.find((p) => p.page === action.page);
          if (!proj) break;
          const baseLines =
            proj.highlights.length > 0
              ? proj.highlights
              : wrapWords(proj.summary.join(' '), 36);
          const padded = Array.from({ length: 8 }, (_, idx) => baseLines[idx] ?? '');
          setPg2Edit({
            page: proj.page,
            lines: padded,
            activeField: 'pg2line0',
          });
          setActiveCaret(padded[0].length);
          setSubpageIndex(1);
          break;
        }
        case 'savePg2':
          void handleSavePg2();
          break;
        case 'cancelPg2':
          setPg2Edit(null);
          break;
        case 'selectCategory':
          setFormState((prev) => ({ ...prev, category: action.category }));
          break;
        case 'selectServiceType':
          setServiceFormState((prev) => ({ ...prev, serviceType: action.serviceType }));
          break;
        case 'signIn':
          signInWithGoogle()
            .then((signedInUser) => {
              if (signedInUser) {
                flashStatus('SIGNED IN - CLOUD EDITING READY');
              }
            })
            .catch(() => {
              setFormState((prev) => ({
                ...prev,
                errorMsg: 'SIGN IN CANCELLED OR BLOCKED',
              }));
              flashStatus('SIGN IN CANCELLED');
            });
          break;
        case 'signOut':
          signOutUser()
            .then(() => {
              flashStatus('SIGNED OUT');
            })
            .catch(() => {
              flashStatus('SIGN OUT FAILED');
            });
          break;
        case 'syncDefaults':
          if (!user || !isAdmin) break;
          syncDefaultsToCloud(DEFAULT_PROJECTS, cloudPageSet, user.uid)
            .then((count) => {
              flashStatus(
                count > 0 ? `SYNCED ${count} ENTRIES TO CLOUD` : 'CLOUD UP TO DATE'
              );
            })
            .catch((err) => {
              setAsyncError(err instanceof Error ? err : new Error(String(err)));
            });
          break;
        case 'edit': {
          const proj = projects.find((p) => p.page === action.page);
          if (!proj) break;
          setFormState({
            mode: 'edit',
            originalPage: proj.page,
            page: proj.page,
            title: proj.title,
            shortDesc: proj.shortDesc,
            category: proj.category,
            year: proj.year,
            url: proj.url || 'https://',
            notes: proj.summary.join(' '),
            activeField: 'title',
          });
          setActiveCaret(proj.title.length);
          setNotesScrollTop(0);
          setCurrentPage('301');
          setSubpageIndex(0);
          window.location.hash = '301';
          break;
        }
        case 'delete': {
          if (!user || !cloudPageSet.has(action.page)) break;
          deleteProjectFromCloud(action.page)
            .then(() => {
              flashStatus(`DELETED P${action.page} FROM CLOUD`);
              navigateToPage('300');
            })
            .catch((err) => {
              setAsyncError(err instanceof Error ? err : new Error(String(err)));
            });
          break;
        }
        case 'submitForm':
          void handleSaveForm();
          break;
        case 'cancelForm': {
          const returnPage =
            formState.mode === 'edit' && formState.originalPage
              ? formState.originalPage
              : '300';
          setFormState((prev) => ({
            ...prev,
            mode: 'add',
            originalPage: undefined,
            errorMsg: undefined,
          }));
          navigateToPage(returnPage);
          break;
        }
        case 'editService': {
          const svc = services.find((s) => s.page === action.page);
          if (!svc) break;
          setServiceFormState({
            mode: 'edit',
            originalPage: svc.page,
            page: svc.page,
            title: svc.title,
            serviceType: svc.serviceType,
            description: svc.description,
            linkCaption: svc.linkCaption,
            url: svc.url || 'https://',
            activeField: 'svcTitle',
          });
          setActiveCaret(svc.title.length);
          setServiceDescScrollTop(0);
          setCurrentPage('401');
          setSubpageIndex(0);
          window.location.hash = '401';
          break;
        }
        case 'deleteService': {
          if (!user || !cloudServicePageSet.has(action.page)) break;
          deleteServiceFromCloud(action.page)
            .then(() => {
              flashStatus(`DELETED P${action.page} FROM CLOUD`);
              navigateToPage('400');
            })
            .catch((err) => {
              setAsyncError(err instanceof Error ? err : new Error(String(err)));
            });
          break;
        }
        case 'submitServiceForm':
          void handleSaveServiceForm();
          break;
        case 'cancelServiceForm': {
          const returnPage =
            serviceFormState.mode === 'edit' && serviceFormState.originalPage
              ? serviceFormState.originalPage
              : '400';
          setServiceFormState((prev) => ({
            ...prev,
            mode: 'add',
            originalPage: undefined,
            errorMsg: undefined,
          }));
          navigateToPage(returnPage);
          break;
        }
        case 'saveNewsflash':
          void persistNewsflash(newsflashText);
          break;
        case 'clearNewsflash':
          setNewsflashText('');
          setActiveCaret(0);
          setNewsflashScrollTop(0);
          newsflashDirtyRef.current = true;
          void persistNewsflash('');
          break;
        case 'menuBack': {
          setContextMenu((m) => ({ ...m, open: false }));
          if (pageHistory.length > 0) {
            const targetPage = pageHistory[pageHistory.length - 1];
            setPageHistory((hist) => hist.slice(0, -1));
            navigateToPage(targetPage, { recordHistory: false });
          }
          break;
        }
        case 'menuNext':
          setContextMenu((m) => ({ ...m, open: false }));
          navigateToPage(nextExistingPage);
          break;
        case 'viewTtiSource':
          setContextMenu((m) => ({ ...m, open: false }));
          setTtiViewer({ open: true, scrollTop: 0, statusMsg: null });
          break;
        case 'closeTtiSource':
          setTtiViewer({ open: false, scrollTop: 0, statusMsg: null });
          break;
        case 'scrollTtiSource': {
          const maxScroll = Math.max(0, ttiLines.length - TTI_VIEWER_VISIBLE_ROWS);
          setTtiViewer((v) => ({
            ...v,
            scrollTop: Math.max(0, Math.min(maxScroll, v.scrollTop + action.delta)),
          }));
          break;
        }
        case 'copyTtiSource': {
          if (ttiSource && navigator.clipboard?.writeText) {
            navigator.clipboard
              .writeText(ttiSource)
              .then(() => flashTtiStatus('COPIED .TTI TO CLIPBOARD!'))
              .catch(() => flashTtiStatus('CLIPBOARD COPY FAILED'));
          } else {
            flashTtiStatus('CLIPBOARD UNAVAILABLE');
          }
          break;
        }
        case 'downloadTtiSource': {
          if (!ttiSource) break;
          const blob = new Blob([ttiSource], { type: 'text/plain;charset=utf-8' });
          const blobUrl = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = blobUrl;
          a.download = `P${currentPage}.tti`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
          flashTtiStatus(`SAVED P${currentPage}.TTI`);
          break;
        }
        case 'dismissContextMenu':
          setContextMenu((m) => ({ ...m, open: false }));
          break;
        case 'url':
          setContextMenu((m) => ({ ...m, open: false }));
          break;
      }
    },
    [
      cloudPageSet,
      cloudServicePageSet,
      currentPage,
      flashStatus,
      flashTtiStatus,
      formState.mode,
      formState.notes,
      formState.originalPage,
      getFieldValueLength,
      handleSaveForm,
      handleSavePg2,
      handleSaveServiceForm,
      isAdmin,
      navigateToPage,
      newsflashText,
      nextExistingPage,
      pageHistory,
      persistNewsflash,
      projects,
      searchQuery.length,
      serviceFormState.description,
      serviceFormState.mode,
      serviceFormState.originalPage,
      services,
      ttiLines.length,
      ttiSource,
      user,
    ]
  );

  const handleInputChange = useCallback(
    (fieldId: string, value: string, rawCaret: number) => {
      if (fieldId === 'search') {
        const clipped = value.slice(0, 21);
        setSearchQuery(clipped);
        setActiveCaret(Math.max(0, Math.min(rawCaret, clipped.length)));
        setSubpageIndex(0);
        return;
      }

      if (fieldId.startsWith('svc')) {
        let nextCaret = rawCaret;
        if (fieldId === 'svcPage') {
          nextCaret = value.slice(0, rawCaret).replace(/\D/g, '').slice(0, 3).length;
        } else if (fieldId === 'svcTitle') {
          nextCaret = Math.min(rawCaret, 14);
        } else if (fieldId === 'svcCaption') {
          nextCaret = Math.min(rawCaret, SERVICE_CAPTION_MAX_LEN);
        } else if (fieldId === 'svcUrl') {
          nextCaret = Math.min(rawCaret, URL_MAX_LEN);
        } else if (fieldId === 'svcDesc') {
          nextCaret = Math.min(rawCaret, SERVICE_DESC_MAX_LEN);
        }
        setActiveCaret(Math.max(0, nextCaret));

        if (fieldId === 'svcDesc') {
          const clippedDesc = value
            .replace(/[\r\n]+/g, ' ')
            .slice(0, SERVICE_DESC_MAX_LEN);
          const lines = layoutNotesLines(clippedDesc, OVERVIEW_WIDTH);
          const lineIdx = getLineIndexForCaret(lines, Math.max(0, nextCaret));
          const maxScroll = Math.max(0, lines.length - OVERVIEW_VISIBLE_ROWS);
          setServiceDescScrollTop((prev) => {
            if (lineIdx < prev) return lineIdx;
            if (lineIdx >= prev + OVERVIEW_VISIBLE_ROWS) {
              return Math.min(maxScroll, lineIdx - OVERVIEW_VISIBLE_ROWS + 1);
            }
            return Math.min(prev, maxScroll);
          });
        }

        setServiceFormState((prev) => {
          const next = { ...prev, errorMsg: undefined };
          if (fieldId === 'svcPage') {
            next.page = value.replace(/\D/g, '').slice(0, 3);
          } else if (fieldId === 'svcTitle') {
            next.title = value.slice(0, 14);
          } else if (fieldId === 'svcCaption') {
            next.linkCaption = value
              .replace(/[\r\n]+/g, ' ')
              .slice(0, SERVICE_CAPTION_MAX_LEN);
          } else if (fieldId === 'svcUrl') {
            next.url = value.slice(0, URL_MAX_LEN);
          } else if (fieldId === 'svcDesc') {
            next.description = value
              .replace(/[\r\n]+/g, ' ')
              .slice(0, SERVICE_DESC_MAX_LEN);
          }
          return next;
        });
        return;
      }

      if (fieldId === 'newsflash') {
        const clipped = value.replace(/[\r\n]+/g, ' ').slice(0, NEWSFLASH_MAX_LEN);
        const nextCaret = Math.max(0, Math.min(rawCaret, clipped.length));
        setNewsflashText(clipped);
        setActiveCaret(nextCaret);
        const lines = layoutNotesLines(clipped, NEWSFLASH_WIDTH);
        const lineIdx = getLineIndexForCaret(lines, nextCaret);
        const maxScroll = Math.max(0, lines.length - NEWSFLASH_VISIBLE_ROWS);
        setNewsflashScrollTop((prev) => {
          if (lineIdx < prev) return lineIdx;
          if (lineIdx >= prev + NEWSFLASH_VISIBLE_ROWS) {
            return Math.min(maxScroll, lineIdx - NEWSFLASH_VISIBLE_ROWS + 1);
          }
          return Math.min(prev, maxScroll);
        });
        newsflashDirtyRef.current = clipped !== newsflashSyncedRef.current;
        if (newsflashSaveTimerRef.current !== null) {
          window.clearTimeout(newsflashSaveTimerRef.current);
        }
        if (newsflashDirtyRef.current) {
          setNewsflashStatusMsg('UNSAVED...');
          newsflashSaveTimerRef.current = window.setTimeout(() => {
            void persistNewsflash(clipped);
          }, 1500);
        } else {
          setNewsflashStatusMsg('SAVED LIVE');
        }
        return;
      }

      if (fieldId.startsWith('pg2line')) {
        const idx = Number(fieldId.slice(7));
        const clipped = value.slice(0, 38);
        setPg2Edit((prev) => {
          if (!prev) return prev;
          const nextLines = [...prev.lines];
          nextLines[idx] = clipped;
          return { ...prev, lines: nextLines, errorMsg: undefined };
        });
        setActiveCaret(Math.max(0, Math.min(rawCaret, clipped.length)));
        return;
      }

      let nextCaret = rawCaret;
      if (fieldId === 'page') {
        nextCaret = value.slice(0, rawCaret).replace(/\D/g, '').slice(0, 3).length;
      } else if (fieldId === 'year') {
        nextCaret = value.slice(0, rawCaret).replace(/\D/g, '').slice(0, 4).length;
      } else if (fieldId === 'title') {
        nextCaret = Math.min(rawCaret, 14);
      } else if (fieldId === 'shortDesc') {
        nextCaret = Math.min(rawCaret, 18);
      } else if (fieldId === 'url') {
        nextCaret = Math.min(rawCaret, URL_MAX_LEN);
      } else if (fieldId === 'notes') {
        nextCaret = Math.min(rawCaret, OVERVIEW_MAX_LEN);
      }
      setActiveCaret(Math.max(0, nextCaret));

      if (fieldId === 'notes') {
        const clippedNotes = value.slice(0, OVERVIEW_MAX_LEN);
        const lines = layoutNotesLines(clippedNotes, OVERVIEW_WIDTH);
        const lineIdx = getLineIndexForCaret(lines, Math.max(0, nextCaret));
        const maxScroll = Math.max(0, lines.length - OVERVIEW_VISIBLE_ROWS);
        setNotesScrollTop((prev) => {
          if (lineIdx < prev) return lineIdx;
          if (lineIdx >= prev + OVERVIEW_VISIBLE_ROWS) {
            return Math.min(maxScroll, lineIdx - OVERVIEW_VISIBLE_ROWS + 1);
          }
          return Math.min(prev, maxScroll);
        });
      }

      setFormState((prev) => {
        const next = { ...prev, errorMsg: undefined };
        if (fieldId === 'page') {
          next.page = value.replace(/\D/g, '').slice(0, 3);
        } else if (fieldId === 'year') {
          next.year = value.replace(/\D/g, '').slice(0, 4);
        } else if (fieldId === 'title') {
          next.title = value.slice(0, 14);
        } else if (fieldId === 'shortDesc') {
          next.shortDesc = value.slice(0, 18);
        } else if (fieldId === 'url') {
          next.url = value.slice(0, URL_MAX_LEN);
        } else if (fieldId === 'notes') {
          next.notes = value.slice(0, OVERVIEW_MAX_LEN);
        }
        return next;
      });
    },
    []
  );

  const handleInputKeyDown = useCallback(
    (fieldId: string, key: string, caret: number): boolean => {
      if (fieldId === 'newsflash') {
        if (key === 'ArrowDown' || key === 'ArrowUp') {
          const lines = layoutNotesLines(newsflashText, NEWSFLASH_WIDTH);
          const curLineIdx = getLineIndexForCaret(lines, caret);
          const curLine = lines[curLineIdx];
          const col = curLine ? Math.max(0, caret - curLine.start) : 0;
          const targetLineIdx =
            key === 'ArrowDown'
              ? Math.min(lines.length - 1, curLineIdx + 1)
              : Math.max(0, curLineIdx - 1);
          const targetLine = lines[targetLineIdx];
          const isLastLine = targetLineIdx === lines.length - 1;
          const maxCol = isLastLine
            ? targetLine.text.length
            : Math.max(0, targetLine.end - targetLine.start - 1);
          const nextCaret = targetLine.start + Math.min(col, maxCol);
          setActiveCaret(nextCaret);
          const maxScroll = Math.max(0, lines.length - NEWSFLASH_VISIBLE_ROWS);
          setNewsflashScrollTop((prev) => {
            if (targetLineIdx < prev) return targetLineIdx;
            if (targetLineIdx >= prev + NEWSFLASH_VISIBLE_ROWS) {
              return Math.min(maxScroll, targetLineIdx - NEWSFLASH_VISIBLE_ROWS + 1);
            }
            return Math.min(prev, maxScroll);
          });
          return true;
        }
        if (key === 'Enter') {
          const lines = layoutNotesLines(newsflashText, NEWSFLASH_WIDTH);
          const curLineIdx = getLineIndexForCaret(lines, caret);
          if (curLineIdx >= NEWSFLASH_VISIBLE_ROWS - 1) {
            void persistNewsflash(newsflashText);
            return true;
          }
          const curLine = lines[curLineIdx];
          const col = curLine ? Math.max(0, caret - curLine.start) : 0;
          const padCount = Math.max(1, NEWSFLASH_WIDTH - col);
          if (newsflashText.length + padCount <= NEWSFLASH_MAX_LEN) {
            const nextText =
              newsflashText.slice(0, caret) +
              ' '.repeat(padCount) +
              newsflashText.slice(caret);
            const nextCaret = caret + padCount;
            handleInputChange('newsflash', nextText, nextCaret);
          } else {
            void persistNewsflash(newsflashText);
          }
          return true;
        }
        return false;
      }

      if (fieldId === 'notes') {
        if (key === 'ArrowDown' || key === 'ArrowUp') {
          const lines = layoutNotesLines(formState.notes, OVERVIEW_WIDTH);
          const curLineIdx = getLineIndexForCaret(lines, caret);
          const curLine = lines[curLineIdx];
          const col = curLine ? Math.max(0, caret - curLine.start) : 0;
          const targetLineIdx =
            key === 'ArrowDown'
              ? Math.min(lines.length - 1, curLineIdx + 1)
              : Math.max(0, curLineIdx - 1);
          const targetLine = lines[targetLineIdx];
          const isLastLine = targetLineIdx === lines.length - 1;
          const maxCol = isLastLine
            ? targetLine.text.length
            : Math.max(0, targetLine.end - targetLine.start - 1);
          const nextCaret = targetLine.start + Math.min(col, maxCol);
          setActiveCaret(nextCaret);
          const maxScroll = Math.max(0, lines.length - OVERVIEW_VISIBLE_ROWS);
          setNotesScrollTop((prev) => {
            if (targetLineIdx < prev) return targetLineIdx;
            if (targetLineIdx >= prev + OVERVIEW_VISIBLE_ROWS) {
              return Math.min(maxScroll, targetLineIdx - OVERVIEW_VISIBLE_ROWS + 1);
            }
            return Math.min(prev, maxScroll);
          });
          return true;
        }
        return false;
      }

      if (fieldId.startsWith('pg2line') && pg2Edit) {
        const idx = Number(fieldId.slice(7));
        const curLen = (pg2Edit.lines[idx] ?? '').length;
        if (key === 'ArrowDown' && idx < 7) {
          const nextId = `pg2line${idx + 1}`;
          const nextLen = (pg2Edit.lines[idx + 1] ?? '').length;
          setPg2Edit((prev) => (prev ? { ...prev, activeField: nextId } : prev));
          setActiveCaret(Math.min(caret, nextLen));
          return true;
        }
        if (key === 'ArrowUp' && idx > 0) {
          const prevId = `pg2line${idx - 1}`;
          const prevLen = (pg2Edit.lines[idx - 1] ?? '').length;
          setPg2Edit((prev) => (prev ? { ...prev, activeField: prevId } : prev));
          setActiveCaret(Math.min(caret, prevLen));
          return true;
        }
        if (key === 'ArrowLeft' && caret === 0 && idx > 0) {
          const prevId = `pg2line${idx - 1}`;
          const prevLen = (pg2Edit.lines[idx - 1] ?? '').length;
          setPg2Edit((prev) => (prev ? { ...prev, activeField: prevId } : prev));
          setActiveCaret(prevLen);
          return true;
        }
        if (key === 'ArrowRight' && caret >= curLen && idx < 7) {
          const nextId = `pg2line${idx + 1}`;
          setPg2Edit((prev) => (prev ? { ...prev, activeField: nextId } : prev));
          setActiveCaret(0);
          return true;
        }
        if (key === 'Enter') {
          if (idx < 7) {
            const nextId = `pg2line${idx + 1}`;
            setPg2Edit((prev) => (prev ? { ...prev, activeField: nextId } : prev));
            setActiveCaret(0);
          } else {
            void handleSavePg2();
          }
          return true;
        }
      }

      if (fieldId === 'svcDesc') {
        if (key === 'ArrowDown' || key === 'ArrowUp') {
          const lines = layoutNotesLines(serviceFormState.description, OVERVIEW_WIDTH);
          const curLineIdx = getLineIndexForCaret(lines, caret);
          const curLine = lines[curLineIdx];
          const col = curLine ? Math.max(0, caret - curLine.start) : 0;
          const targetLineIdx =
            key === 'ArrowDown'
              ? Math.min(lines.length - 1, curLineIdx + 1)
              : Math.max(0, curLineIdx - 1);
          const targetLine = lines[targetLineIdx];
          const isLastLine = targetLineIdx === lines.length - 1;
          const maxCol = isLastLine
            ? targetLine.text.length
            : Math.max(0, targetLine.end - targetLine.start - 1);
          const nextCaret = targetLine.start + Math.min(col, maxCol);
          setActiveCaret(nextCaret);
          const maxScroll = Math.max(0, lines.length - OVERVIEW_VISIBLE_ROWS);
          setServiceDescScrollTop((prev) => {
            if (targetLineIdx < prev) return targetLineIdx;
            if (targetLineIdx >= prev + OVERVIEW_VISIBLE_ROWS) {
              return Math.min(maxScroll, targetLineIdx - OVERVIEW_VISIBLE_ROWS + 1);
            }
            return Math.min(prev, maxScroll);
          });
          return true;
        }
        return false;
      }

      return false;
    },
    [
      formState.notes,
      handleInputChange,
      handleSavePg2,
      newsflashText,
      persistNewsflash,
      pg2Edit,
      serviceFormState.description,
    ]
  );

  const handleInputBlur = useCallback(
    (fieldId: string) => {
      if (fieldId === 'search') {
        setIsSearchActive(false);
      } else if (fieldId === 'newsflash') {
        setIsNewsflashActive(false);
        if (newsflashDirtyRef.current) {
          void persistNewsflash(newsflashText);
        }
      } else if (fieldId.startsWith('svc')) {
        setServiceFormState((prev) =>
          prev.activeField === fieldId ? { ...prev, activeField: '' } : prev
        );
      } else if (fieldId.startsWith('pg2line')) {
        setPg2Edit((prev) =>
          prev && prev.activeField === fieldId ? { ...prev, activeField: '' } : prev
        );
      } else {
        setFormState((prev) =>
          prev.activeField === fieldId ? { ...prev, activeField: '' } : prev
        );
      }
    },
    [newsflashText, persistNewsflash]
  );

  const handlePageInputChange = useCallback(
    (val: string) => {
      const digits = val.replace(/\D/g, '').slice(0, 3);
      setPageBuffer(digits);
      if (digits.length === 3) {
        commitPageBuffer(digits);
      }
    },
    [commitPageBuffer]
  );

  return (
    <div className="min-h-dvh w-full flex items-center justify-center bg-[#111111] p-2">
      <TeletextGrid
        rows={displayRows}
        onAction={handleAction}
        onInputChange={handleInputChange}
        onInputBlur={handleInputBlur}
        onInputKeyDown={handleInputKeyDown}
        activeField={activeFieldId}
        activeCaret={activeCaret}
        onCaretChange={(fieldId, caret) => {
          if (fieldId === activeFieldId) {
            setActiveCaret(caret);
            if (fieldId === 'notes') {
              const lines = layoutNotesLines(formState.notes, OVERVIEW_WIDTH);
              const lineIdx = getLineIndexForCaret(lines, caret);
              const maxScroll = Math.max(0, lines.length - OVERVIEW_VISIBLE_ROWS);
              setNotesScrollTop((prev) => {
                if (lineIdx < prev) return lineIdx;
                if (lineIdx >= prev + OVERVIEW_VISIBLE_ROWS) {
                  return Math.min(maxScroll, lineIdx - OVERVIEW_VISIBLE_ROWS + 1);
                }
                return Math.min(prev, maxScroll);
              });
            } else if (fieldId === 'svcDesc') {
              const lines = layoutNotesLines(serviceFormState.description, OVERVIEW_WIDTH);
              const lineIdx = getLineIndexForCaret(lines, caret);
              const maxScroll = Math.max(0, lines.length - OVERVIEW_VISIBLE_ROWS);
              setServiceDescScrollTop((prev) => {
                if (lineIdx < prev) return lineIdx;
                if (lineIdx >= prev + OVERVIEW_VISIBLE_ROWS) {
                  return Math.min(maxScroll, lineIdx - OVERVIEW_VISIBLE_ROWS + 1);
                }
                return Math.min(prev, maxScroll);
              });
            } else if (fieldId === 'newsflash') {
              const lines = layoutNotesLines(newsflashText, NEWSFLASH_WIDTH);
              const lineIdx = getLineIndexForCaret(lines, caret);
              const maxScroll = Math.max(0, lines.length - NEWSFLASH_VISIBLE_ROWS);
              setNewsflashScrollTop((prev) => {
                if (lineIdx < prev) return lineIdx;
                if (lineIdx >= prev + NEWSFLASH_VISIBLE_ROWS) {
                  return Math.min(maxScroll, lineIdx - NEWSFLASH_VISIBLE_ROWS + 1);
                }
                return Math.min(prev, maxScroll);
              });
            }
          }
        }}
        onNotesWheel={(deltaY) => {
          const step = deltaY > 0 ? 1 : -1;
          if (currentPage === '150') {
            const lines = layoutNotesLines(newsflashText, NEWSFLASH_WIDTH);
            const maxScroll = Math.max(0, lines.length - NEWSFLASH_VISIBLE_ROWS);
            setNewsflashScrollTop((prev) => Math.max(0, Math.min(maxScroll, prev + step)));
          } else if (currentPage === '401') {
            const lines = layoutNotesLines(serviceFormState.description, OVERVIEW_WIDTH);
            const maxScroll = Math.max(0, lines.length - OVERVIEW_VISIBLE_ROWS);
            setServiceDescScrollTop((prev) => Math.max(0, Math.min(maxScroll, prev + step)));
          } else {
            const lines = layoutNotesLines(formState.notes, OVERVIEW_WIDTH);
            const maxScroll = Math.max(0, lines.length - OVERVIEW_VISIBLE_ROWS);
            setNotesScrollTop((prev) => Math.max(0, Math.min(maxScroll, prev + step)));
          }
        }}
        onInputSubmit={(fieldId) => {
          if (currentPage === '301' && fieldId === 'notes') {
            void handleSaveForm();
          } else if (currentPage === '401' && fieldId === 'svcDesc') {
            void handleSaveServiceForm();
          }
        }}
        pageInputActive={isPageInputActive}
        pageBuffer={pageBuffer}
        onPageInputChange={handlePageInputChange}
        onPageInputBlur={() => {
          setIsPageInputActive(false);
          setPageBuffer('');
        }}
        onContextMenu={(row) => {
          setContextMenu({ open: true, anchorRow: row });
        }}
        onLongPress={
          contextMenu.open
            ? undefined
            : (row) => setContextMenu({ open: true, anchorRow: row })
        }
        onGridWheel={
          ttiViewer.open
            ? (deltaY) => {
                const step = deltaY > 0 ? 2 : -2;
                const maxScroll = Math.max(0, ttiLines.length - TTI_VIEWER_VISIBLE_ROWS);
                setTtiViewer((v) => ({
                  ...v,
                  scrollTop: Math.max(0, Math.min(maxScroll, v.scrollTop + step)),
                }));
              }
            : undefined
        }
      />
    </div>
  );
}
