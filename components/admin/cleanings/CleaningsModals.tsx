'use client';

import type {
  CleaningRecord,
  CleaningCategory,
  CleaningClient,
  CleaningStatus,
  SabeeImportResult,
} from '@/lib/types/cleanings';
import { ConfirmModal } from '@/components/admin/ConfirmModal';
import { CleaningModal } from './CleaningModal';
import { CleaningImportModal } from './CleaningImportModal';
import { CleaningDetailModal } from './CleaningDetailModal';
import { PrintSlipModal } from './PrintSlipModal';
import { SabeeAppImportModal } from './SabeeAppImportModal';

interface CleaningsModalsProps {
  category: CleaningCategory;
  clients: CleaningClient[];
  allCleanings?: CleaningRecord[];
  filteredCleanings: CleaningRecord[];
  selectedDate: string;
  isCleaningModalOpen: boolean;
  onCloseCleaningModal: () => void;
  onCleaningSaved: (saved: CleaningRecord) => void;
  isImportModalOpen: boolean;
  onCloseImportModal: () => void;
  onCleaningsImported: (created: CleaningRecord[]) => void;
  droppedImportFile: File | null;
  cleaningToEdit: CleaningRecord | null;
  detailCleaning: CleaningRecord | null;
  onCloseDetailModal: () => void;
  onEditFromDetail: (rec: CleaningRecord) => void;
  onPrintFromDetail: (rec: CleaningRecord) => void;
  onDeleted: (id: string) => void;
  onStatusChanged: (id: string, status: CleaningStatus) => void;
  isPrintModalOpen: boolean;
  onClosePrintModal: () => void;
  printCleaning: CleaningRecord | null;
  isSabeeCsvModalOpen?: boolean;
  onCloseSabeeCsvModal?: () => void;
  onBatchImported?: (result: SabeeImportResult) => void;
  cleaningToDelete: CleaningRecord | null;
  isDeletingCleaning: boolean;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
}

export function CleaningsModals({
  category,
  clients,
  allCleanings,
  filteredCleanings,
  selectedDate,
  isCleaningModalOpen,
  onCloseCleaningModal,
  onCleaningSaved,
  isImportModalOpen,
  onCloseImportModal,
  onCleaningsImported,
  droppedImportFile,
  cleaningToEdit,
  detailCleaning,
  onCloseDetailModal,
  onEditFromDetail,
  onPrintFromDetail,
  onDeleted,
  onStatusChanged,
  isPrintModalOpen,
  onClosePrintModal,
  printCleaning,
  isSabeeCsvModalOpen = false,
  onCloseSabeeCsvModal,
  onBatchImported,
  cleaningToDelete,
  isDeletingCleaning,
  onConfirmDelete,
  onCancelDelete,
}: CleaningsModalsProps) {
  return (
    <>
      <CleaningModal
        isOpen={isCleaningModalOpen}
        onClose={onCloseCleaningModal}
        onSaved={onCleaningSaved}
        cleaningToEdit={cleaningToEdit}
        defaultCategory={category}
        clients={clients}
      />

      {isImportModalOpen && (
        <CleaningImportModal
          isOpen={isImportModalOpen}
          onClose={onCloseImportModal}
          onImported={onCleaningsImported}
          defaultCategory={category}
          clients={clients}
          initialFile={droppedImportFile}
        />
      )}

      <CleaningDetailModal
        isOpen={!!detailCleaning}
        onClose={onCloseDetailModal}
        cleaning={detailCleaning}
        onEdit={onEditFromDetail}
        onPrint={onPrintFromDetail}
        onDeleted={onDeleted}
        onStatusChanged={onStatusChanged}
      />

      <PrintSlipModal
        isOpen={isPrintModalOpen}
        onClose={onClosePrintModal}
        cleaning={printCleaning}
        dailyCleanings={filteredCleanings}
        selectedDate={selectedDate}
        category={category}
      />

      {onCloseSabeeCsvModal && onBatchImported && (
        <SabeeAppImportModal
          isOpen={isSabeeCsvModalOpen}
          onClose={onCloseSabeeCsvModal}
          category={category}
          clients={clients}
          existingCleanings={allCleanings ?? filteredCleanings}
          onImported={onBatchImported}
        />
      )}

      <ConfirmModal
        open={!!cleaningToDelete}
        title="Διαγραφή Καθαρισμού"
        description={`Είστε σίγουροι ότι θέλετε να διαγράψετε οριστικά τον προγραμματισμένο καθαρισμό για το κατάλυμα "${cleaningToDelete?.property_name}"; Η ενέργεια αυτή δεν μπορεί να αναιρεθεί.`}
        confirmLabel="Διαγραφή Καθαρισμού"
        cancelLabel="Ακύρωση"
        isLoading={isDeletingCleaning}
        onConfirm={onConfirmDelete}
        onCancel={onCancelDelete}
        variant="danger"
      />
    </>
  );
}

