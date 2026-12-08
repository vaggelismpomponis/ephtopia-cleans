'use server';

import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireAdmin } from '@/lib/auth';
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import type {
  CleaningCategory,
  CleaningStatus,
  CleaningClient,
  CleaningProperty,
  CleaningRecord,
  ActionResult,
  SabeeImportItem,
  SabeeImportResult,
} from '@/lib/types/cleanings';
import type { BatchCleaningImportItem } from '@/lib/types/cleaningImport';

const STORE_PATH = path.join(process.cwd(), 'data', 'cleanings_store.json');

interface FallbackStore {
  clients: CleaningClient[];
  cleanings: CleaningRecord[];
}

/** Helper to read from fallback JSON file */
async function readFallbackStore(): Promise<FallbackStore> {
  try {
    const raw = await fs.readFile(STORE_PATH, 'utf8');
    return JSON.parse(raw);
  } catch {
    return { clients: [], cleanings: [] };
  }
}

/** Helper to write to fallback JSON file */
async function writeFallbackStore(data: FallbackStore): Promise<void> {
  try {
    await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
    await fs.writeFile(STORE_PATH, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to write cleanings fallback store:', err);
  }
}

// ──────────────────────────────────────────────────────────────
// CLIENTS ACTIONS
// ──────────────────────────────────────────────────────────────

export async function getClients(category?: CleaningCategory): Promise<CleaningClient[]> {
  await requireAdmin();

  try {
    const supabase = createAdminClient();
    let query = supabase.from('cleaning_clients').select('*, properties:cleaning_properties(*)');
    if (category) {
      query = query.eq('category', category);
    }
    const { data, error } = await query.order('created_at', { ascending: false });

    if (!error && data) {
      return data as CleaningClient[];
    }
  } catch {
    // Supabase table missing or connection error - fallback
  }

  // Fallback store
  const store = await readFallbackStore();
  let list = store.clients;
  if (category) {
    list = list.filter((c) => c.category === category);
  }

  // Compute total cleanings count
  return list.map((c) => ({
    ...c,
    total_cleanings: store.cleanings.filter((cl) => cl.client_id === c.id).length,
  }));
}

export async function getClient(id: string): Promise<CleaningClient | null> {
  await requireAdmin();

  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from('cleaning_clients')
      .select('*, properties:cleaning_properties(*)')
      .eq('id', id)
      .maybeSingle();

    if (!error && data) {
      return data as CleaningClient;
    }
  } catch {
    // fallback
  }

  const store = await readFallbackStore();
  const found = store.clients.find((c) => c.id === id);
  if (!found) return null;

  return {
    ...found,
    total_cleanings: store.cleanings.filter((cl) => cl.client_id === found.id).length,
  };
}

export async function saveClient(
  data: Partial<CleaningClient> & { newProperty?: Partial<CleaningProperty> }
): Promise<ActionResult<CleaningClient>> {
  await requireAdmin();

  const isEdit = !!data.id;
  const now = new Date().toISOString();

  // Validate required fields
  if (!data.name || !data.name.trim()) {
    return { success: false, error: 'Το όνομα πελάτη είναι υποχρεωτικό' };
  }
  if (!data.phone || !data.phone.trim()) {
    return { success: false, error: 'Το τηλέφωνο είναι υποχρεωτικό' };
  }
  if (!data.category) {
    return { success: false, error: 'Η κατηγορία (Airbnb / Ξενοδοχείο) είναι υποχρεωτική' };
  }

  try {
    const supabase = createAdminClient();
    if (isEdit) {
      const { data: updated, error } = await supabase
        .from('cleaning_clients')
        .update({
          name: data.name,
          category: data.category,
          contact_person: data.contact_person ?? null,
          phone: data.phone,
          email: data.email ?? null,
          notes: data.notes ?? null,
          updated_at: now,
        })
        .eq('id', data.id!)
        .select()
        .single();

      if (!error && updated) {
        revalidatePath('/admin/cleanings');
        return { success: true, data: updated as CleaningClient };
      }
    } else {
      const { data: created, error } = await supabase
        .from('cleaning_clients')
        .insert({
          name: data.name,
          category: data.category,
          contact_person: data.contact_person ?? null,
          phone: data.phone,
          email: data.email ?? null,
          notes: data.notes ?? null,
        })
        .select()
        .single();

      if (!error && created) {
        // If a new property was attached during creation, insert it
        if (data.newProperty?.name && data.newProperty.address) {
          await supabase.from('cleaning_properties').insert({
            client_id: created.id,
            name: data.newProperty.name,
            address: data.newProperty.address,
            area: data.newProperty.area ?? null,
            floor: data.newProperty.floor ?? null,
            access_code: data.newProperty.access_code ?? null,
            entry_instructions: data.newProperty.entry_instructions ?? null,
            cleaning_instructions: data.newProperty.cleaning_instructions ?? null,
          });
        }
        revalidatePath('/admin/cleanings');
        return { success: true, data: created as CleaningClient };
      }
    }
  } catch {
    // fallback
  }

  // Fallback store
  const store = await readFallbackStore();
  let clientResult: CleaningClient;

  if (isEdit) {
    const idx = store.clients.findIndex((c) => c.id === data.id);
    if (idx === -1) return { success: false, error: 'Ο πελάτης δεν βρέθηκε' };

    store.clients[idx] = {
      ...store.clients[idx],
      name: data.name,
      category: data.category,
      contact_person: data.contact_person,
      phone: data.phone,
      email: data.email,
      notes: data.notes,
      updated_at: now,
    };
    clientResult = store.clients[idx];
  } else {
    const newId = crypto.randomUUID();
    const initialProperties: CleaningProperty[] = [];

    if (data.newProperty?.name && data.newProperty.address) {
      initialProperties.push({
        id: crypto.randomUUID(),
        client_id: newId,
        name: data.newProperty.name,
        address: data.newProperty.address,
        area: data.newProperty.area || '',
        floor: data.newProperty.floor || '',
        access_code: data.newProperty.access_code || '',
        entry_instructions: data.newProperty.entry_instructions || '',
        cleaning_instructions: data.newProperty.cleaning_instructions || '',
        created_at: now,
        updated_at: now,
      });
    }

    clientResult = {
      id: newId,
      name: data.name,
      category: data.category,
      contact_person: data.contact_person,
      phone: data.phone,
      email: data.email,
      notes: data.notes,
      created_at: now,
      updated_at: now,
      properties: initialProperties,
    };
    store.clients.unshift(clientResult);
  }

  await writeFallbackStore(store);
  revalidatePath('/admin/cleanings');
  return { success: true, data: clientResult };
}

export async function deleteClient(id: string): Promise<ActionResult> {
  await requireAdmin();

  try {
    const supabase = createAdminClient();
    const { error } = await supabase.from('cleaning_clients').delete().eq('id', id);
    if (!error) {
      revalidatePath('/admin/cleanings');
      return { success: true };
    }
  } catch {
    // fallback
  }

  const store = await readFallbackStore();
  store.clients = store.clients.filter((c) => c.id !== id);
  await writeFallbackStore(store);
  revalidatePath('/admin/cleanings');
  return { success: true };
}

// ──────────────────────────────────────────────────────────────
// PROPERTY ACTIONS
// ──────────────────────────────────────────────────────────────

export async function saveProperty(data: Partial<CleaningProperty>): Promise<ActionResult<CleaningProperty>> {
  await requireAdmin();

  if (!data.client_id) {
    return { success: false, error: 'Το ID πελάτη είναι απαραίτητο' };
  }
  if (!data.name || !data.name.trim()) {
    return { success: false, error: 'Το όνομα καταλύματος/δωματίου είναι υποχρεωτικό' };
  }
  if (!data.address || !data.address.trim()) {
    return { success: false, error: 'Η διεύθυνση είναι υποχρεωτική' };
  }

  const isEdit = !!data.id;
  const now = new Date().toISOString();

  try {
    const supabase = createAdminClient();
    if (isEdit) {
      const { data: updated, error } = await supabase
        .from('cleaning_properties')
        .update({
          name: data.name,
          address: data.address,
          area: data.area ?? null,
          floor: data.floor ?? null,
          access_code: data.access_code ?? null,
          entry_instructions: data.entry_instructions ?? null,
          cleaning_instructions: data.cleaning_instructions ?? null,
          updated_at: now,
        })
        .eq('id', data.id!)
        .select()
        .single();

      if (!error && updated) {
        revalidatePath('/admin/cleanings');
        return { success: true, data: updated as CleaningProperty };
      }
    } else {
      const { data: created, error } = await supabase
        .from('cleaning_properties')
        .insert({
          client_id: data.client_id,
          name: data.name,
          address: data.address,
          area: data.area ?? null,
          floor: data.floor ?? null,
          access_code: data.access_code ?? null,
          entry_instructions: data.entry_instructions ?? null,
          cleaning_instructions: data.cleaning_instructions ?? null,
        })
        .select()
        .single();

      if (!error && created) {
        revalidatePath('/admin/cleanings');
        return { success: true, data: created as CleaningProperty };
      }
    }
  } catch {
    // fallback
  }

  // Fallback store
  const store = await readFallbackStore();
  const clientIdx = store.clients.findIndex((c) => c.id === data.client_id);
  if (clientIdx === -1) {
    return { success: false, error: 'Ο πελάτης δεν βρέθηκε' };
  }

  const client = store.clients[clientIdx];
  if (!client.properties) client.properties = [];

  let propResult: CleaningProperty;

  if (isEdit) {
    const propIdx = client.properties.findIndex((p) => p.id === data.id);
    if (propIdx === -1) return { success: false, error: 'Το ακίνητο δεν βρέθηκε' };
    client.properties[propIdx] = {
      ...client.properties[propIdx],
      name: data.name,
      address: data.address,
      area: data.area || '',
      floor: data.floor || '',
      access_code: data.access_code || '',
      entry_instructions: data.entry_instructions || '',
      cleaning_instructions: data.cleaning_instructions || '',
      updated_at: now,
    };
    propResult = client.properties[propIdx];
  } else {
    propResult = {
      id: crypto.randomUUID(),
      client_id: data.client_id,
      name: data.name,
      address: data.address,
      area: data.area || '',
      floor: data.floor || '',
      access_code: data.access_code || '',
      entry_instructions: data.entry_instructions || '',
      cleaning_instructions: data.cleaning_instructions || '',
      created_at: now,
      updated_at: now,
    };
    client.properties.push(propResult);
  }

  store.clients[clientIdx] = client;
  await writeFallbackStore(store);
  revalidatePath('/admin/cleanings');
  return { success: true, data: propResult };
}

export async function deleteProperty(id: string): Promise<ActionResult> {
  await requireAdmin();

  try {
    const supabase = createAdminClient();
    const { error } = await supabase.from('cleaning_properties').delete().eq('id', id);
    if (!error) {
      revalidatePath('/admin/cleanings');
      return { success: true };
    }
  } catch {
    // fallback
  }

  const store = await readFallbackStore();
  for (const client of store.clients) {
    if (client.properties) {
      client.properties = client.properties.filter((p) => p.id !== id);
    }
  }
  await writeFallbackStore(store);
  revalidatePath('/admin/cleanings');
  return { success: true };
}

// ──────────────────────────────────────────────────────────────
// CLEANINGS ACTIONS
// ──────────────────────────────────────────────────────────────

export async function getCleanings(
  category?: CleaningCategory,
  date?: string,
  status?: string
): Promise<CleaningRecord[]> {
  await requireAdmin();

  try {
    const supabase = createAdminClient();
    let query = supabase.from('cleaning_records').select('*');

    if (category) query = query.eq('category', category);
    if (date) query = query.eq('scheduled_date', date);
    if (status && status !== 'all') query = query.eq('status', status);

    const { data, error } = await query.order('scheduled_date', { ascending: true }).order('created_at', { ascending: false });

    if (!error && data) {
      return data as CleaningRecord[];
    }
  } catch {
    // fallback
  }

  const store = await readFallbackStore();
  let list = store.cleanings;

  if (category) list = list.filter((c) => c.category === category);
  if (date) list = list.filter((c) => c.scheduled_date === date);
  if (status && status !== 'all') list = list.filter((c) => c.status === status);

  return list.sort((a, b) => {
    if (a.scheduled_date !== b.scheduled_date) {
      return a.scheduled_date.localeCompare(b.scheduled_date);
    }
    return (a.scheduled_time || '').localeCompare(b.scheduled_time || '');
  });
}

export async function getCleaning(id: string): Promise<CleaningRecord | null> {
  await requireAdmin();

  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from('cleaning_records')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (!error && data) return data as CleaningRecord;
  } catch {
    // fallback
  }

  const store = await readFallbackStore();
  return store.cleanings.find((c) => c.id === id) ?? null;
}

export async function saveCleaning(data: Partial<CleaningRecord>): Promise<ActionResult<CleaningRecord>> {
  await requireAdmin();

  if (!data.property_name || !data.property_name.trim()) {
    return { success: false, error: 'Το όνομα καταλύματος/δωματίου είναι υποχρεωτικό' };
  }
  if (!data.address || !data.address.trim()) {
    return { success: false, error: 'Η διεύθυνση είναι υποχρεωτική' };
  }
  if (!data.scheduled_date) {
    return { success: false, error: 'Η ημερομηνία καθαρισμού είναι υποχρεωτική' };
  }
  if (!data.category) {
    return { success: false, error: 'Η κατηγορία είναι υποχρεωτική' };
  }

  const isEdit = !!data.id;
  const now = new Date().toISOString();

  try {
    const supabase = createAdminClient();
    const payload = {
      category: data.category,
      client_id: data.client_id || null,
      property_id: data.property_id || null,
      client_name: data.client_name || 'Πελάτης Χωρίς Όνομα',
      client_phone: data.client_phone || null,
      property_name: data.property_name,
      address: data.address,
      area: data.area || null,
      floor: data.floor || null,
      access_code: data.access_code || null,
      entry_instructions: data.entry_instructions || null,
      cleaning_instructions: data.cleaning_instructions || null,
      scheduled_date: data.scheduled_date,
      scheduled_time: data.scheduled_time || null,
      status: data.status || 'scheduled',
      priority: data.priority || 'normal',
      cleaner_name: data.cleaner_name || null,
      driver_name: data.driver_name || null,
      linen_requirements: data.linen_requirements || null,
      special_notes: data.special_notes || null,
      price: data.price != null && !isNaN(Number(data.price)) ? Number(data.price) : null,
      updated_at: now,
    };

    if (isEdit) {
      const { data: updated, error } = await supabase
        .from('cleaning_records')
        .update(payload)
        .eq('id', data.id!)
        .select()
        .single();

      if (!error && updated) {
        revalidatePath('/admin/cleanings');
        return { success: true, data: updated as CleaningRecord };
      }
    } else {
      const { data: created, error } = await supabase
        .from('cleaning_records')
        .insert(payload)
        .select()
        .single();

      if (!error && created) {
        revalidatePath('/admin/cleanings');
        return { success: true, data: created as CleaningRecord };
      }
    }
  } catch {
    // fallback
  }

  // Fallback store
  const store = await readFallbackStore();
  let result: CleaningRecord;

  if (isEdit) {
    const idx = store.cleanings.findIndex((c) => c.id === data.id);
    if (idx === -1) return { success: false, error: 'Ο καθαρισμός δεν βρέθηκε' };

    store.cleanings[idx] = {
      ...store.cleanings[idx],
      category: data.category!,
      client_id: data.client_id,
      property_id: data.property_id,
      client_name: data.client_name || 'Πελάτης Χωρίς Όνομα',
      client_phone: data.client_phone,
      property_name: data.property_name!,
      address: data.address!,
      area: data.area,
      floor: data.floor,
      access_code: data.access_code,
      entry_instructions: data.entry_instructions,
      cleaning_instructions: data.cleaning_instructions,
      scheduled_date: data.scheduled_date!,
      scheduled_time: data.scheduled_time,
      status: data.status || 'scheduled',
      priority: data.priority || 'normal',
      cleaner_name: data.cleaner_name,
      driver_name: data.driver_name,
      linen_requirements: data.linen_requirements,
      special_notes: data.special_notes,
      price: data.price != null ? Number(data.price) : null,
      updated_at: now,
    };
    result = store.cleanings[idx];
  } else {
    result = {
      id: crypto.randomUUID(),
      category: data.category!,
      client_id: data.client_id,
      property_id: data.property_id,
      client_name: data.client_name || 'Πελάτης Χωρίς Όνομα',
      client_phone: data.client_phone,
      property_name: data.property_name!,
      address: data.address!,
      area: data.area,
      floor: data.floor,
      access_code: data.access_code,
      entry_instructions: data.entry_instructions,
      cleaning_instructions: data.cleaning_instructions,
      scheduled_date: data.scheduled_date!,
      scheduled_time: data.scheduled_time,
      status: data.status || 'scheduled',
      priority: data.priority || 'normal',
      cleaner_name: data.cleaner_name,
      driver_name: data.driver_name,
      linen_requirements: data.linen_requirements,
      special_notes: data.special_notes,
      price: data.price != null ? Number(data.price) : null,
      created_at: now,
      updated_at: now,
    };
    store.cleanings.unshift(result);
  }

  await writeFallbackStore(store);
  revalidatePath('/admin/cleanings');
  return { success: true, data: result };
}

export async function updateCleaningStatus(id: string, status: CleaningStatus): Promise<ActionResult> {
  await requireAdmin();

  try {
    const supabase = createAdminClient();
    const { error } = await supabase
      .from('cleaning_records')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id);

    if (!error) {
      revalidatePath('/admin/cleanings');
      return { success: true };
    }
  } catch {
    // fallback
  }

  const store = await readFallbackStore();
  const idx = store.cleanings.findIndex((c) => c.id === id);
  if (idx !== -1) {
    store.cleanings[idx].status = status;
    store.cleanings[idx].updated_at = new Date().toISOString();
    await writeFallbackStore(store);
  }

  revalidatePath('/admin/cleanings');
  return { success: true };
}

export async function deleteCleaning(id: string): Promise<ActionResult> {
  await requireAdmin();

  try {
    const supabase = createAdminClient();
    const { error } = await supabase.from('cleaning_records').delete().eq('id', id);
    if (!error) {
      revalidatePath('/admin/cleanings');
      return { success: true };
    }
  } catch {
    // fallback
  }

  const store = await readFallbackStore();
  store.cleanings = store.cleanings.filter((c) => c.id !== id);
  await writeFallbackStore(store);
  revalidatePath('/admin/cleanings');
  return { success: true };
}

export async function getCleaningStats(): Promise<{
  airbnbToday: number;
  hotelsToday: number;
  totalUpcoming: number;
  completedToday: number;
}> {
  await requireAdmin();

  const todayStr = new Date().toISOString().split('T')[0];
  const all = await getCleanings();

  return {
    airbnbToday: all.filter((c) => c.category === 'airbnb' && c.scheduled_date === todayStr).length,
    hotelsToday: all.filter((c) => c.category === 'hotel' && c.scheduled_date === todayStr).length,
    totalUpcoming: all.filter((c) => c.scheduled_date >= todayStr && c.status !== 'completed' && c.status !== 'cancelled').length,
    completedToday: all.filter((c) => c.scheduled_date === todayStr && c.status === 'completed').length,
  };
}

export async function saveCleaningsBatch(
  items: BatchCleaningImportItem[]
): Promise<ActionResult<CleaningRecord[]>> {
  await requireAdmin();

  if (!items || items.length === 0) {
    return { success: false, error: 'Δεν επιλέχθηκαν καθαρισμοί για καταχώρηση.' };
  }

  for (const item of items) {
    if (!item.property_name?.trim()) {
      return { success: false, error: 'Κάθε γραμμή πρέπει να έχει όνομα καταλύματος/δωματίου.' };
    }
    if (!item.scheduled_date?.trim()) {
      return { success: false, error: `Λείπει ημερομηνία για το κατάλυμα "${item.property_name}".` };
    }
  }

  const now = new Date().toISOString();

  try {
    const supabase = createAdminClient();
    const createdPropMap = new Map<string, string>();
    const payloads = [];

    for (const item of items) {
      let propertyId = item.property_id || null;
      const address = item.address?.trim() || 'Διεύθυνση προς συμπλήρωση';

      if (item.savePropertyToClient && item.client_id && !propertyId && item.address?.trim()) {
        const key = `${item.client_id}::${item.property_name.trim().toLowerCase()}`;
        if (createdPropMap.has(key)) {
          propertyId = createdPropMap.get(key) ?? null;
        } else {
          const { data: newProp } = await supabase
            .from('cleaning_properties')
            .insert({
              client_id: item.client_id,
              name: item.property_name.trim(),
              address: item.address.trim(),
              area: item.area?.trim() || null,
              floor: item.floor?.trim() || null,
              access_code: item.access_code?.trim() || null,
              entry_instructions: item.entry_instructions?.trim() || null,
              cleaning_instructions: item.cleaning_instructions?.trim() || null,
            })
            .select('id')
            .single();

          if (newProp?.id) {
            propertyId = newProp.id;
            createdPropMap.set(key, newProp.id);
          }
        }
      }

      payloads.push({
        category: item.category,
        client_id: item.client_id || null,
        property_id: propertyId,
        client_name: item.client_name?.trim() || 'Πελάτης SabeeApp',
        client_phone: item.client_phone?.trim() || null,
        property_name: item.property_name.trim(),
        address,
        area: item.area?.trim() || null,
        floor: item.floor?.trim() || null,
        access_code: item.access_code?.trim() || null,
        entry_instructions: item.entry_instructions?.trim() || null,
        cleaning_instructions: item.cleaning_instructions?.trim() || null,
        scheduled_date: item.scheduled_date,
        scheduled_time: item.scheduled_time?.trim() || '11:00 - 14:00',
        status: 'scheduled' as const,
        priority: item.priority || 'normal',
        cleaner_name: item.cleaner_name?.trim() || null,
        driver_name: item.driver_name?.trim() || null,
        linen_requirements: item.linen_requirements?.trim() || null,
        special_notes: item.special_notes?.trim() || null,
        price: item.price != null && !isNaN(Number(item.price)) ? Number(item.price) : null,
        updated_at: now,
      });
    }

    const { data: inserted, error } = await supabase
      .from('cleaning_records')
      .insert(payloads)
      .select();

    if (!error && inserted) {
      revalidatePath('/admin/cleanings');
      revalidatePath('/admin/cleanings/airbnb');
      revalidatePath('/admin/cleanings/hotels');
      revalidatePath('/admin/cleanings/clients');
      revalidatePath('/admin');
      return { success: true, data: inserted as CleaningRecord[] };
    }
  } catch {
    // fallback to JSON store
  }

  const store = await readFallbackStore();
  const createdPropMap = new Map<string, string>();
  const createdRecords: CleaningRecord[] = [];

  for (const item of items) {
    let propertyId = item.property_id || null;
    const address = item.address?.trim() || 'Διεύθυνση προς συμπλήρωση';

    if (item.savePropertyToClient && item.client_id && !propertyId && item.address?.trim()) {
      const key = `${item.client_id}::${item.property_name.trim().toLowerCase()}`;
      if (createdPropMap.has(key)) {
        propertyId = createdPropMap.get(key) ?? null;
      } else {
        const clientIdx = store.clients.findIndex((c) => c.id === item.client_id);
        if (clientIdx !== -1) {
          const newPropId = crypto.randomUUID();
          const newProp: CleaningProperty = {
            id: newPropId,
            client_id: item.client_id,
            name: item.property_name.trim(),
            address: item.address.trim(),
            area: item.area?.trim() || '',
            floor: item.floor?.trim() || '',
            access_code: item.access_code?.trim() || '',
            entry_instructions: item.entry_instructions?.trim() || '',
            cleaning_instructions: item.cleaning_instructions?.trim() || '',
            created_at: now,
            updated_at: now,
          };
          if (!store.clients[clientIdx].properties) {
            store.clients[clientIdx].properties = [];
          }
          store.clients[clientIdx].properties!.push(newProp);
          propertyId = newPropId;
          createdPropMap.set(key, newPropId);
        }
      }
    }

    const record: CleaningRecord = {
      id: crypto.randomUUID(),
      category: item.category,
      client_id: item.client_id || null,
      property_id: propertyId,
      client_name: item.client_name?.trim() || 'Πελάτης SabeeApp',
      client_phone: item.client_phone?.trim() || undefined,
      property_name: item.property_name.trim(),
      address,
      area: item.area?.trim() || undefined,
      floor: item.floor?.trim() || undefined,
      access_code: item.access_code?.trim() || undefined,
      entry_instructions: item.entry_instructions?.trim() || undefined,
      cleaning_instructions: item.cleaning_instructions?.trim() || undefined,
      scheduled_date: item.scheduled_date,
      scheduled_time: item.scheduled_time?.trim() || '11:00 - 14:00',
      status: 'scheduled',
      priority: item.priority || 'normal',
      cleaner_name: item.cleaner_name?.trim() || undefined,
      driver_name: item.driver_name?.trim() || undefined,
      linen_requirements: item.linen_requirements?.trim() || undefined,
      special_notes: item.special_notes?.trim() || undefined,
      price: item.price != null && !isNaN(Number(item.price)) ? Number(item.price) : null,
      created_at: now,
      updated_at: now,
    };

    createdRecords.push(record);
    store.cleanings.unshift(record);
  }

  await writeFallbackStore(store);
  revalidatePath('/admin/cleanings');
  revalidatePath('/admin/cleanings/airbnb');
  revalidatePath('/admin/cleanings/hotels');
  revalidatePath('/admin/cleanings/clients');
  revalidatePath('/admin');
  return { success: true, data: createdRecords };
}

// ──────────────────────────────────────────────────────────────
// SABEEAPP BULK IMPORT ACTION
// ──────────────────────────────────────────────────────────────

function findExistingSabeeRecord(records: CleaningRecord[], item: SabeeImportItem): CleaningRecord | undefined {
  const tag = `[SabeeApp #${item.reservation_id}]`;
  const byTag = records.find((r) => r.special_notes?.includes(tag));
  if (byTag) return byTag;

  const targetName = item.property_name.trim().toLowerCase();
  return records.find(
    (r) =>
      r.status !== 'cancelled' &&
      r.scheduled_date === item.scheduled_date &&
      r.property_name.trim().toLowerCase() === targetName
  );
}

function hasImportableChanges(existing: CleaningRecord, item: SabeeImportItem): boolean {
  const norm = (val?: string | null) => (val ?? '').trim();
  return (
    existing.status === 'cancelled' ||
    existing.scheduled_date !== item.scheduled_date ||
    norm(existing.scheduled_time) !== norm(item.scheduled_time) ||
    existing.priority !== item.priority ||
    norm(existing.linen_requirements) !== norm(item.linen_requirements) ||
    norm(existing.special_notes) !== norm(item.special_notes) ||
    (!!item.property_id && (existing.property_id ?? null) !== item.property_id) ||
    (!!norm(item.address) && norm(existing.address) !== norm(item.address)) ||
    (!!norm(item.area) && norm(existing.area) !== norm(item.area)) ||
    (!!norm(item.floor) && norm(existing.floor) !== norm(item.floor)) ||
    (!!norm(item.access_code) && norm(existing.access_code) !== norm(item.access_code)) ||
    (!!norm(item.entry_instructions) && norm(existing.entry_instructions) !== norm(item.entry_instructions)) ||
    (!!norm(item.cleaning_instructions) && norm(existing.cleaning_instructions) !== norm(item.cleaning_instructions))
  );
}

function buildImportPayload(
  category: CleaningCategory,
  clientId: string | null,
  clientName: string,
  clientPhone: string | null,
  item: SabeeImportItem,
  status: CleaningStatus,
  now: string,
  existing?: CleaningRecord
) {
  return {
    category,
    client_id: clientId ?? existing?.client_id ?? null,
    property_id: item.property_id || existing?.property_id || null,
    client_name: clientName,
    client_phone: clientPhone ?? existing?.client_phone ?? null,
    property_name: item.property_name,
    address: item.address || existing?.address || item.property_name,
    area: item.area || existing?.area || null,
    floor: item.floor || existing?.floor || null,
    access_code: item.access_code || existing?.access_code || null,
    entry_instructions: item.entry_instructions || existing?.entry_instructions || null,
    cleaning_instructions: item.cleaning_instructions || existing?.cleaning_instructions || null,
    scheduled_date: item.scheduled_date,
    scheduled_time: item.scheduled_time || null,
    status,
    priority: item.priority || 'normal',
    linen_requirements: item.linen_requirements || null,
    special_notes: item.special_notes || null,
    updated_at: now,
  };
}

function findRecordsToCancel(records: CleaningRecord[], cancelledReservationIds: string[]): CleaningRecord[] {
  if (cancelledReservationIds.length === 0) return [];
  return records.filter((r) => {
    if (r.status === 'completed' || r.status === 'cancelled') return false;
    return cancelledReservationIds.some((resId) => r.special_notes?.includes(`[SabeeApp #${resId}]`));
  });
}

export async function importSabeeAppCleanings(params: {
  category: CleaningCategory;
  client_id?: string | null;
  client_name: string;
  client_phone?: string;
  items: SabeeImportItem[];
  cancelledReservationIds?: string[];
}): Promise<ActionResult<SabeeImportResult>> {
  await requireAdmin();

  const clientName = params.client_name.trim();
  if (!clientName) {
    return { success: false, error: 'Το όνομα πελάτη είναι υποχρεωτικό.' };
  }
  if (!params.items || params.items.length === 0) {
    return { success: false, error: 'Δεν επιλέχθηκαν καθαρισμοί για εισαγωγή.' };
  }

  const clientId = params.client_id || null;
  const clientPhone = params.client_phone?.trim() || null;
  const cancelledResIds = params.cancelledReservationIds ?? [];
  const now = new Date().toISOString();

  const created: CleaningRecord[] = [];
  const updated: CleaningRecord[] = [];
  const cancelledIds: string[] = [];
  let skippedCount = 0;

  try {
    const supabase = createAdminClient();
    const { data: existingRows, error: fetchErr } = await supabase
      .from('cleaning_records')
      .select('*')
      .eq('category', params.category);

    if (!fetchErr && existingRows) {
      const records = existingRows as CleaningRecord[];

      for (const item of params.items) {
        const existing = findExistingSabeeRecord(records, item);
        if (existing) {
          if (!hasImportableChanges(existing, item)) {
            skippedCount++;
            continue;
          }
          const nextStatus: CleaningStatus = existing.status === 'cancelled' ? 'scheduled' : existing.status;
          const payload = buildImportPayload(params.category, clientId, clientName, clientPhone, item, nextStatus, now, existing);
          const { data: updatedRow, error: updErr } = await supabase
            .from('cleaning_records')
            .update(payload)
            .eq('id', existing.id)
            .select()
            .single();

          if (!updErr && updatedRow) {
            updated.push(updatedRow as CleaningRecord);
          }
        } else {
          const payload = buildImportPayload(params.category, clientId, clientName, clientPhone, item, 'scheduled', now);
          const { data: createdRow, error: insErr } = await supabase
            .from('cleaning_records')
            .insert(payload)
            .select()
            .single();

          if (!insErr && createdRow) {
            const rec = createdRow as CleaningRecord;
            created.push(rec);
            records.push(rec);
          }
        }
      }

      for (const rec of findRecordsToCancel(records, cancelledResIds)) {
        const { error: cancelErr } = await supabase
          .from('cleaning_records')
          .update({ status: 'cancelled', updated_at: now })
          .eq('id', rec.id);
        if (!cancelErr) {
          cancelledIds.push(rec.id);
        }
      }

      revalidatePath('/admin/cleanings');
      revalidatePath('/admin/cleanings/airbnb');
      revalidatePath('/admin/cleanings/hotels');
      return { success: true, data: { created, updated, cancelledIds, skippedCount } };
    }
  } catch {
    // Fallback to local JSON store
  }

  const store = await readFallbackStore();
  const categoryRecords = store.cleanings.filter((c) => c.category === params.category);

  for (const item of params.items) {
    const existing = findExistingSabeeRecord(categoryRecords, item);
    if (existing) {
      if (!hasImportableChanges(existing, item)) {
        skippedCount++;
        continue;
      }
      const nextStatus: CleaningStatus = existing.status === 'cancelled' ? 'scheduled' : existing.status;
      const idx = store.cleanings.findIndex((c) => c.id === existing.id);
      if (idx !== -1) {
        const mergedPayload = buildImportPayload(params.category, clientId, clientName, clientPhone, item, nextStatus, now, existing);
        const merged: CleaningRecord = {
          ...store.cleanings[idx],
          ...mergedPayload,
          client_phone: mergedPayload.client_phone ?? undefined,
          area: mergedPayload.area ?? undefined,
          floor: mergedPayload.floor ?? undefined,
          access_code: mergedPayload.access_code ?? undefined,
          entry_instructions: mergedPayload.entry_instructions ?? undefined,
          cleaning_instructions: mergedPayload.cleaning_instructions ?? undefined,
          scheduled_time: mergedPayload.scheduled_time ?? undefined,
          linen_requirements: mergedPayload.linen_requirements ?? undefined,
          special_notes: mergedPayload.special_notes ?? undefined,
        };
        store.cleanings[idx] = merged;
        updated.push(merged);
      }
    } else {
      const rec: CleaningRecord = {
        id: crypto.randomUUID(),
        category: params.category,
        client_id: clientId,
        property_id: item.property_id || null,
        client_name: clientName,
        client_phone: clientPhone ?? undefined,
        property_name: item.property_name,
        address: item.address,
        area: item.area || undefined,
        floor: item.floor || undefined,
        access_code: item.access_code || undefined,
        entry_instructions: item.entry_instructions || undefined,
        cleaning_instructions: item.cleaning_instructions || undefined,
        scheduled_date: item.scheduled_date,
        scheduled_time: item.scheduled_time || undefined,
        status: 'scheduled',
        priority: item.priority || 'normal',
        linen_requirements: item.linen_requirements || undefined,
        special_notes: item.special_notes || undefined,
        created_at: now,
        updated_at: now,
      };
      store.cleanings.unshift(rec);
      categoryRecords.push(rec);
      created.push(rec);
    }
  }

  for (const rec of findRecordsToCancel(categoryRecords, cancelledResIds)) {
    const idx = store.cleanings.findIndex((c) => c.id === rec.id);
    if (idx !== -1) {
      store.cleanings[idx] = { ...store.cleanings[idx], status: 'cancelled', updated_at: now };
      cancelledIds.push(rec.id);
    }
  }

  await writeFallbackStore(store);
  revalidatePath('/admin/cleanings');
  revalidatePath('/admin/cleanings/airbnb');
  revalidatePath('/admin/cleanings/hotels');
  return { success: true, data: { created, updated, cancelledIds, skippedCount } };
}
