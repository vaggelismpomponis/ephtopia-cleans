'use client';

import { useEffect, useMemo, useState, type RefObject } from 'react';
import type {
  CleaningCategory,
  CleaningClient,
  CleaningRecord,
  SabeeImportItem,
  SabeeImportResult,
} from '@/lib/types/cleanings';
import {
  parseSabeeAppBookingsCsv,
  type ParsedSabeeCleaningTask,
  type SabeeParseResult,
} from '@/lib/sabeeapp/parseBookingsCsv';
import { importSabeeAppCleanings } from '@/app/actions/cleanings';
import { getKnownBuilding } from '@/lib/cleanings/buildingLabels';
import type { RoomMappingValue } from './SabeeAppRoomMapper';

function buildInitialMappings(
  rooms: string[],
  client: CleaningClient | undefined
): Record<string, RoomMappingValue> {
  const properties = client?.properties ?? [];
  const result: Record<string, RoomMappingValue> = {};
  for (const room of rooms) {
    const normRoom = room.trim().toLowerCase();
    const matched = properties.find((p) => {
      const normProp = p.name.trim().toLowerCase();
      return normProp === normRoom || normProp.includes(normRoom) || normRoom.includes(normProp);
    });
    result[room] = { propertyId: matched?.id ?? null, manualAddress: room };
  }
  return result;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  );
}

async function decodeCsvFile(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const utf8 = new TextDecoder('utf-8').decode(buffer);
  if (!utf8.includes('\uFFFD')) {
    return utf8;
  }
  try {
    return new TextDecoder('windows-1253').decode(buffer);
  } catch {
    return utf8;
  }
}

export function useSabeeImportModalState({
  isOpen,
  onClose,
  dialogRef,
  category,
  clients,
  existingCleanings,
  onImported,
}: {
  isOpen: boolean;
  onClose: () => void;
  dialogRef: RefObject<HTMLDivElement | null>;
  category: CleaningCategory;
  clients: CleaningClient[];
  existingCleanings: CleaningRecord[];
  onImported: (result: SabeeImportResult) => void;
}) {
  const [clientId, setClientId] = useState('');
  const [manualClientName, setManualClientName] = useState('');
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState<SabeeParseResult | null>(null);
  const [mappings, setMappings] = useState<Record<string, RoomMappingValue>>({});
  const [dateScope, setDateScope] = useState<'upcoming' | 'all'>('upcoming');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const todayAthens = useMemo(
    () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Athens' }),
    []
  );

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === clientId),
    [clients, clientId]
  );

  const existingResIds = useMemo(() => {
    const ids = new Set<string>();
    if (!parsed || !parsed.ok) return ids;
    for (const task of parsed.tasks) {
      const tag = `[SabeeApp #${task.reservationId}]`;
      const exists = existingCleanings.some(
        (c) =>
          c.special_notes?.includes(tag) ||
          (c.status !== 'cancelled' &&
            c.scheduled_date === task.departureDate &&
            c.property_name.trim().toLowerCase() === task.roomName.trim().toLowerCase())
      );
      if (exists) ids.add(task.reservationId);
    }
    return ids;
  }, [parsed, existingCleanings]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    const prevActive = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';

    const focusTimer = setTimeout(() => {
      const el = dialogRef.current;
      if (!el) return;
      const focusables = getFocusableElements(el);
      (focusables[0] ?? el).focus();
    }, 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const focusables = getFocusableElements(dialogRef.current);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      prevActive?.focus();
    };
  }, [isOpen, loading, onClose, dialogRef]);

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setSubmitError('');
    setSuccessMsg('');
    setFileName(file.name);
    const text = await decodeCsvFile(file);
    const res = parseSabeeAppBookingsCsv(text, file.name);
    setParsed(res);
    if (res.ok) {
      let resolvedClient = selectedClient;
      if (!clientId && res.suggestedClientName) {
        const normSuggested = res.suggestedClientName.trim().toLowerCase();
        const matchedClient = clients.find((c) => c.name.trim().toLowerCase() === normSuggested);
        if (matchedClient) {
          setClientId(matchedClient.id);
          resolvedClient = matchedClient;
        } else if (!manualClientName.trim()) {
          setManualClientName(res.suggestedClientName);
        }
      }
      setMappings(buildInitialMappings(res.rooms, resolvedClient));
      const initialSelected = new Set(
        res.tasks
          .filter((t) => {
            const tag = `[SabeeApp #${t.reservationId}]`;
            const exists = existingCleanings.some((c) => c.special_notes?.includes(tag));
            return t.departureDate >= todayAthens && !exists;
          })
          .map((t) => t.reservationId)
      );
      setSelectedIds(initialSelected);
    }
  };

  const handleClientChange = (nextId: string) => {
    setClientId(nextId);
    const nextClient = clients.find((c) => c.id === nextId);
    if (parsed?.ok) {
      setMappings(buildInitialMappings(parsed.rooms, nextClient));
    }
  };

  const allTasks: ParsedSabeeCleaningTask[] = parsed?.ok ? parsed.tasks : [];
  const upcomingTasks = allTasks.filter((t) => t.departureDate >= todayAthens);
  const visibleTasks = dateScope === 'upcoming' ? upcomingTasks : allTasks;
  const selectedVisibleCount = visibleTasks.filter((t) => selectedIds.has(t.reservationId)).length;

  const handleImport = async () => {
    if (!parsed?.ok) return;
    const effectiveClientName = selectedClient?.name ?? manualClientName.trim();
    if (!effectiveClientName) {
      setSubmitError('Επιλέξτε πελάτη ή εισάγετε όνομα πελάτη.');
      return;
    }

    const chosen = visibleTasks.filter((t) => selectedIds.has(t.reservationId));
    if (chosen.length === 0) {
      setSubmitError('Επιλέξτε τουλάχιστον έναν καθαρισμό για εισαγωγή.');
      return;
    }

    const items: SabeeImportItem[] = chosen.map((task) => {
      const mapping = mappings[task.roomName];
      const prop = selectedClient?.properties?.find((p) => p.id === mapping?.propertyId);
      const building = getKnownBuilding(prop?.name ?? task.roomName, prop?.address);
      const manualAddr = mapping?.manualAddress?.trim();
      return {
        reservation_id: task.reservationId,
        reservation_code: task.reservationCode,
        room_name: task.roomName,
        property_id: prop?.id ?? null,
        property_name: prop?.name ?? task.roomName,
        address:
          prop?.address ||
          (manualAddr && manualAddr !== task.roomName ? manualAddr : '') ||
          building?.defaultAddress ||
          manualAddr ||
          task.roomName,
        area: prop?.area || building?.defaultArea,
        floor: prop?.floor || building?.defaultFloor,
        access_code: prop?.access_code || building?.defaultAccessCode,
        entry_instructions: prop?.entry_instructions || building?.defaultEntryInstructions,
        cleaning_instructions: prop?.cleaning_instructions,
        scheduled_date: task.departureDate,
        scheduled_time: task.scheduledTime,
        priority: task.priority,
        linen_requirements: task.linenRequirements,
        special_notes: task.specialNotes,
      };
    });

    setLoading(true);
    setSubmitError('');
    const result = await importSabeeAppCleanings({
      category,
      client_id: selectedClient?.id ?? null,
      client_name: effectiveClientName,
      client_phone: selectedClient?.phone,
      items,
      cancelledReservationIds: parsed.cancelledReservationIds,
    });
    setLoading(false);

    if (!result.success || !result.data) {
      setSubmitError(result.error || 'Αποτυχία εισαγωγής.');
      return;
    }

    const { created, updated, cancelledIds, skippedCount } = result.data;
    onImported(result.data);
    setSuccessMsg(
      `Νέοι: ${created.length} · Ενημερώθηκαν: ${updated.length} · Ακυρώθηκαν: ${cancelledIds.length} · Αμετάβλητοι: ${skippedCount}`
    );
  };

  return {
    clientId,
    manualClientName,
    setManualClientName,
    selectedClient,
    fileName,
    parsed,
    mappings,
    setMappings,
    dateScope,
    setDateScope,
    selectedIds,
    setSelectedIds,
    existingResIds,
    allTasks,
    upcomingTasks,
    visibleTasks,
    selectedVisibleCount,
    loading,
    submitError,
    successMsg,
    handleFileChange,
    handleClientChange,
    handleImport,
  };
}
