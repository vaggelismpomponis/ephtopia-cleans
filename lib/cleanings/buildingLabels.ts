export type KnownBuildingId = 'sleepbox' | 'factory' | 'walls';

export interface KnownBuildingInfo {
  id: KnownBuildingId;
  label: string;
  shortName: string;
  sizeLabel: string;
  dotClass: string;
  textClass: string;
  bgClass: string;
  borderClass: string;
}

export const KNOWN_BUILDINGS: readonly KnownBuildingInfo[] = [
  {
    id: 'sleepbox',
    label: 'Sleepbox (μικρούλη)',
    shortName: 'Sleepbox',
    sizeLabel: 'μικρούλη',
    dotClass: 'bg-sky-500',
    textClass: 'text-sky-700',
    bgClass: 'bg-sky-50',
    borderClass: 'border-sky-200',
  },
  {
    id: 'factory',
    label: 'Factory (μεσαίο)',
    shortName: 'Factory',
    sizeLabel: 'μεσαίο',
    dotClass: 'bg-amber-500',
    textClass: 'text-amber-800',
    bgClass: 'bg-amber-50',
    borderClass: 'border-amber-200',
  },
  {
    id: 'walls',
    label: 'Walls (μεγάλο)',
    shortName: 'Walls',
    sizeLabel: 'μεγάλο',
    dotClass: 'bg-emerald-500',
    textClass: 'text-emerald-800',
    bgClass: 'bg-emerald-50',
    borderClass: 'border-emerald-200',
  },
] as const;

export function getKnownBuilding(
  propertyName?: string | null,
  address?: string | null
): KnownBuildingInfo | null {
  const haystack = `${propertyName ?? ''} ${address ?? ''}`.toLowerCase();
  if (!haystack.trim()) return null;

  for (const building of KNOWN_BUILDINGS) {
    if (haystack.includes(building.id)) {
      return building;
    }
  }
  return null;
}

export function getBuildingDisplayTitle(
  propertyName?: string | null,
  fallback?: string | null
): string {
  const building = getKnownBuilding(propertyName, fallback);
  if (building) return building.label;

  const trimmed = propertyName?.trim();
  if (trimmed && trimmed !== '-' && trimmed !== '—') {
    return trimmed;
  }
  return fallback?.trim() || 'Κατάλυμα';
}
