'use client';

import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, AlertTriangle, Loader2, CheckCircle2 } from 'lucide-react';
import type {
  CleaningCategory,
  CleaningClient,
  CleaningRecord,
  SabeeImportResult,
} from '@/lib/types/cleanings';
import { SabeeAppImportControls } from './SabeeAppImportControls';
import { SabeeAppRoomMapper } from './SabeeAppRoomMapper';
import { SabeeAppPreviewList } from './SabeeAppPreviewList';
import { useSabeeImportModalState } from './useSabeeImportModalState';

interface SabeeAppImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  category: CleaningCategory;
  clients: CleaningClient[];
  existingCleanings: CleaningRecord[];
  onImported: (result: SabeeImportResult) => void;
}

export function SabeeAppImportModal({
  isOpen,
  onClose,
  category,
  clients,
  existingCleanings,
  onImported,
}: SabeeAppImportModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const s = useSabeeImportModalState({
    isOpen,
    onClose,
    dialogRef,
    category,
    clients,
    existingCleanings,
    onImported,
  });

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[99999] flex items-center justify-center p-2 sm:p-4 bg-navy/50"
      onClick={(e) => {
        if (e.target === e.currentTarget && !s.loading) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sabeeapp-import-title"
        tabIndex={-1}
        className="bg-white rounded-xl border border-border w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden focus:outline-none"
      >
        <header className="px-5 py-3.5 border-b border-border flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 id="sabeeapp-import-title" className="font-heading text-base font-bold text-navy">
              Εισαγωγή Κρατήσεων SabeeApp (CSV)
            </h2>
            <p className="text-xs text-muted">Αυτόματος υπολογισμός check-out καθαρισμών & same-day turnovers</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={s.loading}
            aria-label="Κλείσιμο"
            className="p-1.5 text-muted hover:text-navy hover:bg-warm-white rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </header>

        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          <SabeeAppImportControls
            clients={clients}
            clientId={s.clientId}
            hasSelectedClient={!!s.selectedClient}
            manualClientName={s.manualClientName}
            fileName={s.fileName}
            onClientChange={s.handleClientChange}
            onManualClientNameChange={s.setManualClientName}
            onFileSelect={(file) => void s.handleFileChange(file)}
          />

          {s.parsed && !s.parsed.ok && (
            <div className="flex items-center gap-2 p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{s.parsed.error}</span>
            </div>
          )}
          {s.submitError && (
            <div className="flex items-center gap-2 p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{s.submitError}</span>
            </div>
          )}
          {s.successMsg && (
            <div className="flex items-center gap-2 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Εισαγωγή ολοκληρώθηκε: {s.successMsg}</span>
            </div>
          )}

          {s.parsed?.ok && (
            <>
              <SabeeAppRoomMapper
                rooms={s.parsed.rooms}
                properties={s.selectedClient?.properties ?? []}
                mappings={s.mappings}
                onChangeMapping={(room, val) => s.setMappings((prev) => ({ ...prev, [room]: val }))}
              />
              <SabeeAppPreviewList
                tasks={s.visibleTasks}
                selectedIds={s.selectedIds}
                existingReservationIds={s.existingResIds}
                dateScope={s.dateScope}
                onDateScopeChange={s.setDateScope}
                onToggleTask={(id) =>
                  s.setSelectedIds((prev) => {
                    const next = new Set(prev);
                    if (next.has(id)) next.delete(id);
                    else next.add(id);
                    return next;
                  })
                }
                onToggleAllVisible={(ids, checked) =>
                  s.setSelectedIds((prev) => {
                    const next = new Set(prev);
                    ids.forEach((id) => (checked ? next.add(id) : next.delete(id)));
                    return next;
                  })
                }
                cancelledCount={s.parsed.cancelledCount}
                upcomingCount={s.upcomingTasks.length}
                allCount={s.allTasks.length}
              />
            </>
          )}
        </div>

        <footer className="px-5 py-3.5 border-t border-border flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 shrink-0 bg-white">
          <button
            type="button"
            onClick={onClose}
            disabled={s.loading}
            className="w-full sm:w-auto px-4 py-2 rounded-lg border border-border text-navy hover:bg-warm-white font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
          >
            Κλείσιμο
          </button>
          <button
            type="button"
            disabled={s.loading || !s.parsed?.ok || s.selectedVisibleCount === 0}
            onClick={() => void s.handleImport()}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-10 bg-teal hover:bg-teal-dark text-white font-semibold px-5 py-2 rounded-lg text-xs sm:text-sm transition-colors disabled:opacity-50 cursor-pointer"
          >
            {s.loading && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Εισαγωγή Επιλεγμένων ({s.selectedVisibleCount})</span>
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
}
