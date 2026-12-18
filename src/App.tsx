import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { TeletextGrid } from './components/TeletextGrid';
import {
  DEFAULT_PROJECTS,
  GUIDE_PAGES,
  SLUG_TO_PAGE,
} from './data/teletextData';
import {
  checkIsAdmin,
  deleteProjectFromCloud,
  saveProjectToCloud,
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
  subscribePublicProjects,
  syncDefaultsToCloud,
} from './firebase';
import type { ProjectCategory, TeletextProject, TeletextRun } from './types/teletext';
import { formatTeletextClock, wrapWords } from './utils/gridHelpers';
import { buildTeletextScreen, type FormState } from './utils/pageBuilder';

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

  const cloudPageSet = useMemo(
    () => new Set(cloudProjects.map((p) => p.page)),
    [cloudProjects]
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

  const tuneTimerRef = useRef<number | null>(null);
  const statusTimerRef = useRef<number | null>(null);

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
      setCurrentPage(next);
      setSubpageIndex(0);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigateToPage = useCallback(
    (page: string) => {
      const clean = page.padStart(3, '0').slice(0, 3);
      setCurrentPage(clean);
      setSubpageIndex(0);
      setPageBuffer('');
      setIsPageInputActive(false);
      setIsSearchActive(false);
      window.location.hash = clean;

      if (clean === '301') {
        setFormState((prev) =>
          prev.mode === 'edit' && prev.originalPage
            ? prev
            : {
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
              }
        );
      }
    },
    [projects]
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
        searchQuery,
        categoryFilter,
        isSearchActive,
        formState,
        authReady,
        userUid: user?.uid ?? null,
        isAdmin,
        isSaving,
        cloudStatusMsg,
        hasUnsyncedDefaults,
      }),
    [
      currentPage,
      subpageIndex,
      pageBuffer,
      isPageInputActive,
      clock,
      projects,
      searchQuery,
      categoryFilter,
      isSearchActive,
      formState,
      authReady,
      user?.uid,
      isAdmin,
      isSaving,
      cloudStatusMsg,
      hasUnsyncedDefaults,
    ]
  );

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
  }, [commitPageBuffer, currentPage, navigateToPage, pageBuffer.length, totalSubpages]);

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
      cleanPage === '300' ||
      cleanPage === '301' ||
      Boolean(GUIDE_PAGES[cleanPage])
    ) {
      setFormState((prev) => ({
        ...prev,
        errorMsg: `PAGE ${cleanPage} IS RESERVED`,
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

  const handleAction = useCallback(
    (action: NonNullable<TeletextRun['action']>) => {
      switch (action.type) {
        case 'page':
          if (action.page !== '301') {
            setFormState((prev) => ({ ...prev, mode: 'add', originalPage: undefined }));
          }
          navigateToPage(action.page);
          break;
        case 'subpage':
          setSubpageIndex((prev) => prev + action.delta);
          break;
        case 'filter':
          setCategoryFilter(action.category);
          setSubpageIndex(0);
          break;
        case 'setSearch':
          setSearchQuery(action.value);
          setSubpageIndex(0);
          break;
        case 'focusField':
          if (action.fieldId === '__page_tune__') {
            setIsPageInputActive(true);
            setPageBuffer('');
          } else if (action.fieldId === 'search') {
            setIsSearchActive(true);
          } else {
            setFormState((prev) => ({ ...prev, activeField: action.fieldId }));
          }
          break;
        case 'selectCategory':
          setFormState((prev) => ({ ...prev, category: action.category }));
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
        case 'url':
          break;
      }
    },
    [
      cloudPageSet,
      flashStatus,
      formState.mode,
      formState.originalPage,
      handleSaveForm,
      isAdmin,
      navigateToPage,
      projects,
      user,
    ]
  );

  const handleInputChange = useCallback((fieldId: string, value: string) => {
    if (fieldId === 'search') {
      setSearchQuery(value);
      setSubpageIndex(0);
      return;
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
        next.url = value.slice(0, 64);
      } else if (fieldId === 'notes') {
        next.notes = value.slice(0, 68);
      }
      return next;
    });
  }, []);

  const handleInputBlur = useCallback((fieldId: string) => {
    if (fieldId === 'search') {
      setIsSearchActive(false);
    } else {
      setFormState((prev) =>
        prev.activeField === fieldId ? { ...prev, activeField: '' } : prev
      );
    }
  }, []);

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
        rows={rows}
        onAction={handleAction}
        onInputChange={handleInputChange}
        onInputBlur={handleInputBlur}
        onInputSubmit={(fieldId) => {
          if (currentPage === '301' && fieldId === 'notes') {
            void handleSaveForm();
          }
        }}
        pageInputActive={isPageInputActive}
        pageBuffer={pageBuffer}
        onPageInputChange={handlePageInputChange}
        onPageInputBlur={() => {
          setIsPageInputActive(false);
          setPageBuffer('');
        }}
      />
    </div>
  );
}
