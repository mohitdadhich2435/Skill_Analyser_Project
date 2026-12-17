import type { PendingOfflineApplication } from '../types/profile';

export const PENDING_APPS_STORAGE_KEY = 'greensetu_pending_apps';

export function getPendingApplications(): PendingOfflineApplication[] {
  try {
    const raw = window.localStorage.getItem(PENDING_APPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueuePendingApplication(
  item: Omit<PendingOfflineApplication, 'localId' | 'queuedAt'>
): PendingOfflineApplication[] {
  const existing = getPendingApplications();
  const duplicate = existing.some(
    (p) => p.candidateId === item.candidateId && p.jobId === item.jobId
  );
  if (duplicate) return existing;

  const next: PendingOfflineApplication[] = [
    ...existing,
    {
      ...item,
      localId: `offline-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      queuedAt: new Date().toISOString()
    }
  ];
  window.localStorage.setItem(PENDING_APPS_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export async function flushOfflineQueue(
  submitFn: (item: PendingOfflineApplication) => Promise<void>
): Promise<{ syncedCount: number; remaining: PendingOfflineApplication[] }> {
  const pending = getPendingApplications();
  if (pending.length === 0) {
    return { syncedCount: 0, remaining: [] };
  }

  let syncedCount = 0;
  const remaining: PendingOfflineApplication[] = [];

  for (const item of pending) {
    try {
      await submitFn(item);
      syncedCount += 1;
    } catch {
      remaining.push(item);
    }
  }

  if (remaining.length === 0) {
    window.localStorage.removeItem(PENDING_APPS_STORAGE_KEY);
  } else {
    window.localStorage.setItem(PENDING_APPS_STORAGE_KEY, JSON.stringify(remaining));
  }

  return { syncedCount, remaining };
}
