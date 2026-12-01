'use client';

import { useEffect, useRef, useState } from 'react';
import { X, AlertTriangle, Loader2, Upload, FileSpreadsheet, RotateCcw } from 'lucide-react';
import type { CleaningCategory, CleaningClient, CleaningRecord } from '@/lib/types/cleanings';
import { ALL_CLEANING_HOURS_OPTIONS } from '@/lib/types/cleanings';
import type { ParsedCleaningDraft, ParsedCleaningImportResult } from '@/lib/types/cleaningImport';
import { saveCleaningsBatch } from '@/app/actions/cleanings';
import { CustomSelect } from './CustomSelect';
import { CleaningImportDropzone } from './CleaningImportDropzone';
import { CleaningImportReviewList } from './CleaningImportReviewList';

interface CleaningImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: (created: CleaningRecord[]) => void;
  defaultCategory: CleaningCategory;
  clients: CleaningClient[];
  initialFile?: File | null;
}

export function CleaningImportModal({
  isOpen,
  onClose,
  onImported,
  defaultCategory,
  clients,
  initialFile,
}: CleaningImportModalProps) {
  const [category, setCategory] = useState<CleaningCategory>(defaultCategory);
  const [isParsing, setIsParsing] = useState(Boolean(initialFile));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsedResult, setParsedResult] = useState<ParsedCleaningImportResult | null>(null);
  const [rows, setRows] = useState<ParsedCleaningDraft[]>([]);
  const [bulkClientId, setBulkClientId] = useState('');
  const [bulkTime, setBulkTime] = useState('11:00 - 14:00');
  const [saveNewProperties, setSaveNewProperties] = useState(false);
  const lastInitialFileRef = useRef<File | null>(null);

  const applyParsedPayload = (result: ParsedCleaningImportResult) => {
    setParsedResult(result);
    setRows(result.rows);
    const autoMatchedClientIds = new Set(
      result.rows.map((r) => r.matchedClientId).filter((id): id is string => Boolean(id))
    );
    setBulkClientId(autoMatchedClientIds.size === 1 ? Array.from(autoMatchedClientIds)[0] : '');
  };

  const parseFile = async (file: File) => {
    setError(null);
    setIsParsing(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('category', category);

      const response = await fetch('/api/admin/cleanings/parse-import', {
        method: 'POST',
        body: formData,
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || 'Αποτυχία ανάγνωσης αρχείου.');
      }

      applyParsedPayload(payload as ParsedCleaningImportResult);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Σφάλμα κατά την ανάλυση του αρχείου.');
    } finally {
      setIsParsing(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !initialFile || lastInitialFileRef.current === initialFile) return;
    lastInitialFileRef.current = initialFile;

    let cancelled = false;
    const formData = new FormData();
    formData.append('file', initialFile);
    formData.append('category', defaultCategory);

    fetch('/api/admin/cleanings/parse-import', {
      method: 'POST',
      body: formData,
    })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload?.error || 'Αποτυχία ανάγνωσης αρχείου.');
        }
        return payload as ParsedCleaningImportResult;
      })
      .then((result) => {
        if (!cancelled) applyParsedPayload(result);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Σφάλμα κατά την ανάλυση του αρχείου.');
        }
      })
      .finally(() => {
        if (!cancelled) setIsParsing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, initialFile, defaultCategory]);

  if (!isOpen) return null;

  const categoryClients = clients.filter((c) => c.category === category);
  const selectedRows = rows.filter((r) => r.selected);

  const handleApplyBulkClient = (clientId: string) => {
    setBulkClientId(clientId);
    const selectedClient = clients.find((c) => c.id === clientId);
    if (!selectedClient) return;

    setRows((prev) =>
      prev.map((row) => {
        const matchedProp = selectedClient.properties?.find(
          (p) => p.name.trim().toLowerCase() === row.propertyName.trim().toLowerCase()
        );
        if (matchedProp) {
          return {
            ...row,
            matchedClientId: selectedClient.id,
            matchedPropertyId: matchedProp.id,
            matchConfidence: 'exact',
            clientNameHint: selectedClient.name,
            clientPhone: selectedClient.phone,
            address: row.address || matchedProp.address,
            area: row.area || matchedProp.area,
            floor: row.floor || matchedProp.floor,
            accessCode: row.accessCode || matchedProp.access_code,
            entryInstructions: row.entryInstructions || matchedProp.entry_instructions,
            cleaningInstructions: row.cleaningInstructions || matchedProp.cleaning_instructions,
          };
        }
        return {
          ...row,
          matchedClientId: selectedClient.id,
          matchedPropertyId: null,
          matchConfidence: 'client_only',
          clientNameHint: selectedClient.name,
          clientPhone: selectedClient.phone,
        };
      })
    );
  };

  const handleApplyBulkTime = (newTime: string) => {
    setBulkTime(newTime);
    setRows((prev) => prev.map((r) => ({ ...r, scheduledTime: newTime })));
  };

  const handleToggleRow = (tempId: string) => {
    setRows((prev) => prev.map((r) => (r.tempId === tempId ? { ...r, selected: !r.selected } : r)));
  };

  const handleToggleAll = (checked: boolean) => {
    setRows((prev) => prev.map((r) => ({ ...r, selected: checked })));
  };

  const handleUpdateRow = (tempId: string, patch: Partial<ParsedCleaningDraft>) => {
    setRows((prev) => prev.map((r) => (r.tempId === tempId ? { ...r, ...patch } : r)));
  };

  const handleLinkProperty = (tempId: string, clientId: string, propertyId: string) => {
    const client = clients.find((c) => c.id === clientId);
    const prop = client?.properties?.find((p) => p.id === propertyId);
    if (!client || !prop) return;

    handleUpdateRow(tempId, {
      matchedClientId: client.id,
      matchedPropertyId: prop.id,
      matchConfidence: 'exact',
      propertyName: prop.name,
      clientNameHint: client.name,
      clientPhone: client.phone,
      address: prop.address,
      area: prop.area || '',
      floor: prop.floor || '',
      accessCode: prop.access_code || '',
      entryInstructions: prop.entry_instructions || '',
      cleaningInstructions: prop.cleaning_instructions || '',
    });
  };

  const handleConfirmImport = async () => {
    if (selectedRows.length === 0) {
      setError('Επιλέξτε τουλάχιστον έναν καθαρισμό για καταχώρηση.');
      return;
    }

    setError(null);
    setIsSaving(true);
    try {
      const result = await saveCleaningsBatch(
        selectedRows.map((row) => ({
          category,
          client_id: row.matchedClientId || null,
          property_id: row.matchedPropertyId || null,
          client_name: row.clientNameHint || parsedResult?.clientNameHint || 'Πελάτης SabeeApp',
          client_phone: row.clientPhone,
          property_name: row.propertyName,
          address: row.address,
          area: row.area,
          floor: row.floor,
          access_code: row.accessCode,
          entry_instructions: row.entryInstructions,
          cleaning_instructions: row.cleaningInstructions,
          scheduled_date: row.scheduledDate,
          scheduled_time: row.scheduledTime,
          priority: row.priority,
          cleaner_name: row.cleanerName,
          linen_requirements: row.linenRequirements,
          special_notes: row.specialNotes,
          price: row.price ?? null,
          savePropertyToClient: saveNewProperties,
        }))
      );

      if (!result.success || !result.data) {
        setError(result.error || 'Αποτυχία καταχώρησης καθαρισμών.');
        return;
      }

      onImported(result.data);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Απροσδόκητο σφάλμα κατά την αποθήκευση.');
    } finally {
      setIsSaving(false);
    }
  };

  const formatLabel =
    parsedResult?.detectedFormat === 'sabeeapp_housekeeping'
      ? 'SabeeApp Housekeeping'
      : parsedResult?.fileType === 'pdf'
        ? 'Αρχείο PDF'
        : 'Πίνακας Excel / CSV';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-navy/40 overflow-y-auto">
      <div className="bg-white rounded-xl border border-border w-full max-w-5xl overflow-hidden my-auto flex flex-col max-h-[92dvh]">
        <header className="px-5 py-3.5 border-b border-border flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-teal/10 text-teal-dark flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-heading text-base font-bold text-navy truncate">
                Εισαγωγή Καθαρισμών από Αρχείο (SabeeApp)
              </h2>
              {parsedResult && (
                <p className="text-[11px] text-muted truncate">
                  {parsedResult.fileName} · {formatLabel} · {rows.length} γραμμές
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Κλείσιμο"
            className="p-1.5 text-muted hover:text-navy hover:bg-warm-white rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </header>

        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {!parsedResult ? (
            <CleaningImportDropzone
              isParsing={isParsing}
              error={error}
              onFileSelected={(file) => void parseFile(file)}
            />
          ) : (
            <>
              {error && (
                <div className="bg-rose-50 border border-rose-200 text-rose-700 px-3.5 py-2.5 rounded-lg text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {parsedResult.warnings.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 text-amber-900 px-3.5 py-2.5 rounded-lg text-xs space-y-1">
                  {parsedResult.warnings.map((w, idx) => (
                    <div key={idx} className="flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-700" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Bulk configuration bar */}
              <div className="bg-warm-white border border-border rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex p-0.5 bg-white border border-border rounded-lg text-xs font-semibold">
                    {(['airbnb', 'hotel'] as const).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          setCategory(cat);
                          setBulkClientId('');
                        }}
                        className={`px-3 py-1 rounded-md transition-colors cursor-pointer ${
                          category === cat
                            ? 'bg-navy text-white'
                            : 'text-muted hover:text-navy'
                        }`}
                      >
                        {cat === 'airbnb' ? 'Airbnb' : 'Ξενοδοχείο'}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setParsedResult(null);
                      setRows([]);
                      setError(null);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy hover:text-teal-dark cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Αλλαγή αρχείου</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div className="md:col-span-6">
                    <label className="block text-[11px] font-semibold text-navy mb-1">
                      Εφαρμογή Πελάτη σε όλες τις γραμμές
                    </label>
                    <CustomSelect
                      value={bulkClientId}
                      onChange={handleApplyBulkClient}
                      searchable
                      size="sm"
                      searchPlaceholder="Αναζήτηση πελάτη..."
                      placeholder="Αυτόματη / Χειροκίνητη αντιστοίχιση"
                      options={[
                        { value: '', label: 'Χωρίς μαζική αλλαγή' },
                        ...categoryClients.map((c) => ({
                          value: c.id,
                          label: c.name,
                          description: c.phone || undefined,
                          badge: `${c.properties?.length || 0} ακίνητα`,
                        })),
                      ]}
                    />
                  </div>

                  <div className="md:col-span-3">
                    <label className="block text-[11px] font-semibold text-navy mb-1">
                      Προεπιλεγμένο Ωράριο
                    </label>
                    <select
                      value={bulkTime}
                      onChange={(e) => handleApplyBulkTime(e.target.value)}
                      className="w-full h-9 bg-white border border-border rounded-lg px-2.5 text-xs text-navy focus:outline-none focus:border-teal"
                    >
                      {ALL_CLEANING_HOURS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-3 flex items-center h-9">
                    <label className="inline-flex items-center gap-2 text-xs text-navy cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={saveNewProperties}
                        onChange={(e) => setSaveNewProperties(e.target.checked)}
                        className="w-4 h-4 rounded border-border accent-teal cursor-pointer"
                      />
                      <span>Αποθήκευση νέων καταλυμάτων</span>
                    </label>
                  </div>
                </div>
              </div>

              {rows.length === 0 ? (
                <div className="text-center py-8 text-xs sm:text-sm text-muted border border-border rounded-xl">
                  Δεν βρέθηκαν γραμμές καθαρισμού στο αρχείο. Δοκιμάστε άλλο export από το SabeeApp.
                </div>
              ) : (
                <CleaningImportReviewList
                  rows={rows}
                  clients={clients}
                  onToggleRow={handleToggleRow}
                  onToggleAll={handleToggleAll}
                  onUpdateRow={handleUpdateRow}
                  onLinkProperty={handleLinkProperty}
                />
              )}
            </>
          )}
        </div>

        <footer className="px-5 py-3.5 border-t border-border flex flex-wrap items-center justify-between gap-3 shrink-0 bg-white">
          <div className="text-xs text-muted">
            {parsedResult
              ? `Επιλεγμένοι καθαρισμοί: ${selectedRows.length} από ${rows.length}`
              : 'Υποστηρίζονται .xlsx, .xls, .csv και .pdf'}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving || isParsing}
              className="px-4 py-2 rounded-lg border border-border text-navy hover:bg-warm-white font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
            >
              Ακύρωση
            </button>
            {parsedResult && (
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={isSaving || selectedRows.length === 0}
                className="inline-flex items-center gap-1.5 min-h-9 bg-teal hover:bg-teal-dark text-white font-semibold px-5 py-2 rounded-lg text-xs sm:text-sm transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Upload className="w-4 h-4" />
                )}
                <span>
                  Δημιουργία {selectedRows.length}{' '}
                  {selectedRows.length === 1 ? 'Καθαρισμού' : 'Καθαρισμών'}
                </span>
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
