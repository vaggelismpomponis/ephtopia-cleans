'use client';

import type { ParsedSabeeCleaningTask } from '@/lib/sabeeapp/parseBookingsCsv';
import type { CleaningPriority } from '@/lib/types/cleanings';
import { getKnownBuilding } from '@/lib/cleanings/buildingLabels';

interface SabeeAppPreviewListProps {
  tasks: ParsedSabeeCleaningTask[];
  selectedIds: Set<string>;
  existingReservationIds: Set<string>;
  dateScope: 'upcoming' | 'all';
  onDateScopeChange: (scope: 'upcoming' | 'all') => void;
  onToggleTask: (reservationId: string) => void;
  onToggleAllVisible: (visibleIds: string[], checked: boolean) => void;
  cancelledCount: number;
  upcomingCount: number;
  allCount: number;
}

const PRIORITY_TEXT: Record<CleaningPriority, { label: string; cls: string }> = {
  urgent: { label: 'Επείγον · Same-day', cls: 'text-rose-700' },
  high: { label: 'Υψηλή', cls: 'text-amber-700' },
  normal: { label: 'Κανονική', cls: 'text-muted' },
};

function formatGreekDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

export function SabeeAppPreviewList({
  tasks,
  selectedIds,
  existingReservationIds,
  dateScope,
  onDateScopeChange,
  onToggleTask,
  onToggleAllVisible,
  cancelledCount,
  upcomingCount,
  allCount,
}: SabeeAppPreviewListProps) {
  const visibleIds = tasks.map((t) => t.reservationId);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));

  return (
    <section className="space-y-2.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="inline-flex items-center p-0.5 bg-warm-white border border-border rounded-lg text-xs">
          <button
            type="button"
            onClick={() => onDateScopeChange('upcoming')}
            className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
              dateScope === 'upcoming' ? 'bg-navy text-white' : 'text-muted hover:text-navy'
            }`}
          >
            Από σήμερα και μετά ({upcomingCount})
          </button>
          <button
            type="button"
            onClick={() => onDateScopeChange('all')}
            className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
              dateScope === 'all' ? 'bg-navy text-white' : 'text-muted hover:text-navy'
            }`}
          >
            Όλες οι ημερομηνίες ({allCount})
          </button>
        </div>

        {tasks.length > 0 && (
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-navy cursor-pointer select-none">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              onChange={(e) => onToggleAllVisible(visibleIds, e.target.checked)}
              className="w-4 h-4 accent-teal rounded cursor-pointer"
            />
            <span>Επιλογή όλων ({tasks.length})</span>
          </label>
        )}
      </div>

      {cancelledCount > 0 && (
        <p className="text-xs text-muted bg-warm-white border border-border rounded-lg px-3 py-2">
          Εντοπίστηκαν {cancelledCount} ακυρωμένες κρατήσεις — παραλείπονται αυτόματα και ενημερώνονται αν είχαν εισαχθεί παλαιότερα.
        </p>
      )}

      {tasks.length === 0 ? (
        <div className="p-4 text-center text-xs text-muted border border-border rounded-lg bg-warm-white">
          Δεν υπάρχουν check-out καθαρισμοί για το επιλεγμένο εύρος ημερομηνιών.
        </div>
      ) : (
        <div className="border border-border rounded-lg divide-y divide-border bg-white">
          {tasks.map((task) => {
            const checked = selectedIds.has(task.reservationId);
            const alreadyExists = existingReservationIds.has(task.reservationId);
            const priorityMeta = PRIORITY_TEXT[task.priority];
            const building = getKnownBuilding(task.roomName);

            return (
              <label
                key={task.reservationId}
                className="flex items-start gap-3 p-3 hover:bg-warm-white/70 transition-colors cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggleTask(task.reservationId)}
                  className="mt-0.5 w-4 h-4 accent-teal rounded shrink-0 cursor-pointer"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-xs font-bold text-navy tabular-nums">
                        {formatGreekDate(task.departureDate)}
                      </span>
                      {building && (
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${building.dotClass}`}
                          aria-hidden="true"
                        />
                      )}
                      <span
                        title={task.roomName}
                        className="text-xs font-semibold text-navy break-words"
                      >
                        {building ? building.label : task.roomName}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] font-semibold shrink-0">
                      <span className="text-muted tabular-nums">{task.scheduledTime}</span>
                      <span className={priorityMeta.cls}>{priorityMeta.label}</span>
                      {alreadyExists && (
                        <span className="text-teal-dark">· Υπάρχει ήδη</span>
                      )}
                    </div>
                  </div>
                  {(task.linenRequirements || task.specialNotes) && (
                    <p className="text-[11px] text-muted line-clamp-2">
                      {[task.linenRequirements, task.specialNotes].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
              </label>
            );
          })}
        </div>
      )}
    </section>
  );
}
