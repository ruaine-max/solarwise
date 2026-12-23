// SolarWise package catalogue + matching.
//
// EDIT THIS FILE to change prices or specs. Anything marked "assumed" below is something the
// price list did not state; confirm it and set the real figure in the entry.
//
// ASSUMPTIONS made from the price list (confirm these):
//  1. For the residential and commercial packages ("3kW + 5kWh" etc.) the first number is both the
//     solar array size and the inverter rating. Set solarKw / inverterKw per package if they differ.
//  2. Batteries are lithium-type and can use the "usable depth" set in the assumptions (default 80%),
//     except the 1.2kW package, which is lead-acid at 50% usable as stated.
//  3. The 100W, 500W and 800W+400W wind packages are components, not complete systems (no battery or
//     inverter specified), so they are listed but never auto-recommended.

import { calculateBill } from "./tariffs";
import type { Tariff } from "./tariffs";
import { inverterKw } from "./system";
import type { LoadSummary, SystemRecommendation } from "./system";

export type PackageGroup = "Small solar and backup" | "Residential" | "Commercial and large home";

export interface SolarPackage {
  id: string;
  name: string;
  group: PackageGroup;
  country: string;
  currency: string;
  price: number;
  kind: "system" | "components";
  solarKw: number | null;
  inverterKw: number | null;
  batteryKwhNominal: number | null;
  /** Fraction of the battery that is safely usable. Omit to use the depth-of-discharge assumption. */
  batteryUsableFraction?: number;
  batteryType?: string;
  windKw?: number;
  summary: string;
  suitableFor: string[];
  caution?: string;
  /** true when solarKw/inverterKw were inferred from the package name rather than stated. */
  specsAssumed?: boolean;
}

const TT = { country: "Trinidad and Tobago", currency: "TTD" } as const;

export const PACKAGES: SolarPackage[] = [
  {
    id: "tt-100w", name: "100W solar components", group: "Small solar and backup", ...TT, price: 5000, kind: "components",
    solarKw: 0.1, inverterKw: null, batteryKwhNominal: null,
    summary: "Suitable for very small loads, provided a compatible battery and inverter or DC equipment are included.",
    suitableFor: ["LED lights", "Charging phones and tablets", "Small USB devices", "Small DC fans", "Small electronics"]
  },
  {
    id: "tt-500w", name: "500W solar components", group: "Small solar and backup", ...TT, price: 10900, kind: "components",
    solarKw: 0.5, inverterKw: null, batteryKwhNominal: null,
    summary: "Suitable for a small cabin, shed or basic backup arrangement, with suitable storage and inverter equipment.",
    suitableFor: ["LED lighting", "Phones and laptops", "Wi-Fi router", "Small television", "Small DC fan", "Other low-power electronics"]
  },
  {
    id: "tt-800w-400w-wind", name: "800W solar + 400W wind turbine", group: "Small solar and backup", ...TT, price: 15000, kind: "components",
    solarKw: 0.8, windKw: 0.4, inverterKw: null, batteryKwhNominal: null,
    summary: "A hybrid renewable-energy package. Combined rated generation is 1,200W, but actual wind production depends on wind conditions.",
    suitableFor: ["LED lighting", "Fans", "Television", "Laptop and phone charging", "Wi-Fi equipment", "Small DC appliances"],
    caution: "Battery storage and inverter specifications must be confirmed before promising AC appliance use."
  },
  {
    id: "tt-1200w", name: "1.2kW solar package", group: "Small solar and backup", ...TT, price: 22900, kind: "system",
    solarKw: 1.18, inverterKw: 1.2, batteryKwhNominal: 2.5, batteryUsableFraction: 0.5, batteryType: "Lead-acid",
    summary: "Includes the 1.2kW inverter, 2.5kWh lead-acid battery and approximately 1.18kW of solar panels. Best suited to essential backup, not running an entire household.",
    suitableFor: ["Refrigerator", "LED lights", "1–2 fans", "Television", "Wi-Fi router", "Phone and laptop charging"],
    caution: "Lead-acid batteries should not be deeply discharged. At roughly 50% usable capacity the 2.5kWh battery gives about 1.25kWh before inverter losses, roughly 4–5 hours for a refrigerator, two fans, lights and Wi-Fi."
  },
  {
    id: "tt-3kw-5kwh", name: "3kW + 5kWh", group: "Residential", ...TT, price: 46900, kind: "system",
    solarKw: 3, inverterKw: 3, batteryKwhNominal: 5, specsAssumed: true,
    summary: "Essential household loads with careful load management.",
    suitableFor: ["Refrigerator", "Television", "Wi-Fi and computers", "Several fans", "LED lighting", "Small kitchen appliances, used selectively", "Potentially one small inverter AC with careful load management"]
  },
  {
    id: "tt-6kw-10kwh", name: "6kW + 10kWh", group: "Residential", ...TT, price: 94900, kind: "system",
    solarKw: 6, inverterKw: 6, batteryKwhNominal: 10, specsAssumed: true,
    summary: "A larger home with one or two inverter AC units, depending on size and usage.",
    suitableFor: ["Multiple refrigerators", "Several televisions", "Fans and lighting throughout the home", "Computers and security cameras", "Washing machine", "One or possibly two inverter AC units, depending on size and usage", "Selected kitchen appliances"]
  },
  {
    id: "tt-10kw-15kwh", name: "10kW + 15kWh", group: "Residential", ...TT, price: 169900, kind: "system",
    solarKw: 10, inverterKw: 10, batteryKwhNominal: 15, specsAssumed: true,
    summary: "Most normal household electrical needs with sensible load management.",
    suitableFor: ["Multiple AC units, subject to their capacity", "Refrigerators and freezers", "Washing machine", "Televisions and computers", "Security systems", "Water pump", "Kitchen appliances"]
  },
  {
    id: "tt-12kw-16kwh", name: "12kW + 16kWh", group: "Residential", ...TT, price: 189900, kind: "system",
    solarKw: 12, inverterKw: 12, batteryKwhNominal: 16, specsAssumed: true,
    summary: "Greater simultaneous power capacity than the 10kW package.",
    suitableFor: ["Multiple inverter AC units", "Several refrigerators and freezers", "Washing machine and dryer, subject to load", "Water pumps", "Home office equipment", "Security and surveillance systems", "Kitchen appliances"]
  },
  {
    id: "tt-20kw-28kwh", name: "20kW + 28kWh", group: "Commercial and large home", ...TT, price: 349900, kind: "system",
    solarKw: 20, inverterKw: 20, batteryKwhNominal: 28, specsAssumed: true,
    summary: "Large homes and small businesses, with load management.",
    suitableFor: ["Several AC units", "Multiple refrigerators and freezers", "Water pumps", "Washing machines", "Computers and office equipment", "Security systems", "Most household appliances, with load management"]
  },
  {
    id: "tt-20kw-4096kwh", name: "20kW + 40.96kWh", group: "Commercial and large home", ...TT, price: 420900, kind: "system",
    solarKw: 20, inverterKw: 20, batteryKwhNominal: 40.96, specsAssumed: true,
    summary: "Same 20kW system with a larger battery for longer backup.",
    suitableFor: ["Several AC units", "Multiple refrigerators and freezers", "Water pumps", "Washing machines", "Computers and office equipment", "Security systems", "Most household appliances, with load management"]
  },
  {
    id: "tt-30kw-6144kwh", name: "30kW + 61.44kWh", group: "Commercial and large home", ...TT, price: 589500, kind: "system",
    solarKw: 30, inverterKw: 30, batteryKwhNominal: 61.44, specsAssumed: true,
    summary: "Offices, restaurants and retail.",
    suitableFor: ["Offices with multiple AC units", "Restaurants and small commercial kitchens", "Retail stores", "Refrigeration systems", "Computers, servers and networking", "Pumps and other commercial equipment"]
  },
  {
    id: "tt-40kw-8192kwh", name: "40kW + 81.92kWh", group: "Commercial and large home", ...TT, price: 745800, kind: "system",
    solarKw: 40, inverterKw: 40, batteryKwhNominal: 81.92, specsAssumed: true,
    summary: "Larger commercial premises.",
    suitableFor: ["Larger offices", "Warehouses", "Supermarkets", "Larger refrigeration loads", "Multiple AC systems", "Workshops with compatible electrical machinery", "Commercial water pumps"]
  },
  {
    id: "tt-50kw-1024kwh", name: "50kW + 102.4kWh", group: "Commercial and large home", ...TT, price: 891600, kind: "system",
    solarKw: 50, inverterKw: 50, batteryKwhNominal: 102.4, specsAssumed: true,
    summary: "Large commercial buildings with significant business backup requirements.",
    suitableFor: ["Large commercial buildings", "Hotels and guesthouses", "Large supermarkets", "Commercial refrigeration", "Multiple AC systems", "Larger workshops and production facilities", "Significant business backup requirements"]
  }
];

export const packagesFor = (country: string) => PACKAGES.filter(p => p.country === country);

// Same loss factors the sizing engine uses.
const BATTERY_SHARE_OFFGRID = 0.7;
const BATTERY_SHARE_HYBRID = 0.5;

export interface PackageContext {
  rec: SystemRecommendation;
  yieldKwhPerKwpDay: number;
  depthOfDischarge: number;
  batteryEfficiency: number;
  backupHours: number;
  tariff: Tariff | null;
  /** Calibrated monthly kWh for the whole household. */
  monthlyKwh: number;
}

export interface PackageFit {
  pkg: SolarPackage;
  complete: boolean; // has solar + inverter + battery specified
  deliverableKwh: number; // battery energy actually available to the loads
  // Whole-house, off-grid view
  autonomyDays: number;
  offgridSolarCoverage: number; // 0–1+ of daily whole-house use the array can supply
  inverterCoversHouse: boolean;
  /** Hours the battery alone could run the WHOLE house (all appliances). */
  wholeHouseBackupHours: number;
  /** 'system' = complete package; 'solar-only' = components, assumes you add the inverter/battery needed to use the power. */
  savingsBasis: "system" | "solar-only";
  // Hybrid view (backed-up loads only)
  backupHours: number;
  inverterCoversBackup: boolean;
  solarOffsetPct: number; // 0–100, share of monthly use solar covers
  monthlySavings: number | null;
  annualSavings: number | null;
  paybackYears: number | null;
  meetsHybrid: boolean;
  meetsOffgrid: boolean;
}

export function evaluatePackage(pkg: SolarPackage, ctx: PackageContext): PackageFit | null {
  const { rec } = ctx;
  if (!rec.ready || !rec.hybrid || !rec.offgrid) return null;
  const complete = pkg.kind === "system" && pkg.solarKw !== null && pkg.inverterKw !== null && pkg.batteryKwhNominal !== null;
  const usable = pkg.batteryUsableFraction ?? ctx.depthOfDischarge;
  const deliverable = (pkg.batteryKwhNominal ?? 0) * usable * ctx.batteryEfficiency;

  const dailyAll = rec.allLoad.dailyKwh;
  const backedDaily = rec.hybrid.backedUpDailyKwh;
  const solarKw = pkg.solarKw ?? 0;
  const dailyGen = solarKw * ctx.yieldKwhPerKwpDay;

  const offFactor = 1 - BATTERY_SHARE_OFFGRID * (1 - ctx.batteryEfficiency);
  const hybFactor = 1 - BATTERY_SHARE_HYBRID * (1 - ctx.batteryEfficiency);

  const needAll = inverterKw(rec.allLoad);
  const needBacked = rec.hybrid.inverterKw;
  const offsetShare = dailyAll > 0 ? Math.min(1, (dailyGen * hybFactor) / dailyAll) : 0;
  const offsetKwh = offsetShare * ctx.monthlyKwh;

  let monthlySavings: number | null = null;
  if (ctx.tariff && pkg.solarKw !== null) {
    const now = calculateBill(ctx.tariff, ctx.monthlyKwh);
    const after = calculateBill(ctx.tariff, Math.max(0, ctx.monthlyKwh - offsetKwh));
    monthlySavings = now.monthlyEquivalent - after.monthlyEquivalent;
  }
  const annual = monthlySavings !== null ? monthlySavings * 12 : null;

  const backupHours = backedDaily > 0 ? deliverable / (backedDaily / 24) : 0;
  const inverterCoversBackup = (pkg.inverterKw ?? 0) >= needBacked;
  const inverterCoversHouse = (pkg.inverterKw ?? 0) >= needAll;
  const autonomyDays = dailyAll > 0 ? deliverable / dailyAll : 0;
  const offgridCoverage = dailyAll > 0 ? (dailyGen * offFactor) / dailyAll : 0;

  return {
    pkg, complete, deliverableKwh: deliverable,
    autonomyDays, offgridSolarCoverage: offgridCoverage, inverterCoversHouse,
    wholeHouseBackupHours: dailyAll > 0 ? deliverable / (dailyAll / 24) : 0,
    savingsBasis: complete ? "system" : "solar-only",
    backupHours, inverterCoversBackup,
    solarOffsetPct: offsetShare * 100,
    monthlySavings, annualSavings: annual,
    paybackYears: annual && annual > 0 ? pkg.price / annual : null,
    meetsHybrid: complete && inverterCoversBackup && backupHours >= ctx.backupHours - 1e-9,
    meetsOffgrid: complete && inverterCoversHouse && offgridCoverage >= 1 - 1e-9 && autonomyDays >= rec.offgrid.autonomyDays - 1e-9
  };
}

export interface PackageMatch {
  /** Cheapest package that satisfies every requirement, if any. */
  best: PackageFit | null;
  /** When none satisfies everything: the largest complete package, so the user sees how far short it falls. */
  closest: PackageFit | null;
}

export function matchPackages(fits: PackageFit[], kind: "hybrid" | "offgrid"): PackageMatch {
  const systems = fits.filter(f => f.complete).sort((a, b) => a.pkg.price - b.pkg.price);
  const ok = systems.filter(f => (kind === "hybrid" ? f.meetsHybrid : f.meetsOffgrid));
  return { best: ok[0] ?? null, closest: ok[0] ? null : systems[systems.length - 1] ?? null };
}

export type { LoadSummary };


// ---------------------------------------------------------------------------
// Growth plan: start now, add more power later, using the catalogue as stepping stones.
//
// ASSUMPTION (confirm with the installer): moving up a package reuses the existing equipment and
// costs the difference in package prices. Whether a given package can really be expanded
// (extra panels, parallel inverters, more battery modules) must be confirmed per package.
// ---------------------------------------------------------------------------

export interface PlanStage {
  index: number;
  title: string;
  goals: string[];
  fit: PackageFit;
  /** Extra money needed to reach this stage from the previous one (assumes equipment is reused). */
  stepCost: number | null;
  /** Years of the previous stage's savings needed to pay for this step on its own. */
  yearsOfSavingsToFund: number | null;
}

export interface PlanOptions {
  backupHours: number;
  offsetTargetPct: number; // 0–100
}

export function buildGrowthPlan(fits: PackageFit[], opt: PlanOptions, offgrid: PackageFit | null): PlanStage[] {
  const systems = fits.filter(f => f.complete).sort((a, b) => a.pkg.price - b.pkg.price);
  const wholeOk = (f: PackageFit) => f.inverterCoversHouse && f.wholeHouseBackupHours >= opt.backupHours - 1e-9;
  const base = systems.find(f => f.meetsHybrid);
  if (!base) return [];

  type Goal = { f: PackageFit | undefined; label: string };
  const goals: Goal[] = [
    { f: base, label: "Backup for your chosen appliances" },
    { f: systems.find(f => f.meetsHybrid && f.solarOffsetPct >= opt.offsetTargetPct - 0.5), label: `Solar covering ${opt.offsetTargetPct}% of your electricity` },
    { f: systems.find(f => f.meetsHybrid && wholeOk(f)), label: "Whole-house backup" },
    { f: offgrid ?? undefined, label: "Fully off-grid" }
  ];

  // Optional smaller first step with partial backup, if it is meaningfully useful and cheaper.
  const starter = systems.find(f => f.pkg.price < base.pkg.price && f.inverterCoversBackup && f.backupHours >= opt.backupHours * 0.25);

  const byPkg = new Map<string, { fit: PackageFit; goals: string[] }>();
  if (starter) byPkg.set(starter.pkg.id, { fit: starter, goals: ["A smaller, cheaper first step with partial backup"] });
  for (const g of goals) {
    if (!g.f) continue;
    const e = byPkg.get(g.f.pkg.id);
    if (e) e.goals.push(g.label); else byPkg.set(g.f.pkg.id, { fit: g.f, goals: [g.label] });
  }

  const ordered = [...byPkg.values()].sort((a, b) => a.fit.pkg.price - b.fit.pkg.price);
  return ordered.map((e, i) => {
    const prev = i > 0 ? ordered[i - 1].fit : null;
    const step = prev ? e.fit.pkg.price - prev.pkg.price : null;
    const prevAnnual = prev?.annualSavings ?? null;
    return {
      index: i + 1,
      title: i === 0 ? (starter && e.fit.pkg.id === starter.pkg.id ? "Start small" : "Start here") : "Add more power",
      goals: e.goals,
      fit: e.fit,
      stepCost: step,
      yearsOfSavingsToFund: step !== null && prevAnnual && prevAnnual > 0 ? step / prevAnnual : null
    };
  });
}
