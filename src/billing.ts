// Bill calibration: turn a real electricity bill into a measured consumption figure,
// and parse text read from a photo of a bill.
import type { Tariff } from "./tariffs";

/** Works out the kWh used in a billing period from the amount billed, by reversing the tariff. */
export function invertBill(tariff: Tariff, amountPerPeriod: number): number {
  // A bill at (or below) the minimum bill says nothing about actual usage.
  if (amountPerPeriod <= tariff.minimumBillPerPeriod) return 0;
  let money = amountPerPeriod - tariff.fixedChargePerPeriod;
  if (money <= 0) return 0;
  let kwh = 0;
  let lower = 0;
  for (const b of tariff.blocks) {
    if (b.upToKwh === null) return kwh + money / b.rate;
    const size = b.upToKwh - lower;
    const blockCost = size * b.rate;
    if (money <= blockCost) return kwh + money / b.rate;
    money -= blockCost;
    kwh += size;
    lower = b.upToKwh;
  }
  return kwh;
}

export interface BillInput {
  amount: number | null; // amount billed for the period (current charges only)
  kwh: number | null; // kWh/units used in the period, if printed on the bill
  days: number; // days in the billing period
}

export interface Calibration {
  usable: boolean;
  source: "kwh" | "amount" | "none";
  measuredMonthlyKwh: number;
  estimatedMonthlyKwh: number;
  /** measured / estimated. Multiply appliance kWh by this to match the bill. */
  scale: number;
  /** What the appliance list alone would have cost per billing period. */
  estimatedBillPerPeriod: number | null;
  /** Percent the appliance list is above (+) or below (−) the bill. */
  listVsBillPct: number;
}

export function calibrate(
  tariff: Tariff | null,
  estimatedMonthlyKwh: number,
  bill: BillInput,
  billForKwh: (monthlyKwh: number) => number | null
): Calibration {
  const days = bill.days > 0 ? bill.days : 60;
  let measured = 0;
  let source: Calibration["source"] = "none";
  if (bill.kwh !== null && bill.kwh > 0) {
    measured = (bill.kwh / days) * 30;
    source = "kwh";
  } else if (bill.amount !== null && bill.amount > 0 && tariff) {
    measured = (invertBill(tariff, bill.amount) / days) * 30;
    source = "amount";
  }
  const usable = source !== "none" && measured > 0 && estimatedMonthlyKwh > 0;
  return {
    usable,
    source,
    measuredMonthlyKwh: measured,
    estimatedMonthlyKwh,
    scale: usable ? measured / estimatedMonthlyKwh : 1,
    estimatedBillPerPeriod: billForKwh(estimatedMonthlyKwh),
    listVsBillPct: usable ? ((estimatedMonthlyKwh - measured) / measured) * 100 : 0
  };
}

export interface ParsedBill {
  amounts: number[];
  kwh: number[];
  days: number | null;
}

const num = (s: string) => Number(s.replace(/,/g, ""));

/** Best-effort extraction of figures from OCR text. Results are suggestions the user confirms. */
export function parseBillText(text: string): ParsedBill {
  const t = text.replace(/\r/g, "");
  const lines = t.split("\n");
  const amounts: { v: number; score: number }[] = [];
  const kwh: number[] = [];

  const money = /(?:TT?\s?\$|\$)\s?(\d{1,3}(?:,\d{3})*(?:\.\d{2})|\d+\.\d{2})|(\d{1,3}(?:,\d{3})*\.\d{2})/g;
  for (const line of lines) {
    const l = line.toLowerCase();
    let score = 0;
    if (/(amount due|total due|total amount|net (amount|bill))/.test(l)) score = 4;
    else if (/(current (charges|bill)|this bill|total (charges|current))/.test(l)) score = 3;
    else if (/total/.test(l)) score = 2;
    else if (/(balance|previous|arrears|payment|deposit)/.test(l)) score = -1;
    let m: RegExpExecArray | null;
    money.lastIndex = 0;
    while ((m = money.exec(line))) {
      const v = num(m[1] ?? m[2]);
      if (v > 0 && v < 1_000_000) amounts.push({ v, score });
    }
  }
  amounts.sort((a, b) => b.score - a.score);
  const seenA = new Set<number>();
  const amountList = amounts.filter(a => (seenA.has(a.v) ? false : (seenA.add(a.v), true))).map(a => a.v).slice(0, 5);

  const kwhRe = /(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(?:kwh|k\.w\.h)\b/gi;
  let k: RegExpExecArray | null;
  while ((k = kwhRe.exec(t))) {
    const v = num(k[1]);
    if (v > 0 && v < 100000 && !kwh.includes(v)) kwh.push(v);
  }
  const lbl = /(?:units?|kwh|consum\w*|usage)\D{0,25}(\d{1,3}(?:,\d{3})+|\d{2,6})(?!\d|\.\d)/gi;
  while ((k = lbl.exec(t))) {
    const v = num(k[1]);
    if (v > 0 && v < 100000 && !kwh.includes(v)) kwh.push(v);
  }

  const d = /(\d{2,3})\s*days?\b/i.exec(t);
  const days = d ? Number(d[1]) : null;
  return { amounts: amountList, kwh: kwh.slice(0, 5), days: days && days >= 25 && days <= 95 ? days : null };
}
