import type { CleaningPriority } from '@/lib/types/cleanings';

export interface ParsedSabeeCleaningTask {
  reservationId: string;
  reservationCode: string;
  roomName: string;
  partner: string;
  guestName: string;
  arrivalDate: string;
  departureDate: string; // YYYY-MM-DD (checkout / cleaning date)
  departureTime: string;
  nextArrivalDate: string | null;
  nextArrivalTime: string | null;
  nextNights: number | null;
  nextAdults: number;
  nextChildren: number;
  nextInfants: number;
  isSameDayTurnover: boolean;
  isEarlyNextDayCheckin: boolean;
  priority: CleaningPriority;
  scheduledTime: string;
  linenRequirements: string;
  specialNotes: string;
}

export type SabeeParseResult =
  | {
      ok: true;
      suggestedClientName: string;
      rooms: string[];
      tasks: ParsedSabeeCleaningTask[];
      cancelledReservationIds: string[];
      cancelledCount: number;
    }
  | {
      ok: false;
      error: string;
    };

interface RawBooking {
  reservationId: string;
  reservationCode: string;
  roomName: string;
  guestName: string;
  partner: string;
  nights: number;
  adults: number;
  children: number;
  infants: number;
  arrivalDate: string;
  arrivalTime: string;
  departureDate: string;
  departureTime: string;
  status: string;
  notes: string;
}

function detectDelimiter(text: string): ',' | ';' {
  const firstLineEnd = text.search(/\r?\n/);
  const headerLine = firstLineEnd === -1 ? text : text.slice(0, firstLineEnd);

  let commas = 0;
  let semicolons = 0;
  let inQuotes = false;
  for (let i = 0; i < headerLine.length; i++) {
    const ch = headerLine[i];
    if (ch === '"') {
      if (inQuotes && headerLine[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (!inQuotes) {
      if (ch === ',') commas++;
      else if (ch === ';') semicolons++;
    }
  }

  return semicolons > commas ? ';' : ',';
}

/**
 * RFC-4180 CSV parser supporting embedded \r, \n, \r\n inside quoted fields and escaped "".
 */
export function parseCsvRows(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '');
  if (!text.trim()) return [];

  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') {
        i++;
      }
      row.push(field);
      if (row.some((cell) => cell.trim() !== '')) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      if (row.some((cell) => cell.trim() !== '')) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field);
  if (row.some((cell) => cell.trim() !== '')) {
    rows.push(row);
  }

  return rows;
}

const MONTH_NAME_MAP: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

function expandYear(yearStr: string): string {
  if (yearStr.length === 4) return yearStr;
  const yy = parseInt(yearStr, 10);
  return String(yy <= 79 ? 2000 + yy : 1900 + yy);
}

/**
 * Parses SabeeApp / Excel dates (DD-MM-YYYY, DD-MM-YY, DD/MM/YY, DD.MM.YY,
 * YYYY-MM-DD, or DD-MMM-YY) into ISO YYYY-MM-DD, stripping any trailing time.
 */
export function parseSabeeDate(raw: string): string | null {
  const trimmed = raw.trim().split(/\s+/)[0] ?? '';
  if (!trimmed) return null;

  const isoMatch = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(trimmed);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }

  const dmyMatch = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = dmyMatch[2].padStart(2, '0');
    const year = expandYear(dmyMatch[3]);
    return `${year}-${month}-${day}`;
  }

  const dMonYMatch = /^(\d{1,2})[-/. ]([A-Za-z]{3})[-/. ](\d{2}|\d{4})$/.exec(raw.trim());
  if (dMonYMatch) {
    const month = MONTH_NAME_MAP[dMonYMatch[2].toLowerCase()];
    if (!month) return null;
    const day = dMonYMatch[1].padStart(2, '0');
    const year = expandYear(dMonYMatch[3]);
    return `${year}-${month}-${day}`;
  }

  return null;
}

function normalizeSabeeTime(raw: string): string {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(raw.trim());
  if (!match) return raw.trim();
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

const OTA_BOILERPLATE_PATTERNS = [
  'this reservation has been pre-paid',
  'booking note : payment charge',
  'payment collected by:',
  'discount applied:',
  'smoking people:',
];

const AUTHOR_TIMESTAMP_LINE =
  /^[A-ZÀ-Ý\u0386-\u03AB][A-Za-zÀ-ÿ\u0370-\u03FF\u1F00-\u1FFF0-9._-]*(?:\s+[A-ZÀ-Ý\u0386-\u03AB][A-Za-zÀ-ÿ\u0370-\u03FF\u1F00-\u1FFF0-9._-]*){0,2},\s*\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/;

const INLINE_AUTHOR_TIMESTAMP_SUFFIX =
  /\s+[A-ZÀ-Ý\u0386-\u03AB][A-Za-zÀ-ÿ\u0370-\u03FF\u1F00-\u1FFF0-9._-]*(?:\s+[A-ZÀ-Ý\u0386-\u03AB][A-Za-zÀ-ÿ\u0370-\u03FF\u1F00-\u1FFF0-9._-]*){0,2},\s*\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/;

/**
 * Removes automated OTA billing/discount boilerplate and author/timestamp noise,
 * preserving operational staff instructions in Greek or English.
 */
export function cleanSabeeNotes(raw: string): string {
  if (!raw.trim()) return '';

  const segments = raw
    .split(/\s*-{3,}\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  const cleanedSegments: string[] = [];

  for (const segment of segments) {
    const lower = segment.toLowerCase();
    if (OTA_BOILERPLATE_PATTERNS.some((pattern) => lower.includes(pattern))) {
      continue;
    }

    const lines = segment
      .split(/\r?\n|\r/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !AUTHOR_TIMESTAMP_LINE.test(l));

    const joined = lines
      .join(' ')
      .replace(INLINE_AUTHOR_TIMESTAMP_SUFFIX, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!joined) continue;

    // Skip standalone "form codes ok" confirmations when no actionable instruction accompanies them
    if (/^form\s+codes\s+ok\.?$/i.test(joined)) {
      continue;
    }

    cleanedSegments.push(joined);
  }

  return cleanedSegments.join(' | ');
}

function suggestClientNameFromFile(fileName?: string): string {
  if (!fileName) return '';
  const base = fileName.replace(/\.csv$/i, '');
  const idx = base.toLowerCase().indexOf('-booking_list');
  if (idx <= 0) return '';
  return base
    .slice(0, idx)
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function toInt(raw: string): number {
  const n = parseInt(raw.trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function formatShortDate(isoDate: string): string {
  const [, m, d] = isoDate.split('-');
  return `${d}/${m}`;
}

function isBeforeNoon(timeStr: string): boolean {
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return false;
  const hour = parseInt(match[1], 10);
  return hour < 12;
}

function formatGuestCountLabel(adults: number, children: number, infants: number, nights: number): string {
  const parts: string[] = [];
  if (adults > 0) parts.push(`${adults} ${adults === 1 ? 'ενήλικας' : 'ενήλικες'}`);
  if (children > 0) parts.push(`${children} ${children === 1 ? 'παιδί' : 'παιδιά'}`);
  if (infants > 0) parts.push(`${infants} ${infants === 1 ? 'βρέφος' : 'βρέφη'}`);
  if (parts.length === 0) return '';
  const nightsPart = nights > 0 ? ` (${nights} διαν.)` : '';
  return `Επόμενη άφιξη: ${parts.join(', ')}${nightsPart}`;
}

function hasLinenKeyword(note: string): boolean {
  const lower = note.toLowerCase();
  return ['πετσέτ', 'πετσετ', 'σεντόν', 'σεντον', 'κρεβάτ', 'κρεβατ', 'towel', 'linen', 'sheet'].some((kw) =>
    lower.includes(kw)
  );
}

function findCol(headers: string[], aliases: string[]): number {
  for (const alias of aliases) {
    const idx = headers.indexOf(alias);
    if (idx !== -1) return idx;
  }
  return -1;
}

function makeFallbackReservationId(roomName: string, arrivalDate: string, departureDate: string): string {
  const slug = roomName
    .toLowerCase()
    .replace(/[^a-z0-9\u0370-\u03ff]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${slug || 'room'}-${arrivalDate}-${departureDate}`;
}

/**
 * Parses a SabeeApp Booking List CSV (including reduced or Excel-edited variants) into checkout cleaning tasks.
 */
export function parseSabeeAppBookingsCsv(csvText: string, fileName?: string): SabeeParseResult {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    return { ok: false, error: 'Το αρχείο CSV είναι κενό ή δεν περιέχει κρατήσεις.' };
  }

  const headers = rows[0].map((h) => h.trim().toLowerCase());

  const idxRoom = findCol(headers, ['room name', 'room', 'unit', 'unit name', 'apartment', 'property']);
  const idxDeparture = findCol(headers, [
    'departure date',
    'departure',
    'check-out',
    'check-out date',
    'checkout',
    'checkout date',
  ]);

  if (idxRoom === -1 || idxDeparture === -1) {
    return {
      ok: false,
      error:
        'Δεν αναγνωρίστηκαν οι στήλες δωματίου και αναχώρησης (Room name, Departure date). Βεβαιωθείτε ότι ανεβάζετε το Booking List CSV.',
    };
  }

  const idxStatus = findCol(headers, ['status', 'booking status', 'reservation status']);
  const idxNotes = findCol(headers, ['notes', 'note']);
  const idxResId = findCol(headers, ['reservation id', 'booking id', 'id']);
  const idxResCode = findCol(headers, ['reservation code', 'code']);
  const idxGuest = findCol(headers, ['guest name', 'guest']);
  const idxBooker = findCol(headers, ["booker's name", 'booker name']);
  const idxNights = findCol(headers, ['nights']);
  const idxAdults = findCol(headers, ['adults']);
  const idxChildren = findCol(headers, ['children']);
  const idxInfants = findCol(headers, ['infants']);
  const idxArrival = findCol(headers, [
    'arrival date',
    'arrival',
    'check-in',
    'check-in date',
    'checkin',
    'checkin date',
  ]);
  const idxArrivalTime = findCol(headers, ['arrival time', 'check-in time', 'checkin time']);
  const idxDepartureTime = findCol(headers, ['departure time', 'check-out time', 'checkout time']);
  const idxPartner = findCol(headers, ['partner', 'channel']);

  const getCell = (r: string[], idx: number): string => (idx >= 0 && idx < r.length ? r[idx].trim() : '');

  const activeBookings: RawBooking[] = [];
  const cancelledReservationIds: string[] = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const roomName = getCell(r, idxRoom);
    const departureDate = parseSabeeDate(getCell(r, idxDeparture));
    const status = idxStatus !== -1 ? getCell(r, idxStatus) : 'Confirmed';
    const arrivalDate = parseSabeeDate(getCell(r, idxArrival)) || departureDate || '';
    const rawResId = getCell(r, idxResId);
    const reservationId =
      rawResId ||
      (roomName && departureDate
        ? makeFallbackReservationId(roomName, arrivalDate, departureDate)
        : `row-${i}`);
    const lowerStatus = status.toLowerCase();

    if (lowerStatus.includes('cancel') || lowerStatus.includes('no show') || lowerStatus.includes('noshow')) {
      cancelledReservationIds.push(reservationId);
      continue;
    }

    if (!roomName || !departureDate) continue;

    activeBookings.push({
      reservationId,
      reservationCode: getCell(r, idxResCode),
      roomName,
      guestName: getCell(r, idxGuest) || getCell(r, idxBooker),
      partner: getCell(r, idxPartner),
      nights: toInt(getCell(r, idxNights)),
      adults: toInt(getCell(r, idxAdults)),
      children: toInt(getCell(r, idxChildren)),
      infants: toInt(getCell(r, idxInfants)),
      arrivalDate,
      arrivalTime: normalizeSabeeTime(getCell(r, idxArrivalTime)),
      departureDate,
      departureTime: normalizeSabeeTime(getCell(r, idxDepartureTime)),
      status,
      notes: cleanSabeeNotes(getCell(r, idxNotes)),
    });
  }

  // Group active bookings by normalized room name to detect same-day turnovers and next check-ins
  const byRoom = new Map<string, RawBooking[]>();
  const displayRoomNames = new Map<string, string>();

  for (const b of activeBookings) {
    const key = b.roomName.trim().toLowerCase();
    if (!displayRoomNames.has(key)) displayRoomNames.set(key, b.roomName.trim());
    const list = byRoom.get(key) ?? [];
    list.push(b);
    byRoom.set(key, list);
  }

  const tasks: ParsedSabeeCleaningTask[] = [];

  for (const [roomKey, roomBookings] of byRoom.entries()) {
    roomBookings.sort((a, b) => a.arrivalDate.localeCompare(b.arrivalDate));

    for (const b of roomBookings) {
      const nextBooking = roomBookings.find(
        (cand) => cand.reservationId !== b.reservationId && cand.arrivalDate >= b.departureDate
      );

      const isSameDayTurnover = !!nextBooking && nextBooking.arrivalDate === b.departureDate;
      const isEarlyNextDayCheckin =
        !!nextBooking &&
        nextBooking.arrivalDate === addDaysIso(b.departureDate, 1) &&
        !!nextBooking.arrivalTime &&
        isBeforeNoon(nextBooking.arrivalTime);

      const priority: CleaningPriority = isSameDayTurnover
        ? 'urgent'
        : isEarlyNextDayCheckin
          ? 'high'
          : 'normal';

      const scheduledTime = '11:00 - 14:00';

      let linenRequirements = nextBooking
        ? formatGuestCountLabel(
            nextBooking.adults,
            nextBooking.children,
            nextBooking.infants,
            nextBooking.nights
          )
        : '';

      if (nextBooking?.notes && hasLinenKeyword(nextBooking.notes)) {
        linenRequirements = linenRequirements
          ? `${linenRequirements} · ${nextBooking.notes}`
          : nextBooking.notes;
      }

      const noteParts: string[] = [];
      if (isSameDayTurnover) {
        noteParts.push(
          `SAME-DAY TURNOVER (Άφιξη ${nextBooking?.arrivalTime || '15:00'})`
        );
      } else if (nextBooking) {
        noteParts.push(
          `Επόμενο check-in: ${formatShortDate(nextBooking.arrivalDate)}${
            nextBooking.arrivalTime ? ` ${nextBooking.arrivalTime}` : ''
          }`
        );
      }

      const sourceLabel = [b.partner || 'SabeeApp', b.reservationCode || b.reservationId]
        .filter(Boolean)
        .join(' · ');
      noteParts.push(`Check-out (${sourceLabel})`);

      if (nextBooking?.notes) {
        noteParts.push(`Οδηγία επόμενης άφιξης: ${nextBooking.notes}`);
      }
      if (b.notes) {
        noteParts.push(`Σημείωση κράτησης: ${b.notes}`);
      }
      noteParts.push(`[SabeeApp #${b.reservationId}]`);

      tasks.push({
        reservationId: b.reservationId,
        reservationCode: b.reservationCode,
        roomName: displayRoomNames.get(roomKey) || b.roomName,
        partner: b.partner,
        guestName: b.guestName,
        arrivalDate: b.arrivalDate,
        departureDate: b.departureDate,
        departureTime: b.departureTime,
        nextArrivalDate: nextBooking?.arrivalDate ?? null,
        nextArrivalTime: nextBooking?.arrivalTime ?? null,
        nextNights: nextBooking?.nights ?? null,
        nextAdults: nextBooking?.adults ?? 0,
        nextChildren: nextBooking?.children ?? 0,
        nextInfants: nextBooking?.infants ?? 0,
        isSameDayTurnover,
        isEarlyNextDayCheckin,
        priority,
        scheduledTime,
        linenRequirements,
        specialNotes: noteParts.join(' | '),
      });
    }
  }

  tasks.sort((a, b) => a.departureDate.localeCompare(b.departureDate));

  if (tasks.length === 0 && cancelledReservationIds.length === 0 && rows.length > 1) {
    return {
      ok: false,
      error:
        'Βρέθηκαν γραμμές στο CSV αλλά δεν αναγνωρίστηκαν έγκυρες ημερομηνίες αναχώρησης (Departure date) ή ονόματα δωματίων.',
    };
  }

  return {
    ok: true,
    suggestedClientName: suggestClientNameFromFile(fileName),
    rooms: Array.from(displayRoomNames.values()),
    tasks,
    cancelledReservationIds,
    cancelledCount: cancelledReservationIds.length,
  };
}
