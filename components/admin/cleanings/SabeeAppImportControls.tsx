'use client';

import { Upload } from 'lucide-react';
import type { CleaningClient } from '@/lib/types/cleanings';

interface SabeeAppImportControlsProps {
  clients: CleaningClient[];
  clientId: string;
  hasSelectedClient: boolean;
  manualClientName: string;
  fileName: string;
  onClientChange: (id: string) => void;
  onManualClientNameChange: (name: string) => void;
  onFileSelect: (file: File | undefined) => void;
}

export function SabeeAppImportControls({
  clients,
  clientId,
  hasSelectedClient,
  manualClientName,
  fileName,
  onClientChange,
  onManualClientNameChange,
  onFileSelect,
}: SabeeAppImportControlsProps) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <label htmlFor="sabee-client-select" className="block text-xs font-semibold text-navy">
            Πελάτης / Διαχειριστής
          </label>
          <select
            id="sabee-client-select"
            value={clientId}
            onChange={(e) => onClientChange(e.target.value)}
            className="w-full min-h-10 px-3 py-2 bg-white border border-border rounded-lg text-xs sm:text-sm text-navy focus:outline-none focus:border-teal"
          >
            <option value="">Νέος / Ελεύθερος πελάτης</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.properties?.length || 0} καταλύματα)
              </option>
            ))}
          </select>
        </div>

        {!hasSelectedClient && (
          <div className="space-y-1.5">
            <label htmlFor="sabee-client-name" className="block text-xs font-semibold text-navy">
              Όνομα Πελάτη
            </label>
            <input
              id="sabee-client-name"
              type="text"
              value={manualClientName}
              onChange={(e) => onManualClientNameChange(e.target.value)}
              placeholder="π.χ. Unspoiled Athens Urban Habitat"
              className="w-full min-h-10 px-3 py-2 bg-white border border-border rounded-lg text-xs sm:text-sm text-navy placeholder:text-muted-light focus:outline-none focus:border-teal"
            />
          </div>
        )}
      </div>

      <label className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 border border-dashed border-border hover:border-teal rounded-lg bg-warm-white cursor-pointer transition-colors">
        <div className="flex items-start gap-2.5 min-w-0">
          <Upload className="w-4 h-4 text-teal-dark shrink-0 mt-0.5" strokeWidth={1.75} />
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-semibold text-navy truncate">
              {fileName || 'Επιλέξτε αρχείο Booking List (.csv) από SabeeApp'}
            </p>
            <p className="text-[11px] text-muted">
              Εξαγωγή σε CSV (όχι PDF) ώστε να περιλαμβάνονται οι ημερομηνίες Arrival/Departure
            </p>
          </div>
        </div>
        <span className="px-3 py-1.5 bg-white border border-border rounded-md text-xs font-semibold text-navy shrink-0">
          Αναζήτηση αρχείου
        </span>
        <input
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.currentTarget.value = '';
            onFileSelect(file);
          }}
        />
      </label>
    </div>
  );
}
