import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type {
  ProjectCategory,
  ServiceType,
  TeletextProject,
  TeletextService,
} from './types/teletext';

export const SERVICE_TYPES: ServiceType[] = [
  'Broadcast',
  'Retro Repro',
  'Hobbyist',
  'Art',
  'Archive (static)',
  'Time Machine',
];

export const ADMIN_EMAIL = 'peterk.vt80@gmail.com';
const PROJECTS_COLLECTION = 'projects';
const SERVICES_COLLECTION = 'services';
const NEWSFLASH_COLLECTION = 'newsflash';
const NEWSFLASH_DOC_ID = '150';
export const NEWSFLASH_MAX_LEN = 180;
export const SERVICE_DESC_MAX_LEN = 240;
export const SERVICE_CAPTION_MAX_LEN = 34;
export const URL_MAX_LEN = 512;
export const DEFAULT_NEWSFLASH_TEXT =
  'NEWSFLASH - Click inside this box to type a message for everyone. No login needed.';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function subscribeAuth(
  callback: (user: User | null) => void
): Unsubscribe {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle(): Promise<User | null> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function checkIsAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email === ADMIN_EMAIL) return true;
  const adminPath = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, adminPath);
  }
}

function sanitizeSlug(raw: string, fallbackPage: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return cleaned || `page-${fallbackPage}`;
}

function sanitizeCategory(cat: string): ProjectCategory {
  if (
    cat === 'TOOL' ||
    cat === 'GUIDE' ||
    cat === 'FEED' ||
    cat === 'ART' ||
    cat === 'SPEC'
  ) {
    return cat;
  }
  return 'TOOL';
}

function sanitizeServiceType(raw: string): ServiceType {
  if (raw === 'Amateur') {
    return 'Hobbyist';
  }
  if ((SERVICE_TYPES as string[]).includes(raw)) {
    return raw as ServiceType;
  }
  return 'Broadcast';
}

function sanitizeYear(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length === 4) return digits;
  return String(new Date().getFullYear());
}

function sanitizeUrl(raw: string): string {
  const trimmed = raw.trim().slice(0, URL_MAX_LEN);
  if (!trimmed || trimmed === 'https://' || trimmed === 'http://') return '';
  if (/^https?:\/\/.+/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`.slice(0, URL_MAX_LEN);
}

function sanitizeStringList(
  items: string[],
  maxItems: number,
  maxLineLen: number,
  fallbackLine: string
): string[] {
  const cleaned = items
    .map((s) => s.trim().slice(0, maxLineLen))
    .filter(Boolean)
    .slice(0, maxItems);
  return cleaned.length > 0 ? cleaned : [fallbackLine.slice(0, maxLineLen)];
}

export function subscribePublicProjects(
  onData: (projects: TeletextProject[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, PROJECTS_COLLECTION),
    where('isPublic', '==', true),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: TeletextProject[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        const page = String(d.page ?? docSnap.id).slice(0, 3);
        list.push({
          page,
          slug: String(d.slug ?? `page-${page}`),
          title: String(d.title ?? 'UNTITLED').slice(0, 14),
          shortDesc: String(d.shortDesc ?? 'Teletext Project').slice(0, 18),
          category: sanitizeCategory(String(d.category ?? 'TOOL')),
          year: sanitizeYear(String(d.year ?? '')),
          url: String(d.url ?? ''),
          summary: Array.isArray(d.summary) ? d.summary.map(String) : [],
          highlights: Array.isArray(d.highlights)
            ? d.highlights.map(String)
            : [],
          isCore: Boolean(d.isCore),
          isPublic: Boolean(d.isPublic),
          authorId: typeof d.authorId === 'string' ? d.authorId : undefined,
          isCloud: true,
        });
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, PROJECTS_COLLECTION);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveProjectToCloud(
  project: TeletextProject,
  options: { isCreate: boolean; uid: string; isAdmin: boolean }
): Promise<void> {
  const page = project.page.replace(/\D/g, '').padStart(3, '0').slice(0, 3);
  const path = `${PROJECTS_COLLECTION}/${page}`;

  const title = (project.title.trim().toUpperCase() || 'UNTITLED').slice(0, 14);
  const shortDesc = (project.shortDesc.trim() || 'Teletext Project').slice(0, 18);
  const slug = sanitizeSlug(project.slug || title, page);
  const category = sanitizeCategory(project.category);
  const year = sanitizeYear(project.year);
  const url = sanitizeUrl(project.url);
  const summary = sanitizeStringList(
    project.summary,
    8,
    38,
    `${title} teletext project indexed on TEASTOP.`
  );
  const highlights = sanitizeStringList(
    project.highlights,
    10,
    38,
    `Indexed on TEASTOP page P${page}`
  );

  try {
    if (options.isCreate) {
      await setDoc(doc(db, PROJECTS_COLLECTION, page), {
        page,
        slug,
        title,
        shortDesc,
        category,
        year,
        url,
        summary,
        highlights,
        isCore: options.isAdmin ? Boolean(project.isCore) : false,
        isPublic: true,
        authorId: options.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const updatePayload: Record<string, unknown> = {
        slug,
        title,
        shortDesc,
        category,
        year,
        url,
        summary,
        highlights,
        updatedAt: serverTimestamp(),
      };
      if (options.isAdmin) {
        updatePayload.isCore = Boolean(project.isCore);
      }
      await updateDoc(doc(db, PROJECTS_COLLECTION, page), updatePayload);
    }
  } catch (error) {
    handleFirestoreError(
      error,
      options.isCreate ? OperationType.CREATE : OperationType.UPDATE,
      path
    );
  }
}

export async function deleteProjectFromCloud(page: string): Promise<void> {
  const path = `${PROJECTS_COLLECTION}/${page}`;
  try {
    await deleteDoc(doc(db, PROJECTS_COLLECTION, page));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncDefaultsToCloud(
  defaults: TeletextProject[],
  existingCloudPages: Set<string>,
  uid: string
): Promise<number> {
  const missing = defaults.filter((p) => !existingCloudPages.has(p.page)).slice(0, 10);
  if (missing.length === 0) return 0;

  try {
    const batch = writeBatch(db);
    for (const proj of missing) {
      const page = proj.page;
      batch.set(doc(db, PROJECTS_COLLECTION, page), {
        page,
        slug: sanitizeSlug(proj.slug, page),
        title: proj.title.slice(0, 14),
        shortDesc: proj.shortDesc.slice(0, 18),
        category: sanitizeCategory(proj.category),
        year: sanitizeYear(proj.year),
        url: sanitizeUrl(proj.url),
        summary: sanitizeStringList(proj.summary, 8, 38, proj.title),
        highlights: sanitizeStringList(proj.highlights, 10, 38, proj.title),
        isCore: Boolean(proj.isCore),
        isPublic: true,
        authorId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return missing.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, PROJECTS_COLLECTION);
  }
}

export function subscribeNewsflash(
  onData: (text: string, exists: boolean) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `${NEWSFLASH_COLLECTION}/${NEWSFLASH_DOC_ID}`;
  return onSnapshot(
    doc(db, NEWSFLASH_COLLECTION, NEWSFLASH_DOC_ID),
    (snap) => {
      if (!snap.exists()) {
        onData(DEFAULT_NEWSFLASH_TEXT, false);
        return;
      }
      const d = snap.data();
      const raw = typeof d.text === 'string' ? d.text : '';
      onData(raw.slice(0, NEWSFLASH_MAX_LEN), true);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveNewsflashToCloud(text: string): Promise<string> {
  const path = `${NEWSFLASH_COLLECTION}/${NEWSFLASH_DOC_ID}`;
  const clean = text.replace(/[\r\n]+/g, ' ').slice(0, NEWSFLASH_MAX_LEN);
  try {
    await setDoc(doc(db, NEWSFLASH_COLLECTION, NEWSFLASH_DOC_ID), {
      text: clean,
      updatedAt: serverTimestamp(),
    });
    return clean;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribePublicServices(
  onData: (services: TeletextService[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, SERVICES_COLLECTION),
    where('isPublic', '==', true),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: TeletextService[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        const page = String(d.page ?? docSnap.id).slice(0, 3);
        list.push({
          page,
          title: String(d.title ?? 'UNTITLED').slice(0, 14),
          serviceType: sanitizeServiceType(String(d.serviceType ?? 'Broadcast')),
          description: String(d.description ?? '').slice(0, SERVICE_DESC_MAX_LEN),
          linkCaption: String(d.linkCaption ?? 'OPEN SERVICE').slice(
            0,
            SERVICE_CAPTION_MAX_LEN
          ),
          url: String(d.url ?? '').slice(0, URL_MAX_LEN),
          isCore: Boolean(d.isCore),
          isPublic: Boolean(d.isPublic),
          authorId: typeof d.authorId === 'string' ? d.authorId : undefined,
          isCloud: true,
        });
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, SERVICES_COLLECTION);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveServiceToCloud(
  service: TeletextService,
  options: { isCreate: boolean; uid: string; isAdmin: boolean }
): Promise<void> {
  const page = service.page.replace(/\D/g, '').padStart(3, '0').slice(0, 3);
  const path = `${SERVICES_COLLECTION}/${page}`;

  const title = (service.title.trim().toUpperCase() || 'UNTITLED').slice(0, 14);
  const serviceType = sanitizeServiceType(service.serviceType);
  const description = (
    service.description.replace(/[\r\n]+/g, ' ').trim() || `${title} live teletext service.`
  ).slice(0, SERVICE_DESC_MAX_LEN);
  const linkCaption = (
    service.linkCaption.replace(/[\r\n]+/g, ' ').trim() || `OPEN ${title}`
  ).slice(0, SERVICE_CAPTION_MAX_LEN);
  const url = sanitizeUrl(service.url);

  try {
    if (options.isCreate) {
      await setDoc(doc(db, SERVICES_COLLECTION, page), {
        page,
        title,
        serviceType,
        description,
        linkCaption,
        url,
        isCore: options.isAdmin ? Boolean(service.isCore) : false,
        isPublic: true,
        authorId: options.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const updatePayload: Record<string, unknown> = {
        title,
        serviceType,
        description,
        linkCaption,
        url,
        updatedAt: serverTimestamp(),
      };
      if (options.isAdmin) {
        updatePayload.isCore = Boolean(service.isCore);
      }
      await updateDoc(doc(db, SERVICES_COLLECTION, page), updatePayload);
    }
  } catch (error) {
    handleFirestoreError(
      error,
      options.isCreate ? OperationType.CREATE : OperationType.UPDATE,
      path
    );
  }
}

export async function deleteServiceFromCloud(page: string): Promise<void> {
  const path = `${SERVICES_COLLECTION}/${page}`;
  try {
    await deleteDoc(doc(db, SERVICES_COLLECTION, page));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}


