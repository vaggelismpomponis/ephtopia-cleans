'use client';

import type { CleaningProperty } from '@/lib/types/cleanings';
import { getKnownBuilding } from '@/lib/cleanings/buildingLabels';

export interface RoomMappingValue {
  propertyId: string | null;
  manualAddress: string;
}

interface SabeeAppRoomMapperProps {
  rooms: string[];
  properties: CleaningProperty[];
  mappings: Record<string, RoomMappingValue>;
  onChangeMapping: (roomName: string, value: RoomMappingValue) => void;
}

export function SabeeAppRoomMapper({
  rooms,
  properties,
  mappings,
  onChangeMapping,
}: SabeeAppRoomMapperProps) {
  if (rooms.length === 0) return null;

  return (
    <section className="space-y-2.5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
        <h3 className="text-xs font-bold uppercase tracking-wider text-navy">
          Αντιστοίχιση Δωματίων ({rooms.length})
        </h3>
        <span className="text-xs text-muted">
          Συνδέστε με αποθηκευμένο κατάλυμα ή ορίστε διεύθυνση
        </span>
      </div>

      <div className="space-y-2">
        {rooms.map((roomName) => {
          const current = mappings[roomName] ?? { propertyId: null, manualAddress: roomName };
          const isMatched = !!current.propertyId;
          const building = getKnownBuilding(roomName);

          return (
            <div
              key={roomName}
              className="p-3 bg-warm-white border border-border rounded-lg space-y-2"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  {building && (
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${building.dotClass}`}
                      aria-hidden="true"
                    />
                  )}
                  <span className="text-xs font-semibold text-navy break-words">
                    {building ? building.label : roomName}
                  </span>
                  {building && (
                    <span className="text-[11px] text-muted truncate">· {roomName}</span>
                  )}
                </div>
                <span
                  className={`text-[11px] font-semibold shrink-0 ${
                    isMatched ? 'text-teal-dark' : 'text-muted'
                  }`}
                >
                  {isMatched ? 'Αντιστοιχίστηκε' : 'Χειροκίνητη διεύθυνση'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  aria-label={`Αντιστοίχιση για ${roomName}`}
                  value={current.propertyId ?? ''}
                  onChange={(e) => {
                    const nextId = e.target.value || null;
                    onChangeMapping(roomName, {
                      propertyId: nextId,
                      manualAddress: current.manualAddress || roomName,
                    });
                  }}
                  className="w-full min-h-9 px-2.5 py-1.5 bg-white border border-border rounded-md text-xs text-navy focus:outline-none focus:border-teal"
                >
                  <option value="">Νέο / Χειροκίνητη διεύθυνση</option>
                  {properties.map((prop) => (
                    <option key={prop.id} value={prop.id}>
                      {prop.name} — {prop.address}
                    </option>
                  ))}
                </select>

                {!isMatched && (
                  <input
                    type="text"
                    aria-label={`Διεύθυνση για ${roomName}`}
                    value={current.manualAddress}
                    onChange={(e) =>
                      onChangeMapping(roomName, {
                        propertyId: null,
                        manualAddress: e.target.value,
                      })
                    }
                    placeholder="Οδός & αριθμός (π.χ. Ερμού 45)"
                    className="w-full min-h-9 px-2.5 py-1.5 bg-white border border-border rounded-md text-xs text-navy placeholder:text-muted-light focus:outline-none focus:border-teal"
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
