import type { CleaningCategory } from '@/lib/types/cleanings';
import type { KnownBuildingId } from '@/lib/cleanings/buildingLabels';

const VIEW_MODE_KEY = 'ephtopia-cleanings-view-mode';
let viewModeListeners: Array<() => void> = [];

export function subscribeCleaningsViewMode(callback: () => void) {
  viewModeListeners = [...viewModeListeners, callback];
  const onStorage = (e: StorageEvent) => {
    if (e.key === VIEW_MODE_KEY) callback();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    viewModeListeners = viewModeListeners.filter((l) => l !== callback);
    window.removeEventListener('storage', onStorage);
  };
}

export function getCleaningsViewModeSnapshot(): 'table' | 'grid' {
  try {
    const saved = localStorage.getItem(VIEW_MODE_KEY);
    return saved === 'table' || saved === 'grid' ? saved : 'table';
  } catch {
    return 'table';
  }
}

export function getCleaningsViewModeServerSnapshot(): 'table' | 'grid' {
  return 'table';
}

export function persistCleaningsViewMode(mode: 'table' | 'grid') {
  try {
    localStorage.setItem(VIEW_MODE_KEY, mode);
    viewModeListeners.forEach((l) => l());
  } catch {
    // Ignore storage errors
  }
}

// ──────────────────────────────────────────────────────────────
// PERSISTED FILTER STATE (PER CATEGORY)
// ──────────────────────────────────────────────────────────────

export interface CleaningsFilterState {
  dateFilter: string;
  customDate: string;
  statusFilter: string;
  buildingFilter: 'all' | KnownBuildingId;
  searchQuery: string;
}

export const DEFAULT_CLEANINGS_FILTERS: CleaningsFilterState = {
  dateFilter: 'all',
  customDate: '',
  statusFilter: 'all',
  buildingFilter: 'all',
  searchQuery: '',
};

const VALID_DATE_FILTERS = new Set(['all', 'today', 'tomorrow', 'custom']);
const VALID_STATUS_FILTERS = new Set(['all', 'scheduled', 'in_progress', 'completed', 'cancelled']);
const VALID_BUILDING_FILTERS = new Set(['all', 'sleepbox', 'factory', 'walls']);

function getFiltersKey(category: CleaningCategory): string {
  return `ephtopia-cleanings-filters-${category}`;
}

let filterListeners: Array<() => void> = [];

export function subscribeCleaningsFilters(category: CleaningCategory) {
  const key = getFiltersKey(category);
  return (callback: () => void) => {
    filterListeners = [...filterListeners, callback];
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) callback();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      filterListeners = filterListeners.filter((l) => l !== callback);
      window.removeEventListener('storage', onStorage);
    };
  };
}

export function getCleaningsFiltersRawSnapshot(category: CleaningCategory): string {
  try {
    return localStorage.getItem(getFiltersKey(category)) ?? '';
  } catch {
    return '';
  }
}

export function getCleaningsFiltersServerSnapshot(): string {
  return '';
}

export function parseCleaningsFilters(raw: string): CleaningsFilterState {
  if (!raw) return DEFAULT_CLEANINGS_FILTERS;
  try {
    const parsed = JSON.parse(raw) as Partial<CleaningsFilterState>;
    const dateFilter =
      typeof parsed.dateFilter === 'string' && VALID_DATE_FILTERS.has(parsed.dateFilter)
        ? parsed.dateFilter
        : 'all';
    const statusFilter =
      typeof parsed.statusFilter === 'string' && VALID_STATUS_FILTERS.has(parsed.statusFilter)
        ? parsed.statusFilter
        : 'all';
    const buildingFilter =
      typeof parsed.buildingFilter === 'string' && VALID_BUILDING_FILTERS.has(parsed.buildingFilter)
        ? (parsed.buildingFilter as 'all' | KnownBuildingId)
        : 'all';

    return {
      dateFilter,
      customDate: typeof parsed.customDate === 'string' ? parsed.customDate : '',
      statusFilter,
      buildingFilter,
      searchQuery: typeof parsed.searchQuery === 'string' ? parsed.searchQuery : '',
    };
  } catch {
    return DEFAULT_CLEANINGS_FILTERS;
  }
}

export function patchCleaningsFilters(
  category: CleaningCategory,
  patch: Partial<CleaningsFilterState>
): void {
  try {
    const current = parseCleaningsFilters(getCleaningsFiltersRawSnapshot(category));
    const next: CleaningsFilterState = { ...current, ...patch };
    localStorage.setItem(getFiltersKey(category), JSON.stringify(next));
    filterListeners.forEach((l) => l());
  } catch {
    // Ignore storage errors
  }
}

export function resetCleaningsFilters(category: CleaningCategory): void {
  try {
    localStorage.removeItem(getFiltersKey(category));
    filterListeners.forEach((l) => l());
  } catch {
    // Ignore storage errors
  }
}
