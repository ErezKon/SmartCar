import { getDatabase } from '../db/database';
import { SaicRepository } from '../db/repositories/saic.repository';
import type { SaicChargingSession, SaicChargingStats } from '../db/repositories/saic.repository';
import { getVehicleStatus, getChargingData } from './vehicles';
import { resolveRawMileage } from './normalize';
import { logger } from '../utils/logger';

/** MG4 X Range usable battery capacity */
const BATTERY_CAPACITY_KWH = 77;

/** Convert SOC percentage to kWh based on battery capacity */
export function socToKwh(socPct: number): number {
  return +(socPct * BATTERY_CAPACITY_KWH / 100).toFixed(3);
}

/**
 * Start a charging session for a VIN.
 * Live-fetches vehicle status + charging data to get current SOC and odometer.
 * Guards against duplicate active sessions.
 */
export async function startChargingSession(vin: string): Promise<SaicChargingSession> {
  const db = await getDatabase();
  const repo = new SaicRepository(db);

  // Guard: only one active session per VIN
  const existing = repo.getActiveSession(vin);
  if (existing) {
    throw Object.assign(
      new Error('A charging session is already active for this vehicle'),
      { statusCode: 409 }
    );
  }

  // Live-fetch current data (car should be awake during charging)
  const [statusData, chargingData] = await Promise.all([
    getVehicleStatus(vin, true).catch(err => {
      logger.warn(`charging-sessions: failed to fetch vehicle status: ${err.message}`);
      return null;
    }),
    getChargingData(vin, true).catch(err => {
      logger.warn(`charging-sessions: failed to fetch charging data: ${err.message}`);
      return null;
    }),
  ]);

  // Extract SOC from charging data (raw * 0.1 = percentage)
  const socRaw = chargingData?.chrgMgmtData?.bmsPackSOCDsp;
  if (socRaw === undefined || socRaw === null) {
    throw new Error('Could not read current SOC from vehicle. Is the car awake?');
  }
  const socPct = +(socRaw * 0.1).toFixed(1);
  const batteryKwh = socToKwh(socPct);

  // Extract odometer — basicVehicleStatus.mileage is uint16 and saturates at
  // 65535 (6553.5 km).  Fall back to rvsChargeStatus.mileage which is wider.
  const rawMileage = resolveRawMileage(
    statusData?.basicVehicleStatus?.mileage,
    chargingData?.rvsChargeStatus?.mileage,
  );
  if (rawMileage === undefined) {
    throw new Error('Could not read odometer from vehicle. Is the car awake?');
  }
  const odometerKm = +(rawMileage * 0.1).toFixed(1);

  const session = repo.createChargingSession(vin, socPct, batteryKwh, odometerKm);
  logger.info(`Charging session started for VIN ${vin.slice(0, 6)}... | SOC: ${socPct}% | Odometer: ${odometerKm} km`);

  return session;
}

/**
 * Stop (complete) the active charging session for a VIN.
 * Live-fetches current data, calculates energy added and efficiency since last charge.
 */
export async function stopChargingSession(vin: string): Promise<SaicChargingSession> {
  const db = await getDatabase();
  const repo = new SaicRepository(db);

  const active = repo.getActiveSession(vin);
  if (!active) {
    throw Object.assign(
      new Error('No active charging session for this vehicle'),
      { statusCode: 404 }
    );
  }

  // Live-fetch current data
  const [statusData, chargingData] = await Promise.all([
    getVehicleStatus(vin, true).catch(err => {
      logger.warn(`charging-sessions: failed to fetch vehicle status on stop: ${err.message}`);
      return null;
    }),
    getChargingData(vin, true).catch(err => {
      logger.warn(`charging-sessions: failed to fetch charging data on stop: ${err.message}`);
      return null;
    }),
  ]);

  // Extract end SOC
  const socRaw = chargingData?.chrgMgmtData?.bmsPackSOCDsp;
  if (socRaw === undefined || socRaw === null) {
    throw new Error('Could not read current SOC from vehicle. Is the car awake?');
  }
  const endSocPct = +(socRaw * 0.1).toFixed(1);
  const endBatteryKwh = socToKwh(endSocPct);

  // Extract end odometer — same uint16 saturation fallback as start
  const rawMileage = resolveRawMileage(
    statusData?.basicVehicleStatus?.mileage,
    chargingData?.rvsChargeStatus?.mileage,
  );
  if (rawMileage === undefined) {
    throw new Error('Could not read odometer from vehicle. Is the car awake?');
  }
  const endOdometerKm = +(rawMileage * 0.1).toFixed(1);

  // Calculate energy added during this session
  const energyAddedKwh = +(endBatteryKwh - active.start_battery_kwh).toFixed(3);

  // Calculate distance and energy used since last completed session
  let distanceSinceLastKm: number | null = null;
  let energyUsedSinceLastKwh: number | null = null;
  let efficiencyKwhPer100km: number | null = null;

  const lastCompleted = repo.getLastCompletedSession(vin);
  if (lastCompleted?.end_odometer_km != null && lastCompleted?.end_battery_kwh != null) {
    distanceSinceLastKm = +(active.start_odometer_km - lastCompleted.end_odometer_km).toFixed(1);
    energyUsedSinceLastKwh = +(lastCompleted.end_battery_kwh - active.start_battery_kwh).toFixed(3);

    // Only calculate efficiency if meaningful distance was driven
    if (distanceSinceLastKm > 0 && energyUsedSinceLastKwh > 0) {
      efficiencyKwhPer100km = +((energyUsedSinceLastKwh / distanceSinceLastKm) * 100).toFixed(1);
    }
  }

  repo.completeChargingSession(
    active.id,
    endSocPct,
    endBatteryKwh,
    endOdometerKm,
    energyAddedKwh,
    distanceSinceLastKm,
    energyUsedSinceLastKwh,
    efficiencyKwhPer100km
  );

  logger.info(
    `Charging session completed for VIN ${vin.slice(0, 6)}... | ` +
    `SOC: ${active.start_soc_pct}% -> ${endSocPct}% | ` +
    `Energy added: ${energyAddedKwh} kWh | ` +
    `Efficiency: ${efficiencyKwhPer100km != null ? efficiencyKwhPer100km + ' kWh/100km' : 'N/A (first session)'}`
  );

  // Return the updated session
  const sessions = repo.getChargingSessions(vin, 1, 0);
  return sessions[0] || active;
}

/** List charging sessions for a VIN (paginated) */
export async function getChargingSessions(
  vin: string,
  limit = 50,
  offset = 0
): Promise<SaicChargingSession[]> {
  const db = await getDatabase();
  const repo = new SaicRepository(db);
  return repo.getChargingSessions(vin, limit, offset);
}

/** Get aggregate charging stats for a VIN */
export async function getChargingStats(vin: string): Promise<SaicChargingStats> {
  const db = await getDatabase();
  const repo = new SaicRepository(db);
  return repo.getChargingStats(vin);
}

/** Get the active charging session for a VIN (if any) */
export async function getActiveChargingSession(vin: string): Promise<SaicChargingSession | null> {
  const db = await getDatabase();
  const repo = new SaicRepository(db);
  return repo.getActiveSession(vin);
}

/** Editable fields that a user may update on a session */
const ALLOWED_FIELDS = new Set([
  'start_soc_pct', 'end_soc_pct',
  'start_battery_kwh', 'end_battery_kwh',
  'energy_added_kwh',
  'start_odometer_km', 'end_odometer_km',
  'distance_since_last_charge_km',
  'energy_used_since_last_charge_kwh',
  'efficiency_kwh_per_100km',
]);

/**
 * Update a charging session's fields and optionally recalculate derived values.
 * When recalculate=true the efficiency is recomputed from the (possibly updated)
 * start/end values and the previous completed session.
 */
export async function updateChargingSession(
  id: number,
  vin: string,
  fields: Record<string, number | null>,
  recalculate: boolean
): Promise<SaicChargingSession | null> {
  const db = await getDatabase();
  const repo = new SaicRepository(db);

  const session = repo.getChargingSessionById(id);
  if (!session || session.vin !== vin) return null;

  // Filter to only allowed fields
  const sanitized: Record<string, number | null> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (ALLOWED_FIELDS.has(k)) {
      sanitized[k] = v;
    }
  }

  // Apply the raw field updates first
  if (Object.keys(sanitized).length > 0) {
    repo.updateChargingSession(id, sanitized);
  }

  if (recalculate) {
    // Re-read the session after the raw update
    const updated = repo.getChargingSessionById(id)!;

    // Recalculate energy_added from SOC-derived kWh
    const startKwh = updated.start_battery_kwh ?? socToKwh(updated.start_soc_pct);
    const endKwh = updated.end_battery_kwh ?? (updated.end_soc_pct != null ? socToKwh(updated.end_soc_pct) : null);

    let energyAdded: number | null = null;
    if (endKwh != null) {
      energyAdded = +(endKwh - startKwh).toFixed(3);
    }

    // Recalculate distance and efficiency using previous session
    let distance: number | null = null;
    let energyUsed: number | null = null;
    let efficiency: number | null = null;

    const prev = repo.getPreviousCompletedSession(vin, id);
    if (prev?.end_odometer_km != null && prev?.end_battery_kwh != null) {
      distance = +(updated.start_odometer_km - prev.end_odometer_km).toFixed(1);
      energyUsed = +(prev.end_battery_kwh - updated.start_battery_kwh).toFixed(3);

      if (distance > 0 && energyUsed > 0) {
        efficiency = +((energyUsed / distance) * 100).toFixed(1);
      }
    }

    repo.updateChargingSession(id, {
      start_battery_kwh: startKwh,
      end_battery_kwh: endKwh,
      energy_added_kwh: energyAdded,
      distance_since_last_charge_km: distance,
      energy_used_since_last_charge_kwh: energyUsed,
      efficiency_kwh_per_100km: efficiency,
    });

    logger.info(
      `Charging session ${id} recalculated for VIN ${vin.slice(0, 6)}... | ` +
      `Energy added: ${energyAdded} kWh | Distance: ${distance} km | Efficiency: ${efficiency ?? 'N/A'} kWh/100km`
    );
  }

  return repo.getChargingSessionById(id);
}

/** Delete a charging session by ID */
export async function deleteChargingSession(id: number): Promise<boolean> {
  const db = await getDatabase();
  const repo = new SaicRepository(db);
  return repo.deleteChargingSession(id);
}
