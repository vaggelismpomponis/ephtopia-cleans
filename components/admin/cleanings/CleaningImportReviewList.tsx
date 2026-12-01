'use client';

import { CheckCircle2, AlertCircle, Link2 } from 'lucide-react';
import type { CleaningClient, CleaningPriority } from '@/lib/types/cleanings';
import { ALL_CLEANING_HOURS_OPTIONS } from '@/lib/types/cleanings';
import type { ParsedCleaningDraft } from '@/lib/types/cleaningImport';

interface CleaningImportReviewListProps {
  rows: ParsedCleaningDraft[];
  clients: CleaningClient[];
  onToggleRow: (tempId: string) => void;
  onToggleAll: (checked: boolean) => void;
  onUpdateRow: (tempId: string, patch: Partial<ParsedCleaningDraft>) => void;
  onLinkProperty: (tempId: string, clientId: string, propertyId: string) => void;
}

const INPUT_SM =
  'w-full h-8 bg-white border border-border rounded-md px-2.5 text-xs text-navy placeholder:text-muted-light focus:outline-none focus:border-teal transition-colors';

export function CleaningImportReviewList({
  rows,
  clients,
  onToggleRow,
  onToggleAll,
  onUpdateRow,
  onLinkProperty,
}: CleaningImportReviewListProps) {
  const allSelected = rows.length > 0 && rows.every((r) => r.selected);
  const selectedCount = rows.filter((r) => r.selected).length;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 px-1">
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-navy cursor-pointer select-none">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={(e) => onToggleAll(e.target.checked)}
            className="w-4 h-4 rounded border-border accent-teal cursor-pointer"
          />
          <span>
            Επιλογή όλων ({selectedCount} / {rows.length})
          </span>
        </label>
        <span className="text-[11px] text-muted">
          Μπορείτε να επεξεργαστείτε οποιοδήποτε πεδίο πριν την καταχώρηση
        </span>
      </div>

      <div className="space-y-2.5">
        {rows.map((row) => {
          const matchedClient = clients.find((c) => c.id === row.matchedClientId);
          const availableProperties = matchedClient?.properties ?? [];
          const isDirty = row.roomStatus && /dirty|check-?out/i.test(row.roomStatus);
          const isClean = row.roomStatus && /clean|inspected|ok/i.test(row.roomStatus);

          return (
            <div
              key={row.tempId}
              className={`rounded-xl border p-3.5 transition-colors ${
                row.selected
                  ? 'bg-white border-border'
                  : 'bg-warm-white/60 border-border/60 opacity-70'
              }`}
            >
              {/* Top row: checkbox + badges + property link */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="checkbox"
                    checked={row.selected}
                    onChange={() => onToggleRow(row.tempId)}
                    aria-label={`Επιλογή ${row.propertyName}`}
                    className="w-4 h-4 rounded border-border accent-teal cursor-pointer"
                  />

                  {row.roomStatus && (
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                        isDirty
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : isClean
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {row.roomStatus}
                    </span>
                  )}

                  {row.matchedPropertyId ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3" />
                      Αντιστοιχίστηκε
                    </span>
                  ) : row.matchedClientId ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                      <Link2 className="w-3 h-3" />
                      Πελάτης βρέθηκε · Νέο κατάλυμα
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                      <AlertCircle className="w-3 h-3" />
                      Χωρίς αντιστοίχιση
                    </span>
                  )}
                </div>

                {availableProperties.length > 0 && (
                  <select
                    value={row.matchedPropertyId || ''}
                    onChange={(e) => {
                      if (e.target.value && matchedClient) {
                        onLinkProperty(row.tempId, matchedClient.id, e.target.value);
                      }
                    }}
                    className="h-7 bg-warm-white border border-border rounded-md px-2 text-[11px] font-medium text-navy focus:outline-none focus:border-teal max-w-[230px]"
                    aria-label="Σύνδεση με υπάρχον κατάλυμα"
                  >
                    <option value="">Σύνδεση με υπάρχον κατάλυμα...</option>
                    {availableProperties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.address})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Editable fields grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[10px] font-semibold text-muted uppercase tracking-wider mb-1">
                    Κατάλυμα / Δωμάτιο *
                  </label>
                  <input
                    type="text"
                    value={row.propertyName}
                    onChange={(e) => onUpdateRow(row.tempId, { propertyName: e.target.value })}
                    className={`${INPUT_SM} font-semibold`}
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-muted uppercase tracking-wider mb-1">
                    Πελάτης
                  </label>
                  <input
                    type="text"
                    value={row.clientNameHint || ''}
                    onChange={(e) => onUpdateRow(row.tempId, { clientNameHint: e.target.value })}
                    placeholder="Όνομα πελάτη"
                    className={INPUT_SM}
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-muted uppercase tracking-wider mb-1">
                    Διεύθυνση
                  </label>
                  <input
                    type="text"
                    value={row.address}
                    onChange={(e) => onUpdateRow(row.tempId, { address: e.target.value })}
                    placeholder="Οδός & αριθμός (προαιρετικό)"
                    className={INPUT_SM}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-muted uppercase tracking-wider mb-1">
                      Ημερομηνία *
                    </label>
                    <input
                      type="date"
                      value={row.scheduledDate}
                      onChange={(e) => onUpdateRow(row.tempId, { scheduledDate: e.target.value })}
                      className={INPUT_SM}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-muted uppercase tracking-wider mb-1">
                      Ωράριο
                    </label>
                    <input
                      type="text"
                      list="import-hours-presets"
                      value={row.scheduledTime}
                      onChange={(e) => onUpdateRow(row.tempId, { scheduledTime: e.target.value })}
                      className={`${INPUT_SM} tabular-nums`}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-muted uppercase tracking-wider mb-1">
                    Καθαρίστρια
                  </label>
                  <input
                    type="text"
                    value={row.cleanerName || ''}
                    onChange={(e) => onUpdateRow(row.tempId, { cleanerName: e.target.value })}
                    placeholder="Ανάθεση συνεργείου"
                    className={INPUT_SM}
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-muted uppercase tracking-wider mb-1">
                    Προτεραιότητα
                  </label>
                  <select
                    value={row.priority}
                    onChange={(e) =>
                      onUpdateRow(row.tempId, { priority: e.target.value as CleaningPriority })
                    }
                    className={INPUT_SM}
                  >
                    <option value="normal">Κανονική</option>
                    <option value="high">Υψηλή</option>
                    <option value="urgent">Επείγον!</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-semibold text-muted uppercase tracking-wider mb-1">
                    Σημειώσεις / Επόμενο Check-in
                  </label>
                  <input
                    type="text"
                    value={row.specialNotes || ''}
                    onChange={(e) => onUpdateRow(row.tempId, { specialNotes: e.target.value })}
                    placeholder="Σχόλια, ώρα check-in κλπ."
                    className={INPUT_SM}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <datalist id="import-hours-presets">
        {ALL_CLEANING_HOURS_OPTIONS.map((opt) => (
          <option key={opt} value={opt} />
        ))}
      </datalist>
    </div>
  );
}
