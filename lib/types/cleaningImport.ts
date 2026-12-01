import type { CleaningCategory, CleaningPriority } from './cleanings';

export type ImportFileType = 'excel' | 'csv' | 'pdf';

export type ImportMatchConfidence = 'exact' | 'fuzzy' | 'client_only' | 'none';

export interface ParsedCleaningDraft {
  tempId: string;
  selected: boolean;
  roomStatus?: string;
  propertyName: string;
  scheduledDate: string; // YYYY-MM-DD
  nextCheckInInfo?: string;
  cleanerName?: string;
  comment?: string;
  clientNameHint?: string;
  clientPhone?: string;
  address: string;
  area?: string;
  floor?: string;
  accessCode?: string;
  entryInstructions?: string;
  cleaningInstructions?: string;
  scheduledTime: string;
  linenRequirements?: string;
  priority: CleaningPriority;
  specialNotes?: string;
  price?: number | null;
  matchedClientId?: string | null;
  matchedPropertyId?: string | null;
  matchConfidence: ImportMatchConfidence;
}

export interface ParsedCleaningImportResult {
  fileName: string;
  fileType: ImportFileType;
  detectedFormat: 'sabeeapp_housekeeping' | 'generic_table' | 'pdf_text';
  clientNameHint?: string;
  fallbackDate?: string;
  rows: ParsedCleaningDraft[];
  warnings: string[];
}

export interface BatchCleaningImportItem {
  category: CleaningCategory;
  client_id?: string | null;
  property_id?: string | null;
  client_name: string;
  client_phone?: string;
  property_name: string;
  address: string;
  area?: string;
  floor?: string;
  access_code?: string;
  entry_instructions?: string;
  cleaning_instructions?: string;
  scheduled_date: string;
  scheduled_time?: string;
  priority: CleaningPriority;
  cleaner_name?: string;
  driver_name?: string;
  linen_requirements?: string;
  special_notes?: string;
  price?: number | null;
  savePropertyToClient?: boolean;
}
