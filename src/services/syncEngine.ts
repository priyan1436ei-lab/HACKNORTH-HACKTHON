// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DevMind Systems
import type {
  AgentTask,
  Project,
  SyncConflictRecord,
  SyncStateStatus,
} from '../types/devmind';
import type { SupabaseUser } from '../services/supabaseAuth';
import { devmindApi, syncOfflineMutations } from './api';
import {
  getPendingMutationCount,
  getSyncConflicts,
  getSyncMetaValue,
  removeSyncConflict,
  setSyncMetaValue,
} from './offlineStore';

export interface SyncEngineSnapshot {
  status: SyncStateStatus;
  pendingCount: number;
  conflicts: SyncConflictRecord[];
  lastSyncedAt: string | null;
  lastError: string | null;
  authExpired: boolean;
  isSyncing: boolean;
}

type SyncEngineListener = (snapshot: SyncEngineSnapshot) => void;

const listeners = new Set<SyncEngineListener>();

let state: SyncEngineSnapshot = {
  status: typeof navigator !== 'undefined' && !navigator.onLine ? 'Offline' : 'Synced',
  pendingCount: 0,
  conflicts: [],
  lastSyncedAt: null,
  lastError: null,
  authExpired: false,
  isSyncing: false,
};

let onlineFlag = typeof navigator !== 'undefined' ? navigator.onLine : true;
let activeSyncPromise: Promise<SyncEngineSnapshot> | null = null;

function emit() {
  const copy: SyncEngineSnapshot = { ...state, conflicts: [...state.conflicts] };
  for (const listener of listeners) {
    try {
      listener(copy);
    } catch {
      // ignore subscriber errors
    }
  }
}

export function computeBackoffMs(retryCount: number): number {
  const safeRetries = Math.max(0, Math.min(10, Math.floor(retryCount)));
  return Math.min(60_000, 1_000 * Math.pow(2, safeRetries));
}

export function detectCloudConflict(params: {
  entityType: SyncConflictRecord['entityType'];
  entityId: string;
  title: string;
  localUpdatedAt: string;
  localBaseCloudUpdatedAtMs: number | null;
  cloudUpdatedAtMs: number | null;
  localSnapshot: Record<string, unknown>;
  cloudSnapshot: Record<string, unknown>;
  compareFields: string[];
}): SyncConflictRecord | null {
  if (!params.cloudUpdatedAtMs) return null;

  const diverged = params.compareFields.some(
    (field) =>
      JSON.stringify(params.localSnapshot[field] ?? null) !==
      JSON.stringify(params.cloudSnapshot[field] ?? null)
  );
  if (!diverged) return null;

  const baselineMs = params.localBaseCloudUpdatedAtMs ?? 0;
  if (baselineMs > 0 && params.cloudUpdatedAtMs > baselineMs) {
    return {
      id: `conf_${params.entityType}_${params.entityId}`,
      entityType: params.entityType,
      entityId: params.entityId,
      title: params.title,
      localUpdatedAt: params.localUpdatedAt,
      cloudUpdatedAt: new Date(params.cloudUpdatedAtMs).toISOString(),
      localSummary: params.compareFields
        .map((k) => `${k}: ${String(params.localSnapshot[k] ?? '')}`)
        .join(' · '),
      cloudSummary: params.compareFields
        .map((k) => `${k}: ${String(params.cloudSnapshot[k] ?? '')}`)
        .join(' · '),
      localSnapshot: params.localSnapshot,
      cloudSnapshot: params.cloudSnapshot,
      detectedAt: new Date().toISOString(),
    };
  }

  return null;
}

function deriveStatus(params: {
  online: boolean;
  isSyncing: boolean;
  pendingCount: number;
  conflictCount: number;
  lastError: string | null;
}): SyncStateStatus {
  if (!params.online) return 'Offline';
  if (params.isSyncing) return 'Syncing';
  if (params.conflictCount > 0) return 'Conflict';
  if (params.lastError) return 'Error';
  if (params.pendingCount > 0) return 'Pending';
  return 'Synced';
}

export function getSyncEngineSnapshot(): SyncEngineSnapshot {
  return { ...state, conflicts: [...state.conflicts] };
}

export function subscribeSyncEngine(listener: SyncEngineListener): () => void {
  listeners.add(listener);
  listener(getSyncEngineSnapshot());
  void refreshSyncEngineState();
  return () => {
    listeners.delete(listener);
  };
}

export function setSyncOnlineStatus(online: boolean): void {
  onlineFlag = online;
  state = {
    ...state,
    lastError: online ? state.lastError : null,
    status: deriveStatus({
      online: onlineFlag,
      isSyncing: state.isSyncing,
      pendingCount: state.pendingCount,
      conflictCount: state.conflicts.length,
      lastError: online ? state.lastError : null,
    }),
  };
  emit();
}

export async function refreshSyncEngineState(): Promise<SyncEngineSnapshot> {
  const [pendingCount, conflicts, lastSyncedAt] = await Promise.all([
    getPendingMutationCount(),
    getSyncConflicts(),
    getSyncMetaValue<string>('lastSyncedAt'),
  ]);

  state = {
    ...state,
    pendingCount,
    conflicts,
    lastSyncedAt: lastSyncedAt ?? state.lastSyncedAt,
    status: deriveStatus({
      online: onlineFlag,
      isSyncing: state.isSyncing,
      pendingCount,
      conflictCount: conflicts.length,
      lastError: state.lastError,
    }),
  };
  emit();
  return getSyncEngineSnapshot();
}

export async function runHybridSync(options: {
  supabaseUser: SupabaseUser | null;
  projects: Project[];
  tasks: AgentTask[];
  force?: boolean;
}): Promise<SyncEngineSnapshot> {
  if (!onlineFlag) {
    setSyncOnlineStatus(false);
    return refreshSyncEngineState();
  }

  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  activeSyncPromise = (async () => {
    state = {
      ...state,
      isSyncing: true,
      lastError: null,
      authExpired: false,
      status: 'Syncing',
    };
    emit();

    try {
      await syncOfflineMutations({ force: options.force });

      const now = new Date().toISOString();
      await setSyncMetaValue('lastSyncedAt', now);
      const [pendingCount, conflicts] = await Promise.all([
        getPendingMutationCount(),
        getSyncConflicts(),
      ]);

      state = {
        ...state,
        isSyncing: false,
        pendingCount,
        conflicts,
        lastSyncedAt: now,
        lastError: null,
        authExpired: false,
        status: deriveStatus({
          online: onlineFlag,
          isSyncing: false,
          pendingCount,
          conflictCount: conflicts.length,
          lastError: null,
        }),
      };
      emit();
      return getSyncEngineSnapshot();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Synchronization failed';
      const [pendingCount, conflicts] = await Promise.all([
        getPendingMutationCount(),
        getSyncConflicts(),
      ]);

      state = {
        ...state,
        isSyncing: false,
        pendingCount,
        conflicts,
        lastError: msg,
        authExpired: false,
        status: 'Error',
      };
      emit();
      return getSyncEngineSnapshot();
    } finally {
      activeSyncPromise = null;
    }
  })();

  return activeSyncPromise;
}

export async function resolveSyncConflict(
  conflict: SyncConflictRecord,
  resolution: 'keep-local' | 'keep-cloud',
  _supabaseUser: SupabaseUser | null
): Promise<SyncEngineSnapshot> {
  if (resolution === 'keep-cloud' && conflict.entityType === 'task') {
    const cloudPriority = conflict.cloudSnapshot.priority;
    if (cloudPriority === 'high' || cloudPriority === 'medium' || cloudPriority === 'low') {
      try {
        await devmindApi.updateTaskPriority(conflict.entityId, cloudPriority);
      } catch {
        // Non-fatal if task no longer exists in local backend
      }
    }
  }

  await removeSyncConflict(conflict.id);
  return refreshSyncEngineState();
}
