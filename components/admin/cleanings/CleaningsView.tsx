'use client';

import { useRef, useState } from 'react';
import { Upload, CheckCircle2, X } from 'lucide-react';
import type { CleaningRecord, CleaningCategory, CleaningClient } from '@/lib/types/cleanings';
import { CleaningsHeader } from './CleaningsHeader';
import { CleaningsStats } from './CleaningsStats';
import { CleaningsToolbar } from './CleaningsToolbar';
import { CleaningCard } from './CleaningCard';
import { CleaningsTable } from './CleaningsTable';
import { CleaningsEmptyState } from './CleaningsEmptyState';
import { CleaningsModals } from './CleaningsModals';
import { useCleaningsController } from './useCleaningsController';

interface CleaningsViewProps {
  category: CleaningCategory;
  initialCleanings: CleaningRecord[];
  clients: CleaningClient[];
  openImportOnMount?: boolean;
}

export function CleaningsView({
  category,
  initialCleanings,
  clients,
  openImportOnMount = false,
}: CleaningsViewProps) {
  const ctrl = useCleaningsController(initialCleanings, openImportOnMount, category);
  const [isPageDragActive, setIsPageDragActive] = useState(false);
  const dragDepthRef = useRef(0);

  const openNew = () => {
    ctrl.setCleaningToEdit(null);
    ctrl.setIsCleaningModalOpen(true);
  };

  const openImport = (file?: File | null) => {
    ctrl.setDroppedImportFile(file ?? null);
    ctrl.setIsImportModalOpen(true);
  };

  const handlePrint = (rec: CleaningRecord, e: React.MouseEvent) => {
    e.stopPropagation();
    ctrl.setPrintCleaning(rec);
    ctrl.setIsPrintModalOpen(true);
  };

  const handleEdit = (rec: CleaningRecord, e: React.MouseEvent) => {
    e.stopPropagation();
    ctrl.setCleaningToEdit(rec);
    ctrl.setIsCleaningModalOpen(true);
  };

  const handleDelete = (rec: CleaningRecord, e: React.MouseEvent) => {
    e.stopPropagation();
    ctrl.setCleaningToDelete(rec);
  };

  const handleDragEnter = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files') || ctrl.isImportModalOpen || ctrl.isSabeeCsvModalOpen) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsPageDragActive(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files') || ctrl.isImportModalOpen || ctrl.isSabeeCsvModalOpen) return;
    e.preventDefault();
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files') || ctrl.isImportModalOpen || ctrl.isSabeeCsvModalOpen) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsPageDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files') || ctrl.isImportModalOpen || ctrl.isSabeeCsvModalOpen) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsPageDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      openImport(file);
    }
  };

  return (
    <div
      className="relative w-full max-w-full space-y-5"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {isPageDragActive && (
        <div className="fixed inset-0 z-40 bg-navy/45 backdrop-blur-[2px] flex items-center justify-center p-4 pointer-events-none">
          <div className="bg-white border-2 border-dashed border-teal rounded-2xl px-8 py-10 text-center max-w-md shadow-xl">
            <div className="w-12 h-12 rounded-xl bg-teal/15 text-teal-dark flex items-center justify-center mx-auto mb-3">
              <Upload className="w-6 h-6" strokeWidth={1.75} />
            </div>
            <h3 className="font-heading text-lg font-bold text-navy mb-1">
              Αφήστε το αρχείο SabeeApp εδώ
            </h3>
            <p className="text-xs sm:text-sm text-muted">
              Excel (.xlsx / .xls), CSV ή PDF για αυτόματη εξαγωγή και δημιουργία καθαρισμών
            </p>
          </div>
        </div>
      )}

      <CleaningsHeader
        category={category}
        onOpenNewModal={openNew}
        onOpenImportModal={() => ctrl.setIsSabeeCsvModalOpen(true)}
        onOpenPrintDaily={() => {
          ctrl.setPrintCleaning(ctrl.filteredCleanings[0] || null);
          ctrl.setIsPrintModalOpen(true);
        }}
      />

      {ctrl.importSuccessCount !== null && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-2.5 rounded-xl text-xs sm:text-sm flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Δημιουργήθηκαν επιτυχώς {ctrl.importSuccessCount}{' '}
              {ctrl.importSuccessCount === 1 ? 'νέος καθαρισμός' : 'νέοι καθαρισμοί'} από το αρχείο!
            </span>
          </div>
          <button
            type="button"
            onClick={() => ctrl.setImportSuccessCount(null)}
            aria-label="Απόκρυψη"
            className="p-1 text-emerald-700 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <CleaningsStats
        stats={ctrl.stats}
        dateFilter={ctrl.dateFilter}
        onDateFilterChange={ctrl.setDateFilter}
        statusFilter={ctrl.statusFilter}
        onStatusFilterChange={ctrl.setStatusFilter}
      />

      <CleaningsToolbar
        searchQuery={ctrl.searchQuery}
        onSearchChange={ctrl.setSearchQuery}
        dateFilter={ctrl.dateFilter}
        onDateFilterChange={ctrl.setDateFilter}
        customDate={ctrl.customDate}
        onCustomDateChange={ctrl.setCustomDate}
        statusFilter={ctrl.statusFilter}
        onStatusFilterChange={ctrl.setStatusFilter}
        buildingFilter={ctrl.buildingFilter}
        onBuildingFilterChange={ctrl.setBuildingFilter}
        buildingCounts={ctrl.buildingCounts}
        viewMode={ctrl.viewMode}
        onViewModeChange={ctrl.setViewMode}
        totalFiltered={ctrl.filteredCleanings.length}
        onResetFilters={ctrl.resetFilters}
        hasActiveFilters={ctrl.hasActiveFilters}
      />

      {ctrl.filteredCleanings.length === 0 ? (
        <CleaningsEmptyState
          category={category}
          hasActiveFilters={ctrl.hasActiveFilters}
          onResetFilters={ctrl.resetFilters}
          onOpenNewModal={openNew}
          onOpenImportModal={() => openImport(null)}
        />
      ) : ctrl.viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {ctrl.filteredCleanings.map((c, idx) => (
            <CleaningCard
              key={c.id}
              cleaning={c}
              index={idx + 1}
              isCopied={ctrl.copiedCodeId === c.id}
              onCopyCode={ctrl.handleCopyCode}
              onSelect={ctrl.setDetailCleaning}
              onStatusChange={ctrl.handleQuickStatusChange}
              onPrint={handlePrint}
              onEdit={handleEdit}
              onDelete={handleDelete}
            />
          ))}
        </div>
      ) : (
        <CleaningsTable
          cleanings={ctrl.filteredCleanings}
          copiedCodeId={ctrl.copiedCodeId}
          onCopyCode={ctrl.handleCopyCode}
          onSelect={ctrl.setDetailCleaning}
          onStatusChange={ctrl.handleQuickStatusChange}
          onPrint={handlePrint}
          onEdit={handleEdit}
          onDelete={handleDelete}
        />
      )}

      <CleaningsModals
        category={category}
        clients={clients}
        allCleanings={ctrl.allCleanings}
        filteredCleanings={ctrl.filteredCleanings}
        selectedDate={ctrl.selectedDate}
        isCleaningModalOpen={ctrl.isCleaningModalOpen}
        onCloseCleaningModal={() => ctrl.setIsCleaningModalOpen(false)}
        onCleaningSaved={ctrl.onCleaningSaved}
        isImportModalOpen={ctrl.isImportModalOpen}
        onCloseImportModal={() => {
          ctrl.setIsImportModalOpen(false);
          ctrl.setDroppedImportFile(null);
        }}
        onCleaningsImported={(created) => ctrl.onCleaningsImported(created, category)}
        droppedImportFile={ctrl.droppedImportFile}
        cleaningToEdit={ctrl.cleaningToEdit}
        detailCleaning={ctrl.detailCleaning}
        onCloseDetailModal={() => ctrl.setDetailCleaning(null)}
        onEditFromDetail={(rec) => {
          ctrl.setDetailCleaning(null);
          ctrl.setCleaningToEdit(rec);
          ctrl.setIsCleaningModalOpen(true);
        }}
        onPrintFromDetail={(rec) => {
          ctrl.setDetailCleaning(null);
          ctrl.setPrintCleaning(rec);
          ctrl.setIsPrintModalOpen(true);
        }}
        onDeleted={ctrl.onDeleted}
        onStatusChanged={ctrl.handleStatusChanged}
        isPrintModalOpen={ctrl.isPrintModalOpen}
        onClosePrintModal={() => ctrl.setIsPrintModalOpen(false)}
        printCleaning={ctrl.printCleaning}
        isSabeeCsvModalOpen={ctrl.isSabeeCsvModalOpen}
        onCloseSabeeCsvModal={() => ctrl.setIsSabeeCsvModalOpen(false)}
        onBatchImported={ctrl.onBatchImported}
        cleaningToDelete={ctrl.cleaningToDelete}
        isDeletingCleaning={ctrl.isDeletingCleaning}
        onConfirmDelete={ctrl.handleConfirmDelete}
        onCancelDelete={() => ctrl.setCleaningToDelete(null)}
      />
    </div>
  );
}
