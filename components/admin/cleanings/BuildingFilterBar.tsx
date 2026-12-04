'use client';

import { KNOWN_BUILDINGS, type KnownBuildingId } from '@/lib/cleanings/buildingLabels';

interface BuildingFilterBarProps {
  buildingFilter: 'all' | KnownBuildingId;
  onBuildingFilterChange: (bf: 'all' | KnownBuildingId) => void;
  buildingCounts: Record<KnownBuildingId, number>;
}

export function BuildingFilterBar({
  buildingFilter,
  onBuildingFilterChange,
  buildingCounts,
}: BuildingFilterBarProps) {
  const totalKnown =
    buildingCounts.sleepbox + buildingCounts.factory + buildingCounts.walls;

  if (totalKnown === 0) return null;

  return (
    <div
      role="group"
      aria-label="Φίλτρο κτιρίου"
      className="flex flex-wrap items-center gap-1.5 pt-2.5 mt-0.5 border-t border-border/70"
    >
      <button
        type="button"
        onClick={() => onBuildingFilterChange('all')}
        className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
          buildingFilter === 'all'
            ? 'bg-navy text-white border-navy'
            : 'bg-warm-white text-muted border-border hover:text-navy'
        }`}
      >
        Όλα τα κτίρια
      </button>

      {KNOWN_BUILDINGS.map((b) => {
        const count = buildingCounts[b.id];
        const active = buildingFilter === b.id;

        return (
          <button
            key={b.id}
            type="button"
            onClick={() => onBuildingFilterChange(active ? 'all' : b.id)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
              active
                ? 'bg-navy text-white border-navy'
                : 'bg-white text-navy border-border hover:bg-warm-white'
            }`}
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${b.dotClass}`} aria-hidden="true" />
            <span>{b.label}</span>
            <span className={`tabular-nums ${active ? 'text-white/80' : 'text-muted'}`}>
              ({count})
            </span>
          </button>
        );
      })}
    </div>
  );
}
