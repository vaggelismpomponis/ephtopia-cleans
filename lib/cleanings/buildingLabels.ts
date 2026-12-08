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
  defaultAddress: string;
  defaultArea: string;
  defaultFloor?: string;
  defaultAccessCode: string;
  defaultEntryInstructions: string;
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
    defaultAddress: 'Μοναστηράκι — Sleepbox (μικρούλη)',
    defaultArea: 'Μοναστηράκι, Αθήνα',
    defaultFloor: '2ος όροφος',
    defaultAccessCode: 'Είσοδος: 002024# | Διαμ.: 009338#',
    defaultEntryInstructions:
      'Γκαραζόπορτα κεντρική & μεσόπορτα: 002024#. Διαμέρισμα Sleepbox: 009338#. 2ος όροφος με εξωτερική τουαλέτα στον κάτω όροφο (ακολουθούν την πράσινη γραμμή).',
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
    defaultAddress: 'Μοναστηράκι — Factory (μεσαίο)',
    defaultArea: 'Μοναστηράκι, Αθήνα',
    defaultAccessCode: 'Είσοδος: 002024# | Διαμ.: 009228#',
    defaultEntryInstructions:
      'Γκαραζόπορτα κεντρική & μεσόπορτα: 002024#. Μεσαίο διαμέρισμα Factory: 009228#.',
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
    defaultAddress: 'Μοναστηράκι — Walls (μεγάλο)',
    defaultArea: 'Μοναστηράκι, Αθήνα',
    defaultAccessCode: 'Είσοδος: 002024# | Διαμ.: 009118#',
    defaultEntryInstructions:
      'Γκαραζόπορτα κεντρική & μεσόπορτα: 002024#. Μεγάλο διαμέρισμα Walls: 009118#.',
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
