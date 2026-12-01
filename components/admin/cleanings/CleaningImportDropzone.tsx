'use client';

import { useRef, useState } from 'react';
import { Upload, FileSpreadsheet, FileText, Loader2, Sparkles } from 'lucide-react';

interface CleaningImportDropzoneProps {
  isParsing: boolean;
  error: string | null;
  onFileSelected: (file: File) => void;
}

const ACCEPTED_EXTENSIONS = '.xlsx,.xls,.xlsm,.ods,.csv,.pdf';

export function CleaningImportDropzone({
  isParsing,
  error,
  onFileSelected,
}: CleaningImportDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    onFileSelected(files[0]);
  };

  return (
    <div className="space-y-4">
      <div
        role="button"
        tabIndex={0}
        onClick={() => !isParsing && inputRef.current?.click()}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !isParsing) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!isParsing) setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(false);
          if (!isParsing) handleFiles(e.dataTransfer.files);
        }}
        className={`relative rounded-xl border-2 border-dashed p-8 sm:p-10 text-center transition-all cursor-pointer select-none ${
          isDragging
            ? 'border-teal bg-teal/5 scale-[1.01]'
            : 'border-border bg-warm-white/60 hover:border-teal/60 hover:bg-warm-white'
        } ${isParsing ? 'opacity-70 pointer-events-none' : ''}`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_EXTENSIONS}
          className="hidden"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = '';
          }}
        />

        <div className="w-12 h-12 rounded-xl bg-teal/10 border border-teal/20 text-teal-dark flex items-center justify-center mx-auto mb-3.5">
          {isParsing ? (
            <Loader2 className="w-6 h-6 animate-spin" />
          ) : (
            <Upload className="w-6 h-6" strokeWidth={1.75} />
          )}
        </div>

        <h3 className="font-heading text-base font-bold text-navy mb-1">
          {isParsing
            ? 'Ανάγνωση και εξαγωγή δεδομένων...'
            : 'Σύρετε & αφήστε εδώ το export αρχείο SabeeApp'}
        </h3>
        <p className="text-xs sm:text-sm text-muted max-w-md mx-auto mb-4">
          ή κάντε κλικ για επιλογή από τον υπολογιστή σας. Αναγνωρίζει αυτόματα στήλες SabeeApp
          και τα αντιστοιχίζει με τα καταλύματα σας.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white border border-border text-navy">
            <FileSpreadsheet className="w-3.5 h-3.5 text-teal-dark" />
            Excel (.xlsx / .xls)
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white border border-border text-navy">
            <FileSpreadsheet className="w-3.5 h-3.5 text-teal-dark" />
            CSV
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white border border-border text-navy">
            <FileText className="w-3.5 h-3.5 text-rose-600" />
            PDF
          </span>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-3.5 py-2.5 rounded-lg text-xs">
          {error}
        </div>
      )}

      <div className="bg-warm-white border border-border rounded-xl p-3.5 text-xs text-muted space-y-1.5">
        <div className="flex items-center gap-1.5 font-semibold text-navy">
          <Sparkles className="w-3.5 h-3.5 text-teal-dark" />
          <span>Τι εξάγεται αυτόματα από το αρχείο</span>
        </div>
        <p className="leading-relaxed">
          Κατάσταση δωματίου (<code className="font-mono text-navy">Room status</code>), κατάλυμα (
          <code className="font-mono text-navy">Room number</code>), ημερομηνία (
          <code className="font-mono text-navy">Date</code>), επόμενο check-in (
          <code className="font-mono text-navy">Info</code>), καθαρίστρια (
          <code className="font-mono text-navy">Assigned housekeeper</code>), σχόλια (
          <code className="font-mono text-navy">Comment</code>), καθώς και το όνομα πελάτη από το όνομα αρχείου.
        </p>
      </div>
    </div>
  );
}
