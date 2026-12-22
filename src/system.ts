// Solar system recommendation engine: off-grid and hybrid, side by side.
import { estimateAppliance, surgeMultiplier } from "./energy";
import type { Appliance } from "./energy";
import { calculateBill } from "./tariffs";
import type { Tariff } from "./tariffs";

export type BackupScope = "essential" | "essential_ac" | "whole";

export interface SystemInputs {
  /** Multiplier that makes the appliance list match the real bill (1 = no calibration). */
  usageScale: number;
  /** Net PV output per kW of panels per day (kWh/kWp/day), already net of PV system losses. */
  yieldKwhPerKwpDay: number | null;
  depthOfDischarge: number; // usable fraction of battery, e.g. 0.8
  batteryEfficiency: number; // round-trip, e.g. 0.9
  offgridAutonomyDays: number;
  /** Share of monthly consumption the hybrid solar should offset, 0–1. */
  offsetTarget: number;
  backupHours: number;
  backupScope: BackupScope;
  /** Prices in the tariff's currency. null = not known yet. */
  pricePerKwPv: number | null;
  pricePerKwInverter: number | null;
  pricePerKwhBattery: number | null;
}

/** Fraction of solar energy assumed to pass through the battery (round-trip losses apply to it). */
const BATTERY_SHARE_OFFGRID = 0.7;
const BATTERY_SHARE_HYBRID = 0.5;
const INVERTER_HEADROOM = 1.2; // continuous rating ≥ 120% of simultaneous running load
const INVERTER_SURGE_CAPABILITY = 2; // inverters typically ride through ~2× rating briefly

const ceilTo = (n: number, step: number) => Math.ceil(n / step - 1e-9) * step;

export interface LoadSummary {
  runningWatts: number; // simultaneous running load
  surgeExtraWatts: number; // extra draw while the largest motor starts
  peakWatts: number;
  dailyKwh: number;
  count: number;
}

export function summariseLoads(appliances: Appliance[], scale: number): LoadSummary {
  let running = 0;
  let surgeExtra = 0;
  let daily = 0;
  for (const a of appliances) {
    daily += (estimateAppliance(a).monthlyKwh / 30) * scale;
    if (a.simultaneous === false) continue;
    running += a.watts * a.quantity;
    surgeExtra = Math.max(surgeExtra, (surgeMultiplier(a) - 1) * a.watts);
  }
  return { runningWatts: running, surgeExtraWatts: surgeExtra, peakWatts: running + surgeExtra, dailyKwh: daily, count: appliances.length };
}

export function inverterKw(load: LoadSummary): number {
  if (load.count === 0 || load.runningWatts <= 0) return 0;
  const byContinuous = load.runningWatts * INVERTER_HEADROOM;
  const bySurge = load.peakWatts / INVERTER_SURGE_CAPABILITY;
  return ceilTo(Math.max(byContinuous, bySurge) / 1000, 0.5);
}

export interface Costs {
  pv: number | null;
  inverter: number | null;
  battery: number | null;
  /** Only set when every price needed is known. */
  total: number | null;
}

export interface OffGridDesign {
  pvKw: number;
  inverterKw: number;
  batteryKwh: number;
  batteryUsableKwh: number;
  dailyGenerationKwh: number;
  autonomyDays: number;
  dailyUseKwh: number;
  load: LoadSummary;
  costs: Costs;
  /** Whole grid bill avoided by disconnecting (per year). */
  annualSavings: number | null;
  paybackYears: number | null;
}

export interface HybridDesign {
  pvKw: number;
  inverterKw: number;
  batteryKwh: number;
  batteryUsableKwh: number;
  dailyGenerationKwh: number;
  backedUpLabel: string;
  backedUpCount: number;
  backedUpDailyKwh: number;
  backupHours: number; // hours the battery alone carries the backed-up loads
  load: LoadSummary;
  offsetKwhPerMonth: number;
  costs: Costs;
  annualSavings: number | null;
  monthlySavings: number | null;
  paybackYears: number | null;
}

export interface SystemRecommendation {
  ready: boolean;
  missing: string | null;
  allLoad: LoadSummary;
  offgrid: OffGridDesign | null;
  hybrid: HybridDesign | null;
}

function costs(pvKw: number, invKw: number, battKwh: number, inp: SystemInputs): Costs {
  const pv = inp.pricePerKwPv !== null ? pvKw * inp.pricePerKwPv : null;
  const inverter = inp.pricePerKwInverter !== null ? invKw * inp.pricePerKwInverter : null;
  const battery = inp.pricePerKwhBattery !== null ? battKwh * inp.pricePerKwhBattery : null;
  const total = pv !== null && inverter !== null && battery !== null ? pv + inverter + battery : null;
  return { pv, inverter, battery, total };
}

export const scopeLabels: Record<BackupScope, string> = {
  essential: "Essential appliances only (the ones you ticked)",
  essential_ac: "Essentials + air conditioning",
  whole: "Whole house"
};

export function recommendSystems(appliances: Appliance[], inp: SystemInputs, tariff: Tariff | null): SystemRecommendation {
  const allLoad = summariseLoads(appliances, inp.usageScale);
  if (appliances.length === 0 || allLoad.dailyKwh <= 0) {
    return { ready: false, missing: "Add at least one appliance to size a system.", allLoad, offgrid: null, hybrid: null };
  }
  if (inp.yieldKwhPerKwpDay === null || inp.yieldKwhPerKwpDay <= 0) {
    return {
      ready: false,
      missing: "Enter your local solar yield (kWh per kW of panels per day) in the assumptions. Look it up for your location at globalsolaratlas.info.",
      allLoad, offgrid: null, hybrid: null
    };
  }
  const y = inp.yieldKwhPerKwpDay;
  const dodEff = inp.depthOfDischarge * inp.batteryEfficiency;
  const monthlyKwh = allLoad.dailyKwh * 30;
  const currentBill = tariff ? calculateBill(tariff, monthlyKwh) : null;

  // ---------- Off-grid ----------
  // Battery = Daily usage × Backup days ÷ (Usable DoD × Efficiency)
  const offBatteryNominal = ceilTo((allLoad.dailyKwh * inp.offgridAutonomyDays) / dodEff, 0.5);
  const offFactor = 1 - BATTERY_SHARE_OFFGRID * (1 - inp.batteryEfficiency);
  const offPv = ceilTo(allLoad.dailyKwh / (y * offFactor), 0.1);
  const offInv = inverterKw(allLoad);
  const offCosts = costs(offPv, offInv, offBatteryNominal, inp);
  const offAnnual = currentBill ? currentBill.annual : null;
  const offgrid: OffGridDesign = {
    pvKw: offPv,
    inverterKw: offInv,
    batteryKwh: offBatteryNominal,
    batteryUsableKwh: offBatteryNominal * inp.depthOfDischarge,
    dailyGenerationKwh: offPv * y,
    autonomyDays: inp.offgridAutonomyDays,
    dailyUseKwh: allLoad.dailyKwh,
    load: allLoad,
    costs: offCosts,
    annualSavings: offAnnual,
    paybackYears: offCosts.total !== null && offAnnual && offAnnual > 0 ? offCosts.total / offAnnual : null
  };

  // ---------- Hybrid ----------
  const backedUp = appliances.filter(a =>
    inp.backupScope === "whole" ? true :
    inp.backupScope === "essential_ac" ? a.essential || a.category === "air_conditioner" :
    a.essential
  );
  const backedLoad = summariseLoads(backedUp, inp.usageScale);
  const backupUsableNeeded = backedLoad.dailyKwh * (inp.backupHours / 24);
  const hybBatteryNominal = ceilTo(backupUsableNeeded / dodEff, 0.5);
  const hybFactor = 1 - BATTERY_SHARE_HYBRID * (1 - inp.batteryEfficiency);
  const hybPv = ceilTo((allLoad.dailyKwh * inp.offsetTarget) / (y * hybFactor), 0.1);
  const hybInv = inverterKw(backedLoad);
  const hybCosts = costs(hybPv, hybInv, hybBatteryNominal, inp);
  const offsetKwh = Math.min(hybPv * y * hybFactor * 30, monthlyKwh);
  let monthlySavings: number | null = null;
  if (tariff && currentBill) {
    const after = calculateBill(tariff, Math.max(0, monthlyKwh - offsetKwh));
    monthlySavings = currentBill.monthlyEquivalent - after.monthlyEquivalent;
  }
  const hybAnnual = monthlySavings !== null ? monthlySavings * 12 : null;
  const avgBackedKw = backedLoad.dailyKwh / 24;
  const hybrid: HybridDesign = {
    pvKw: hybPv,
    inverterKw: hybInv,
    batteryKwh: hybBatteryNominal,
    batteryUsableKwh: hybBatteryNominal * inp.depthOfDischarge * inp.batteryEfficiency,
    dailyGenerationKwh: hybPv * y,
    backedUpLabel: scopeLabels[inp.backupScope],
    backedUpCount: backedUp.length,
    backedUpDailyKwh: backedLoad.dailyKwh,
    backupHours: avgBackedKw > 0 ? (hybBatteryNominal * dodEff) / avgBackedKw : 0,
    load: backedLoad,
    offsetKwhPerMonth: offsetKwh,
    costs: hybCosts,
    annualSavings: hybAnnual,
    monthlySavings,
    paybackYears: hybCosts.total !== null && hybAnnual && hybAnnual > 0 ? hybCosts.total / hybAnnual : null
  };

  return { ready: true, missing: null, allLoad, offgrid, hybrid };
}
