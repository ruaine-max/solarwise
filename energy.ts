export type ApplianceCategory =
  | "air_conditioner" | "refrigerator" | "freezer" | "water_heater"
  | "water_pump" | "pressure_pump" | "electric_stove" | "microwave"
  | "kettle" | "washing_machine" | "dryer" | "television"
  | "computer" | "lighting" | "fan" | "other";

export type AcType = "conventional" | "inverter" | "solar_dc" | "solar_hybrid";

export interface Appliance {
  id: string;
  name: string;
  category: ApplianceCategory;
  quantity: number;
  watts: number;
  hoursPerDay: number;
  daysPerMonth: number;
  essential: boolean;
  /** Can run at the same time as other appliances (counts toward inverter size). Default true. */
  simultaneous?: boolean;
  acType?: AcType;
  btu?: number;
}

export interface ApplianceEstimate extends Appliance {
  dailyKwh: number;
  monthlyKwh: number;
}

export const categoryLabels: Record<ApplianceCategory, string> = {
  air_conditioner: "Air conditioning", refrigerator: "Refrigerator",
  freezer: "Freezer", water_heater: "Water heater", water_pump: "Water pump",
  pressure_pump: "Pressure pump", electric_stove: "Electric stove",
  microwave: "Microwave", kettle: "Kettle", washing_machine: "Washing machine",
  dryer: "Clothes dryer", television: "Television", computer: "Computer",
  lighting: "Lighting", fan: "Fan", other: "Other appliance"
};

// Starting estimates only. Replace/extend with a researched appliance library.
// For cyclic appliances, watts are treated as average operating draw, not nameplate maximum.
export const defaults: Record<ApplianceCategory, { watts: number; hours: number }> = {
  air_conditioner: { watts: 1000, hours: 8 },
  refrigerator: { watts: 150, hours: 8 },
  freezer: { watts: 120, hours: 8 },
  water_heater: { watts: 3000, hours: 1 },
  water_pump: { watts: 750, hours: 1 },
  pressure_pump: { watts: 750, hours: 1 },
  electric_stove: { watts: 2000, hours: 1 },
  microwave: { watts: 1200, hours: 0.25 },
  kettle: { watts: 1800, hours: 0.15 },
  washing_machine: { watts: 500, hours: 0.5 },
  dryer: { watts: 2500, hours: 0.5 },
  television: { watts: 100, hours: 5 },
  computer: { watts: 150, hours: 6 },
  lighting: { watts: 100, hours: 5 },
  fan: { watts: 60, hours: 8 },
  other: { watts: 100, hours: 2 }
};

export const acWatts: Record<AcType, Record<number, number>> = {
  conventional: { 9000: 900, 12000: 1200, 18000: 1800, 24000: 2400, 30000: 3000, 36000: 3600 },
  inverter: { 9000: 650, 12000: 850, 18000: 1250, 24000: 1650, 30000: 2100, 36000: 2500 },
  solar_dc: { 9000: 500, 12000: 700, 18000: 1050, 24000: 1400, 30000: 1750, 36000: 2100 },
  solar_hybrid: { 9000: 550, 12000: 750, 18000: 1100, 24000: 1450, 30000: 1800, 36000: 2200 }
};

export function estimateAppliance(a: Appliance): ApplianceEstimate {
  const dailyKwh = a.watts * a.quantity * a.hoursPerDay / 1000;
  return { ...a, dailyKwh, monthlyKwh: dailyKwh * a.daysPerMonth };
}

export function calculateAssessment(appliances: Appliance[], peakSunHours = 4.5) {
  const estimates = appliances.map(estimateAppliance);
  const monthlyKwh = estimates.reduce((sum, a) => sum + a.monthlyKwh, 0);
  const dailyKwh = monthlyKwh / 30;
  const essentialDailyKwh = estimates
    .filter(a => a.essential)
    .reduce((sum, a) => sum + a.dailyKwh, 0);

  // Early planning estimates, not an installation design.
  const pvKw = dailyKwh / (peakSunHours * 0.80);
  const essentialBackupKwh = essentialDailyKwh * 0.5; // 12-hour default
  const batteryUsableKwh = Math.max(dailyKwh * 0.5, essentialBackupKwh);
  const batteryNominalKwh = batteryUsableKwh / 0.80; // assumes 80% usable capacity

  return {
    estimates, monthlyKwh, dailyKwh, essentialDailyKwh,
    pvKw, essentialBackupKwh, batteryUsableKwh, batteryNominalKwh
  };
}

/**
 * Starting-surge multipliers (peak start draw / running watts). Rule-of-thumb engineering
 * values used only to size the inverter. Check your appliance label or datasheet
 * (locked-rotor amps) for real figures.
 */
export const surgeMultiplier = (a: Appliance): number => {
  if (a.category === "air_conditioner") return a.acType === "conventional" ? 3 : 1.5;
  switch (a.category) {
    case "refrigerator": case "freezer": case "water_pump": case "pressure_pump": return 3;
    case "washing_machine": return 2;
    case "fan": return 1.5;
    default: return 1;
  }
};
