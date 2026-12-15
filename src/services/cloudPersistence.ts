import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type FieldValue,
} from 'firebase/firestore';
import { ADMIN_EMAIL_ADDRESS, auth, db } from '../firebase';
import type { AuthUser } from '../types';
import { OperationType, handleFirestoreError } from '../utils/firestoreErrors';

type BackupKind =
  | 'user'
  | 'invite'
  | 'chat'
  | 'message'
  | 'status'
  | 'niche'
  | 'appUpdate'
  | 'session';

export interface ServerDatabaseSnapshot {
  users?: Array<Record<string, unknown>>;
  invites?: Array<Record<string, unknown>>;
  chats?: Array<Record<string, unknown>>;
  messages?: Array<Record<string, unknown>>;
  statuses?: Array<Record<string, unknown>>;
  media?: Array<Record<string, unknown>>;
  appUpdates?: Array<Record<string, unknown>>;
  niches?: Array<Record<string, unknown>>;
  lockResetRequests?: Array<Record<string, unknown>>;
  persistentSessions?: Array<Record<string, unknown>>;
  settings?: Record<string, unknown>;
}

export interface CloudSyncStatus {
  connected: boolean;
  isAdminCloud: boolean;
  cloudEmail: string | null;
  lastSyncedAt?: string;
  cloudUserCount?: number;
  cloudChatCount?: number;
  cloudMessageCount?: number;
}

const ADMIN_BACKUP_ID = 'latest';
const RECORD_SIGNATURES_KEY = 'sm_cloud_record_sigs_v1';

function stableHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function makeFirestoreSafeId(kind: string, rawId: string): string {
  const cleaned = String(rawId || 'item')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 64);
  const hash = stableHash(`${kind}:${rawId}`);
  return `${kind}_${cleaned || 'rec'}_${hash}`.slice(0, 120);
}

function sanitizeForFirestoreMap(value: unknown, depth = 0): unknown {
  if (depth > 8) return null;
  if (value === undefined) return null;
  if (value === null || typeof value === 'boolean' || typeof value === 'number') {
    return value;
  }
  if (typeof value === 'string') {
    // Prevent hitting Firestore 1MB per-document cap on accidental base64 data URLs
    if (value.startsWith('data:') && value.length > 180_000) {
      return '';
    }
    return value.slice(0, 200_000);
  }
  if (Array.isArray(value)) {
    return value
      .slice(0, 500)
      .map((item) => sanitizeForFirestoreMap(item, depth + 1))
      .filter((item) => item !== undefined);
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      const clean = sanitizeForFirestoreMap(v, depth + 1);
      if (clean !== undefined) {
        out[k] = clean;
      }
    }
    return out;
  }
  return String(value);
}

function loadSignatureCache(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(RECORD_SIGNATURES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, string>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveSignatureCache(map: Record<string, string>) {
  try {
    window.localStorage.setItem(RECORD_SIGNATURES_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota
  }
}

export function isFirebaseAdminSignedIn(): boolean {
  const u = auth.currentUser;
  return Boolean(
    u &&
      u.emailVerified &&
      u.email?.toLowerCase() === ADMIN_EMAIL_ADDRESS.toLowerCase()
  );
}

export async function syncMemberProfileToCloud(user: AuthUser): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;

  const uid = fbUser.uid;
  const userPath = `users/${uid}`;
  const privatePath = `users/${uid}/private/info`;
  const cleanUsername =
    (user.username || user.name || 'member')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 36) || `user_${uid.slice(0, 6)}`;

  try {
    const existingPublic = await getDoc(doc(db, 'users', uid));
    const publicPayload: Record<string, unknown | FieldValue> = {
      uid,
      name: String(user.name || fbUser.displayName || 'Member').slice(0, 120),
      username: cleanUsername.length >= 2 ? cleanUsername : `u_${cleanUsername}`,
      role: user.role === 'admin' && isFirebaseAdminSignedIn() ? 'admin' : 'member',
      status: 'approved',
      avatarColor: String(user.avatarColor || '#0369A1').slice(0, 64),
      about: String(user.about || '').slice(0, 300),
      updatedAt: serverTimestamp(),
      ...(user.dpUrl && !user.dpUrl.startsWith('data:')
        ? { dpUrl: user.dpUrl.slice(0, 512) }
        : {}),
    };

    if (!existingPublic.exists()) {
      await setDoc(doc(db, 'users', uid), {
        ...publicPayload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', uid), {
        name: publicPayload.name,
        username: publicPayload.username,
        avatarColor: publicPayload.avatarColor,
        about: publicPayload.about,
        updatedAt: serverTimestamp(),
        ...(publicPayload.dpUrl ? { dpUrl: publicPayload.dpUrl } : {}),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  try {
    const existingPrivate = await getDoc(doc(db, 'users', uid, 'private', 'info'));
    const privatePayload: Record<string, unknown | FieldValue> = {
      uid,
      email: String(user.email || fbUser.email || '').slice(0, 200),
      ...(user.phone ? { phone: String(user.phone).slice(0, 40) } : {}),
      ...(user.age !== undefined ? { age: String(user.age).slice(0, 16) } : {}),
      ...(user.gender ? { gender: String(user.gender).slice(0, 32) } : {}),
      updatedAt: serverTimestamp(),
    };
    if (!existingPrivate.exists()) {
      await setDoc(doc(db, 'users', uid, 'private', 'info'), {
        ...privatePayload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', uid, 'private', 'info'), privatePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, privatePath);
  }
}

export async function getAdminCloudBackupManifest(): Promise<{
  exists: boolean;
  userCount: number;
  chatCount: number;
  messageCount: number;
  inviteCount: number;
  version: number;
  settings?: Record<string, unknown>;
} | null> {
  if (!isFirebaseAdminSignedIn()) return null;
  const manifestPath = `admin_backups/${ADMIN_BACKUP_ID}`;
  try {
    const snap = await getDoc(doc(db, 'admin_backups', ADMIN_BACKUP_ID));
    if (!snap.exists()) {
      return {
        exists: false,
        userCount: 0,
        chatCount: 0,
        messageCount: 0,
        inviteCount: 0,
        version: 0,
      };
    }
    const data = snap.data();
    return {
      exists: true,
      userCount: Number(data.userCount || 0),
      chatCount: Number(data.chatCount || 0),
      messageCount: Number(data.messageCount || 0),
      inviteCount: Number(data.inviteCount || 0),
      version: Number(data.version || 1),
      settings: (data.settings as Record<string, unknown>) || {},
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, manifestPath);
  }
}

export async function pullAdminCloudBackupSnapshot(): Promise<ServerDatabaseSnapshot | null> {
  if (!isFirebaseAdminSignedIn()) return null;
  const manifestPath = `admin_backups/${ADMIN_BACKUP_ID}`;
  const recordsPath = `admin_backups/${ADMIN_BACKUP_ID}/records`;
  try {
    const manifestSnap = await getDoc(doc(db, 'admin_backups', ADMIN_BACKUP_ID));
    if (!manifestSnap.exists()) return null;
    const manifest = manifestSnap.data();
    const uid = auth.currentUser!.uid;

    const q = query(
      collection(db, 'admin_backups', ADMIN_BACKUP_ID, 'records'),
      where('ownerUid', '==', uid),
      limit(2000)
    );
    const recordsSnap = await getDocs(q);

    const out: ServerDatabaseSnapshot = {
      users: [],
      invites: [],
      chats: [],
      messages: [],
      statuses: [],
      niches: [],
      appUpdates: [],
      persistentSessions: [],
      settings: (manifest.settings as Record<string, unknown>) || {},
    };

    recordsSnap.forEach((docSnap) => {
      const d = docSnap.data() as {
        kind?: BackupKind;
        payload?: Record<string, unknown>;
      };
      if (!d.payload || typeof d.payload !== 'object') return;
      switch (d.kind) {
        case 'user':
          out.users!.push(d.payload);
          break;
        case 'invite':
          out.invites!.push(d.payload);
          break;
        case 'chat':
          out.chats!.push(d.payload);
          break;
        case 'message':
          out.messages!.push(d.payload);
          break;
        case 'status':
          out.statuses!.push(d.payload);
          break;
        case 'niche':
          out.niches!.push(d.payload);
          break;
        case 'appUpdate':
          out.appUpdates!.push(d.payload);
          break;
        case 'session':
          out.persistentSessions!.push(d.payload);
          break;
        default:
          break;
      }
    });

    return out;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, recordsPath || manifestPath);
  }
}

export async function pushAdminCloudBackupSnapshot(
  snapshot: ServerDatabaseSnapshot,
  forceAll = false
): Promise<{
  uploadedRecords: number;
  totalTracked: number;
}> {
  if (!isFirebaseAdminSignedIn()) {
    return { uploadedRecords: 0, totalTracked: 0 };
  }
  const fbUser = auth.currentUser!;
  const uid = fbUser.uid;

  // Ensure admin marker document exists for RBAC helpers
  const adminDocPath = `admins/${uid}`;
  try {
    const adminSnap = await getDoc(doc(db, 'admins', uid));
    if (!adminSnap.exists()) {
      await setDoc(doc(db, 'admins', uid), {
        uid,
        email: fbUser.email || ADMIN_EMAIL_ADDRESS,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, adminDocPath);
  }

  const manifestPath = `admin_backups/${ADMIN_BACKUP_ID}`;
  const recordsPath = `admin_backups/${ADMIN_BACKUP_ID}/records`;

  const entries: Array<{
    docId: string;
    kind: BackupKind;
    recordId: string;
    payload: Record<string, unknown>;
  }> = [];

  const addGroup = (
    kind: BackupKind,
    items: Array<Record<string, unknown>> | undefined,
    idField: string
  ) => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      const rawId = String(item[idField] || '');
      if (!rawId) continue;
      const cleanPayload = sanitizeForFirestoreMap(item) as Record<string, unknown>;
      entries.push({
        docId: makeFirestoreSafeId(kind, rawId),
        kind,
        recordId: rawId.slice(0, 180),
        payload: cleanPayload,
      });
    }
  };

  addGroup('user', snapshot.users, 'id');
  addGroup('invite', snapshot.invites, 'code');
  addGroup('chat', snapshot.chats, 'id');
  // Keep latest 1200 messages bounded cleanly for fast cloud sync
  const recentMessages = Array.isArray(snapshot.messages)
    ? snapshot.messages.slice(-1200)
    : [];
  addGroup('message', recentMessages, 'id');
  addGroup('status', snapshot.statuses, 'id');
  addGroup('niche', snapshot.niches, 'id');
  addGroup('appUpdate', snapshot.appUpdates, 'id');
  addGroup('session', snapshot.persistentSessions, 'id');

  const existingRecordsSig = new Map<string, string>();
  try {
    const existingQ = query(
      collection(db, 'admin_backups', ADMIN_BACKUP_ID, 'records'),
      where('ownerUid', '==', uid),
      limit(2000)
    );
    const existingSnap = await getDocs(existingQ);
    existingSnap.forEach((docSnap) => {
      const data = docSnap.data() as { payload?: Record<string, unknown> };
      existingRecordsSig.set(docSnap.id, stableHash(JSON.stringify(data.payload || {})));
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, recordsPath);
  }

  const changedEntries = entries.filter((entry) => {
    const sig = stableHash(JSON.stringify(entry.payload));
    const existingSig = existingRecordsSig.get(entry.docId);
    return forceAll || existingSig !== sig;
  });

  const cleanSettings = sanitizeForFirestoreMap(snapshot.settings || {}) as Record<
    string,
    unknown
  >;
  const userCount = snapshot.users?.length || 0;
  const chatCount = snapshot.chats?.length || 0;
  const messageCount = snapshot.messages?.length || 0;
  const inviteCount = snapshot.invites?.length || 0;

  let manifestExists = false;
  let existingVersion = 0;
  let existingManifestSig = '';
  try {
    const mSnap = await getDoc(doc(db, 'admin_backups', ADMIN_BACKUP_ID));
    if (mSnap.exists()) {
      manifestExists = true;
      const mData = mSnap.data();
      existingVersion = Number(mData.version || 1);
      existingManifestSig = stableHash(
        JSON.stringify({
          userCount: Number(mData.userCount || 0),
          chatCount: Number(mData.chatCount || 0),
          messageCount: Number(mData.messageCount || 0),
          inviteCount: Number(mData.inviteCount || 0),
          cleanSettings: mData.settings || {},
        })
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, manifestPath);
  }

  const manifestSig = stableHash(
    JSON.stringify({ userCount, chatCount, messageCount, inviteCount, cleanSettings })
  );

  if (changedEntries.length === 0 && existingManifestSig === manifestSig && manifestExists) {
    return { uploadedRecords: 0, totalTracked: entries.length };
  }

  const sigCache = loadSignatureCache();

  // First commit manifest + up to 350 changed records per batch
  const CHUNK_SIZE = 350;
  const totalBatches = Math.max(1, Math.ceil(changedEntries.length / CHUNK_SIZE));

  for (let b = 0; b < totalBatches; b++) {
    const slice = changedEntries.slice(b * CHUNK_SIZE, (b + 1) * CHUNK_SIZE);
    const batch = writeBatch(db);

    if (b === 0) {
      const manifestRef = doc(db, 'admin_backups', ADMIN_BACKUP_ID);
      if (!manifestExists) {
        batch.set(manifestRef, {
          ownerUid: uid,
          version: 1,
          userCount,
          chatCount,
          messageCount,
          inviteCount,
          settings: cleanSettings,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(manifestRef, {
          version: existingVersion + 1,
          userCount,
          chatCount,
          messageCount,
          inviteCount,
          settings: cleanSettings,
          updatedAt: serverTimestamp(),
        });
      }
    }

    for (const entry of slice) {
      const recRef = doc(db, 'admin_backups', ADMIN_BACKUP_ID, 'records', entry.docId);
      if (existingRecordsSig.has(entry.docId)) {
        batch.update(recRef, {
          payload: entry.payload,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(recRef, {
          ownerUid: uid,
          kind: entry.kind,
          recordId: entry.recordId,
          payload: entry.payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    try {
      await batch.commit();
      for (const entry of slice) {
        sigCache[entry.docId] = stableHash(JSON.stringify(entry.payload));
      }
      if (b === 0) {
        sigCache.__manifest = manifestSig;
      }
      saveSignatureCache(sigCache);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, recordsPath);
    }
  }

  return { uploadedRecords: changedEntries.length, totalTracked: entries.length };
}
