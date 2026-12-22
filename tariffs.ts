// Tariff registry + bill engine.
//
// Every entry here must come from an official regulator/utility publication and
// carry its source URL, effective date and the date it was last checked.
// Never add a rate that has not been verified against an official source.

export interface TariffBlock {
  /** Upper bound of this block in kWh per billing period. null = no upper bound. */
  upToKwh: number | null;
  /** Price per kWh in the tariff's currency. */
  rate: number;
}

export interface TariffWatch {
  /** Show a warning when usage per billing period exceeds this. */
  overKwhPerPeriod: number;
  message: string;
}

export interface Tariff {
  id: string;
  country: string;
  utility: string;
  name: string;
  appliesTo: string;
  currency: string;
  currencySymbol: string;
  billingPeriodMonths: number;
  blocks: TariffBlock[];
  fixedChargePerPeriod: number;
  minimumBillPerPeriod: number;
  effectiveFrom: string; // ISO date the rates took effect
  verifiedOn: string; // ISO date this entry was last checked against the source
  sourceLabel: string;
  sourceUrl: string;
  /** false for tariffs the user typed in themselves. */
  official: boolean;
  notes: string[];
  watch?: TariffWatch;
}

const TTEC_URL = "https://ttec.co.tt/tariffs-2/";

// T&TEC Residential (Domestic) Rate "A" — RIC-approved, effective 1 Sep 2009.
// Source: https://ttec.co.tt/tariffs-2/ (checked 1 Dec 2026).
// T&TEC's General Manager confirmed on 12 Nov 2026 that residential rates have
// not changed since September 2009 (CNC3 / Guardian Media).
export const TTEC_RATE_A: Tariff = {
  id: "tt-ttec-rate-a",
  country: "Trinidad and Tobago",
  utility: "T&TEC",
  name: "Residential (Domestic) Rate A",
  appliesTo: "One family in one residence, supplied from one meter",
  currency: "TTD",
  currencySymbol: "TT$",
  billingPeriodMonths: 2,
  blocks: [
    { upToKwh: 400, rate: 0.26 },
    { upToKwh: 1000, rate: 0.32 },
    { upToKwh: null, rate: 0.37 }
  ],
  fixedChargePerPeriod: 6.0,
  minimumBillPerPeriod: 10.0,
  effectiveFrom: "2009-09-01",
  verifiedOn: "2026-12-01",
  sourceLabel: "T&TEC — Summary of Electricity Rates",
  sourceUrl: TTEC_URL,
  official: true,
  notes: [
    "Tiers are applied to usage over a two-month billing cycle.",
    "Amounts are before VAT. T&TEC lists its rates as subject to VAT, so check the VAT line on your own bill.",
    "Minimum bill is TT$10.00 + VAT per two months."
  ],
  watch: {
    overKwhPerPeriod: 3000,
    message:
      "A government surcharge of 5 cents per kWh is scheduled for January 2027 for residential customers using more than 3,000 kWh in a two-month cycle. It has not taken effect yet and is NOT included in this estimate."
  }
};

// T&TEC Commercial Rate "B" — supplies up to 50 kVA maximum demand.
export const TTEC_RATE_B: Tariff = {
  id: "tt-ttec-rate-b",
  country: "Trinidad and Tobago",
  utility: "T&TEC",
  name: "Commercial Rate B",
  appliesTo: "Non-residential supply from one meter, maximum demand up to 50 kVA",
  currency: "TTD",
  currencySymbol: "TT$",
  billingPeriodMonths: 2,
  blocks: [{ upToKwh: null, rate: 0.415 }],
  fixedChargePerPeriod: 25.0,
  minimumBillPerPeriod: 25.0,
  effectiveFrom: "2009-09-01",
  verifiedOn: "2026-12-01",
  sourceLabel: "T&TEC — Summary of Electricity Rates",
  sourceUrl: TTEC_URL,
  official: true,
  notes: [
    "Flat rate on all kWh over a two-month billing cycle.",
    "Amounts are before VAT. T&TEC lists its rates as subject to VAT.",
    "Businesses above 50 kVA are billed on Rate B1 or an industrial rate, which this tool does not model."
  ]
};

export const TARIFFS: Tariff[] = [TTEC_RATE_A, TTEC_RATE_B];

/** Countries/utilities that have verified tariffs loaded. */
export const supportedUtilities: Record<string, string[]> = {
  "Trinidad and Tobago": ["T&TEC"]
};

/** Picks the right official tariff automatically from country, utility and property type. */
export function findOfficialTariff(country: string, utility: string, property: string): Tariff | null {
  if (country === "Trinidad and Tobago" && utility === "T&TEC") {
    return property === "Small business" ? TTEC_RATE_B : TTEC_RATE_A;
  }
  return null;
}

/** A simple flat tariff built from numbers the user read off their own bill. */
export function customTariff(opts: {
  country: string;
  utility: string;
  currencySymbol: string;
  ratePerKwh: number;
  fixedChargePerMonth: number;
}): Tariff {
  return {
    id: "custom",
    country: opts.country,
    utility: opts.utility || "Your utility",
    name: "Rate entered by you",
    appliesTo: "Flat rate per kWh taken from your own bill",
    currency: opts.currencySymbol,
    currencySymbol: opts.currencySymbol,
    billingPeriodMonths: 1,
    blocks: [{ upToKwh: null, rate: opts.ratePerKwh }],
    fixedChargePerPeriod: opts.fixedChargePerMonth,
    minimumBillPerPeriod: 0,
    effectiveFrom: "",
    verifiedOn: "",
    sourceLabel: "Entered by you",
    sourceUrl: "",
    official: false,
    notes: ["Not an official tariff. Tiered, time-of-use and demand charges are not modelled for custom rates."]
  };
}

export interface BillLine {
  label: string;
  kwh: number;
  rate: number;
  amount: number;
}

export interface BillResult {
  tariff: Tariff;
  periodKwh: number;
  lines: BillLine[];
  energyCharge: number;
  fixedCharge: number;
  minimumApplied: boolean;
  totalPerPeriod: number;
  monthlyEquivalent: number;
  annual: number;
  /** Price of the next kWh at this usage level. */
  marginalRate: number;
  /** Total bill divided by kWh used, including fixed charges. */
  averageRate: number;
  watchTriggered: boolean;
}

export function calculateBill(tariff: Tariff, monthlyKwh: number): BillResult {
  const months = tariff.billingPeriodMonths;
  const periodKwh = Math.max(0, monthlyKwh) * months;

  const lines: BillLine[] = [];
  let remaining = periodKwh;
  let lower = 0;
  let marginalRate = tariff.blocks[0].rate;

  for (const b of tariff.blocks) {
    const size = b.upToKwh === null ? Infinity : b.upToKwh - lower;
    const used = Math.min(remaining, size);
    if (used > 0) {
      lines.push({
        label:
          b.upToKwh === null
            ? lower === 0 ? "All kWh" : `Over ${lower.toLocaleString()} kWh`
            : `${(lower + 1).toLocaleString()}–${b.upToKwh.toLocaleString()} kWh`,
        kwh: used,
        rate: b.rate,
        amount: used * b.rate
      });
      marginalRate = b.rate;
    }
    remaining -= used;
    if (b.upToKwh !== null) lower = b.upToKwh;
    if (remaining <= 0) break;
  }

  const energyCharge = lines.reduce((s, l) => s + l.amount, 0);
  const subtotal = energyCharge + tariff.fixedChargePerPeriod;
  const minimumApplied = subtotal < tariff.minimumBillPerPeriod;
  const totalPerPeriod = Math.max(subtotal, tariff.minimumBillPerPeriod);

  return {
    tariff,
    periodKwh,
    lines,
    energyCharge,
    fixedCharge: tariff.fixedChargePerPeriod,
    minimumApplied,
    totalPerPeriod,
    monthlyEquivalent: totalPerPeriod / months,
    annual: (totalPerPeriod / months) * 12,
    marginalRate,
    averageRate: periodKwh > 0 ? totalPerPeriod / periodKwh : 0,
    watchTriggered: !!tariff.watch && periodKwh > tariff.watch.overKwhPerPeriod
  };
}
