# SolarWise — starter build (v0.5.0)

This is the first runnable web build of SolarWise. It includes:
- A household/location intake section
- An editable appliance inventory
- Four AC categories and BTU options from 9,000 to 36,000
- Essential-load selection for outage backup
- Live preliminary kWh, PV and battery planning estimates
- **Automatic official tariff + bill estimate (Trinidad and Tobago / T&TEC)**
- **Bill photo upload (read on your device) and bill calibration**: checks the appliance estimate against your real bill and can size the system on the real figure
- **Off-grid and hybrid system recommendations, side by side**: solar kW, inverter kW (with start-up surge), battery kWh, daily generation, backup duration, cost, bill savings and payback
- Print-friendly assessment

## Requirements
Install Node.js (LTS) from https://nodejs.org/ if it is not already installed.

## Run on Windows
1. Extract the `solarwise-starter.zip` file.
2. Open the extracted `solarwise-starter` folder in File Explorer.
3. Click the address bar, type `cmd`, and press Enter.
4. Run:

```cmd
npm install
npm run dev
```

5. Open the local address printed by Vite (usually http://localhost:5173).

To create a production build:

```cmd
npm run build
```

## Important calculation notes
This is a development foundation, not a final solar design or an installer quotation.
- Appliance kWh uses average running watts × quantity × hours/day × days/month.
- The starting appliance wattages are editable estimates and need a researched model/efficiency database.
- The current PV estimate uses a provisional 4.5 peak-sun-hours/day and 80% system performance factor.
- Battery sizing is preliminary. It must be refined using time-of-day load profiles, usable battery capacity, reserve settings, inverter efficiency, surge loads and the relationship between daily use and outage operation.
- Tariffs: see "Electricity tariffs" below. Only verified official rates are ever used.
- Only Trinidad and Tobago (T&TEC) has an official tariff loaded. Other countries use a rate you type in from your own bill.

## SolarWise packages (src/packages.ts)
The 12 Trinidad and Tobago packages (components, small backup, residential, commercial) live in `src/packages.ts` with their prices. For each household the app picks the cheapest complete package that meets the requirement, and shows what every package would give that household: backup hours, share of electricity covered by solar, monthly savings and payback. In Trinidad and Tobago the cost shown is the package price.

**Please confirm these assumptions (the price list did not state them), then edit the entries if they are wrong:**
- For packages named like "6kW + 10kWh", the kW figure is both the solar array and the inverter rating.
- Their batteries are lithium-type at the usable depth in the assumptions (default 80%). The 1.2kW package uses its stated lead-acid 50%.
- The 100W, 500W and 800W + 400W wind packages are components only, never auto-recommended.
**Savings for every package:** all 12 packages show a monthly saving and payback. For the "components" packages the saving assumes the buyer adds whatever inverter/battery is needed to use the power, and their payback excludes that extra cost. The wind turbine's output is not counted because it depends on wind.

**Growth plan (section 07):** `buildGrowthPlan()` in `src/packages.ts` turns the catalogue into stepping stones: an optional smaller first step, then the cheapest package that meets the backup goal, the solar-savings target, whole-house backup and finally off-grid. Each step shows its extra cost. This ASSUMES moving up a package reuses the existing equipment and costs the price difference. Confirm which packages can really be expanded, and the real upgrade prices, then adjust the logic if needed.

To change a price or spec, edit the entry in `src/packages.ts`. To add another country, add entries with that `country` name.

## How the system sizing works (src/system.ts)
- Daily use = appliance kWh (scaled to your real bill if you entered one).
- **Off-grid battery** = Daily use x autonomy days / (usable depth x efficiency). Solar = daily use / (yield x battery-loss factor).
- **Hybrid**: solar is sized to offset the share of your use you choose; the battery is sized for the appliances you want kept on during an outage for the chosen hours; inverter is sized to that backed-up load.
- **Inverter** = the larger of 120% of the simultaneous running load, or half of (running load + start-up surge of the biggest motor). Surge multipliers in `src/energy.ts` are rule-of-thumb values; use your appliance label where you can.
- **Solar yield** defaults to 4.3 kWh per kW per day for Trinidad and Tobago (Global Solar Atlas national average). For other countries you must enter your own (globalsolaratlas.info).
- **Savings** use the real tariff tiers: solar removes your most expensive kWh first. No payment for exported power is assumed.
- **Prices**: solar array defaults to TT$11,000/kW for T&T (Trinidad Guardian analysis, no battery). Published T&T figures vary from about TT$12,000 to TT$45,000/kW and no reliable battery or inverter price was found, so you enter those from installer quotes. Total cost and payback appear only once all prices are known.

## Bill photos
The photo is read in the browser with Tesseract OCR (`src/billScan.ts`, `src/billing.ts`). Nothing is uploaded. The first scan downloads the OCR engine and English data, so it needs internet once. OCR is best-effort: detected amounts and kWh are suggestions you confirm or correct. If the bill shows the kWh used, that is used in preference to the amount.

## Electricity tariffs
`src/tariffs.ts` holds the tariff registry and the bill engine. The tariff is chosen automatically from country + provider + property type.

**Loaded and verified (checked against ttec.co.tt on 1 Dec 2026):**
- T&TEC Residential Rate A (House / Apartment / Townhouse): per two-month cycle, 1-400 kWh TT$0.26, 401-1,000 kWh TT$0.32, over 1,000 kWh TT$0.37, customer charge TT$6.00, minimum bill TT$10.00. Effective 1 Sep 2009.
- T&TEC Commercial Rate B (Small business, up to 50 kVA): TT$0.415/kWh, customer charge TT$25.00 per two months.

**Known limits**
- Amounts are before VAT. T&TEC lists rates as subject to VAT but the page does not state the VAT rate, so none is applied.
- A 5 cents/kWh government surcharge is scheduled for January 2027 for residential customers above 3,000 kWh per two-month cycle. It is not in force and its exact scope is unconfirmed, so it is NOT in the calculation. The app shows a warning when usage is above that level.
- Rates are static data, not a live feed. T&TEC says they have not changed since 2009, but re-check https://ttec.co.tt/tariffs-2/ periodically and update `verifiedOn`, `effectiveFrom` and the rates in `src/tariffs.ts` whenever the RIC approves a change.
- Rate B1 and industrial rates (above 50 kVA, demand charges) are not modelled.

**Adding another country/utility:** add a `Tariff` entry with its official `sourceUrl`, `effectiveFrom` and `verifiedOn`, register it in `findOfficialTariff()` and `supportedUtilities`. Do not add a rate you cannot source.

## Next development milestones
1. More official tariff datasets (other countries/utilities) and time-of-use / demand charges.
1b. Hourly load profile so hybrid savings and battery sizing reflect when you actually use power.
2. Appliance profiles by model, efficiency, duty cycle and operating schedule.
3. Hourly load profile, peak simultaneous load and inverter/surge sizing.
4. Accurate normal-use plus emergency battery sizing without double counting.
5. Hybrid, off-grid and partial-solar comparison, including savings and payback.
6. Backend, account/data storage, installer directory and Android app.
