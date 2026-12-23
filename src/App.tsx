import { useMemo, useState } from "react";
import { Plus, Trash2, Sun, BatteryCharging, Zap, ShieldCheck, ChevronRight, House, Info, Receipt, ExternalLink, TriangleAlert, Camera, Unplug, PlugZap } from "lucide-react";
import { acWatts, calculateAssessment, categoryLabels, defaults } from "./energy";
import type { Appliance, ApplianceCategory, AcType } from "./energy";
import { calculateBill, customTariff, findOfficialTariff, supportedUtilities } from "./tariffs";
import type { Tariff } from "./tariffs";
import { calibrate, parseBillText } from "./billing";
import type { ParsedBill } from "./billing";
import { scanBillImage } from "./billScan";
import { recommendSystems, scopeLabels } from "./system";
import type { BackupScope } from "./system";
import { packagesFor, evaluatePackage, matchPackages, buildGrowthPlan } from "./packages";
import type { PackageFit, PackageMatch, SolarPackage } from "./packages";

const initial: Appliance[] = [
  { id: crypto.randomUUID(), name: "Main refrigerator", category: "refrigerator", quantity: 1, watts: 150, hoursPerDay: 8, daysPerMonth: 30, essential: true },
  { id: crypto.randomUUID(), name: "Living room AC", category: "air_conditioner", quantity: 1, watts: 850, hoursPerDay: 8, daysPerMonth: 30, essential: false, acType: "inverter", btu: 12000 },
  { id: crypto.randomUUID(), name: "LED lighting", category: "lighting", quantity: 1, watts: 100, hoursPerDay: 5, daysPerMonth: 30, essential: true },
  { id: crypto.randomUUID(), name: "Wi-Fi router", category: "other", quantity: 1, watts: 15, hoursPerDay: 24, daysPerMonth: 30, essential: true }
];

const categories = Object.keys(categoryLabels) as ApplianceCategory[];
const money = (n: number) => new Intl.NumberFormat("en-TT", { maximumFractionDigits: 1 }).format(n);
const fmtDate = (iso: string) => iso ? new Date(iso + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";
const acNames: Record<AcType, string> = {
  conventional: "Conventional AC", inverter: "Inverter AC",
  solar_dc: "Solar DC AC", solar_hybrid: "Solar hybrid AC"
};

export default function App() {
  const [appliances, setAppliances] = useState<Appliance[]>(initial);
  const [country, setCountry] = useState("Trinidad and Tobago");
  const [region, setRegion] = useState("");
  const [utility, setUtility] = useState("T&TEC");
  const [property, setProperty] = useState("House");
  const [occupants, setOccupants] = useState(4);
  const [backupHours, setBackupHours] = useState(12);
  const [customRate, setCustomRate] = useState("");
  const [customFixed, setCustomFixed] = useState("");
  const [currencySymbol, setCurrencySymbol] = useState("$");
  // bill calibration
  const [billAmount, setBillAmount] = useState("");
  const [billKwh, setBillKwh] = useState("");
  const [billDays, setBillDays] = useState("60");
  const [useBill, setUseBill] = useState(true);
  const [billImg, setBillImg] = useState<string | null>(null);
  const [scan, setScan] = useState<{ state: "idle" | "scanning" | "done" | "error"; progress: number; message: string }>({ state: "idle", progress: 0, message: "" });
  const [found, setFound] = useState<ParsedBill | null>(null);
  // system goals + assumptions
  const [scope, setScope] = useState<BackupScope>("essential");
  const [autonomy, setAutonomy] = useState(1);
  const [offsetPct, setOffsetPct] = useState(70);
  const [yieldStr, setYieldStr] = useState<string | null>(null);
  const [dodPct, setDodPct] = useState(80);
  const [effPct, setEffPct] = useState(90);
  const [pvPriceStr, setPvPriceStr] = useState<string | null>(null);
  const [invPriceStr, setInvPriceStr] = useState("");
  const [battPriceStr, setBattPriceStr] = useState("");

  const result = useMemo(() => calculateAssessment(appliances), [appliances]);

  // Official tariff is selected automatically from country + provider + property type.
  const officialTariff = useMemo(() => findOfficialTariff(country, utility, property), [country, utility, property]);
  const tariff: Tariff | null = useMemo(() => {
    if (officialTariff) return officialTariff;
    const rate = Number(customRate);
    if (rate > 0) return customTariff({ country, utility, currencySymbol: currencySymbol || "$", ratePerKwh: rate, fixedChargePerMonth: Math.max(0, Number(customFixed) || 0) });
    return null;
  }, [officialTariff, country, utility, customRate, customFixed, currencySymbol]);

  // Calibrate the appliance estimate against the real bill.
  const billInput = useMemo(() => ({
    amount: Number(billAmount) > 0 ? Number(billAmount) : null,
    kwh: Number(billKwh) > 0 ? Number(billKwh) : null,
    days: Number(billDays) > 0 ? Number(billDays) : 60
  }), [billAmount, billKwh, billDays]);
  const cal = useMemo(() => calibrate(tariff, result.monthlyKwh, billInput, m => tariff ? calculateBill(tariff, m).totalPerPeriod : null), [tariff, result.monthlyKwh, billInput]);
  const scale = useBill && cal.usable ? cal.scale : 1;
  const monthlyKwh = result.monthlyKwh * scale;
  const dailyKwh = monthlyKwh / 30;
  const essentialDailyKwh = result.essentialDailyKwh * scale;
  const bill = useMemo(() => tariff ? calculateBill(tariff, monthlyKwh) : null, [tariff, monthlyKwh]);

  const isTT = country === "Trinidad and Tobago";
  const yieldVal = yieldStr !== null ? (Number(yieldStr) > 0 ? Number(yieldStr) : null) : (isTT ? 4.3 : null);
  const pvPrice = pvPriceStr !== null ? (pvPriceStr === "" ? null : Number(pvPriceStr)) : null;
  const rec = useMemo(() => recommendSystems(appliances, {
    usageScale: scale, yieldKwhPerKwpDay: yieldVal,
    depthOfDischarge: dodPct / 100, batteryEfficiency: effPct / 100,
    offgridAutonomyDays: autonomy, offsetTarget: offsetPct / 100,
    backupHours, backupScope: scope,
    pricePerKwPv: pvPrice,
    pricePerKwInverter: invPriceStr !== "" ? Number(invPriceStr) : null,
    pricePerKwhBattery: battPriceStr !== "" ? Number(battPriceStr) : null
  }, tariff), [appliances, scale, yieldVal, dodPct, effPct, autonomy, offsetPct, backupHours, scope, pvPrice, invPriceStr, battPriceStr, tariff]);

  const catalogue = useMemo(() => packagesFor(country), [country]);
  const fits = useMemo(() => {
    if (!rec.ready || yieldVal === null || catalogue.length === 0) return [] as PackageFit[];
    const ctx = { rec, yieldKwhPerKwpDay: yieldVal, depthOfDischarge: dodPct / 100, batteryEfficiency: effPct / 100, backupHours, tariff, monthlyKwh };
    return catalogue.map(pk => evaluatePackage(pk, ctx)).filter((f): f is PackageFit => f !== null);
  }, [rec, yieldVal, catalogue, dodPct, effPct, backupHours, tariff, monthlyKwh]);
  const hybMatch = useMemo(() => matchPackages(fits, "hybrid"), [fits]);
  const offMatch = useMemo(() => matchPackages(fits, "offgrid"), [fits]);
  const plan = useMemo(() => buildGrowthPlan(fits, { backupHours, offsetTargetPct: offsetPct }, offMatch.best), [fits, backupHours, offsetPct, offMatch]);
  const fitById = useMemo(() => new Map(fits.map(f => [f.pkg.id, f])), [fits]);
  const pm = (pk: SolarPackage) => `${pk.currency === "TTD" ? "TT$" : pk.currency + " "}${Math.round(pk.price).toLocaleString("en-US")}`;
  const hrs = (n: number) => n >= 48 ? `${(n / 24).toFixed(1)} days` : `${n.toFixed(0)} hours`;

  const onBillPhoto = async (file: File | undefined) => {
    if (!file) return;
    setBillImg(URL.createObjectURL(file));
    setFound(null);
    setScan({ state: "scanning", progress: 0, message: "Reading your bill on this device…" });
    try {
      const text = await scanBillImage(file, p => setScan(s => ({ ...s, progress: p })));
      const parsed = parseBillText(text);
      setFound(parsed);
      if (parsed.days) setBillDays(String(parsed.days));
      if (parsed.amounts[0] && !billAmount) setBillAmount(String(parsed.amounts[0]));
      if (parsed.kwh[0] && !billKwh) setBillKwh(String(parsed.kwh[0]));
      const any = parsed.amounts.length || parsed.kwh.length;
      setScan({ state: "done", progress: 1, message: any ? "Done. Please check the figures below against your bill and correct anything that is wrong." : "I could not find any figures in that photo. Try a clearer, flatter, well-lit photo, or type the figures from your bill below." });
    } catch {
      setScan({ state: "error", progress: 0, message: "Could not read the photo (the reader needs an internet connection the first time). You can type the figures from your bill below instead." });
    }
  };
  const sym = tariff?.currencySymbol ?? "";
  const cost = (n: number) => `${sym}${new Intl.NumberFormat("en-TT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)}`;
  const onCountry = (c: string) => {
    setCountry(c);
    const list = supportedUtilities[c];
    setUtility(list ? list[0] : "");
  };
  const addAppliance = (category: ApplianceCategory) => {
    const d = defaults[category];
    const isAc = category === "air_conditioner";
    setAppliances(old => [...old, {
      id: crypto.randomUUID(), name: categoryLabels[category], category,
      quantity: 1, watts: d.watts, hoursPerDay: d.hours, daysPerMonth: 30,
      essential: false, ...(isAc ? { acType: "inverter" as AcType, btu: 12000 } : {})
    }]);
  };
  const update = (id: string, patch: Partial<Appliance>) =>
    setAppliances(old => old.map(a => a.id === id ? { ...a, ...patch } : a));

  return <main>
    <header className="topbar">
      <div className="brand"><div className="brandmark"><Sun size={23}/></div><div><b>SolarWise</b><small>HOME ENERGY ASSESSMENT</small></div></div>
      <span className="pill"><span className="dot"/> Planning workspace</span>
    </header>

    <section className="hero">
      <div className="hero-copy">
        <span className="eyebrow">CALCULATE · COMPARE · SAVE</span>
        <h1>Find the right solar system for your home.</h1>
        <p>A thorough household energy assessment to estimate your electricity use, battery backup needs and solar system size.</p>
        <div className="hero-tags"><span><ShieldCheck size={15}/> Battery backup included</span><span><House size={15}/> Whole-home or partial solar</span></div>
      </div>
      <div className="sun-art"><div className="sun-core"><Sun size={58}/></div><div className="orbit orbit-one"/><div className="orbit orbit-two"/></div>
    </section>

    <div className="layout">
      <section className="maincol">
        <div className="section-heading"><div><span className="step">01</span><div><h2>Your home and location</h2><p>We'll use your location to select the correct utility tariff and solar conditions.</p></div></div></div>
        <div className="panel formgrid">
          <label>Country<select value={country} onChange={e=>onCountry(e.target.value)}><option>Trinidad and Tobago</option><option>United States</option><option>Canada</option><option>United Kingdom</option><option>Other</option></select></label>
          <label>Region / town<input value={region} onChange={e=>setRegion(e.target.value)} placeholder="e.g. Couva, Chaguanas, Arima"/></label>
          <label>Electricity provider{supportedUtilities[country]
            ? <select value={utility} onChange={e=>setUtility(e.target.value)}>{supportedUtilities[country].map(u=><option key={u}>{u}</option>)}</select>
            : <input value={utility} onChange={e=>setUtility(e.target.value)} placeholder="Utility provider"/>}</label>
          <label>Property type<select value={property} onChange={e=>setProperty(e.target.value)}><option>House</option><option>Apartment</option><option>Townhouse</option><option>Small business</option></select></label>
          <label>Number of occupants<input type="number" min="1" max="30" value={occupants} onChange={e=>setOccupants(Math.max(1, Number(e.target.value)))}/></label>
          {officialTariff ? <div className="tariff-card">
            <div className="tariff-head"><Receipt size={17}/><div><b>{officialTariff.utility} · {officialTariff.name}</b><small>Applied automatically for {officialTariff.country} · {officialTariff.appliesTo}</small></div><span className="badge-ok">Official tariff</span></div>
            <table className="tariff-table"><tbody>
              {officialTariff.blocks.map((b,i,arr)=><tr key={i}><td>{b.upToKwh===null ? (i===0 ? "All kWh" : `Over ${arr[i-1].upToKwh!.toLocaleString()} kWh`) : `${i===0?1:(arr[i-1].upToKwh!+1).toLocaleString()}–${b.upToKwh.toLocaleString()} kWh`} per {officialTariff.billingPeriodMonths}-month cycle</td><td>{officialTariff.currencySymbol}{b.rate.toFixed(officialTariff.id==="tt-ttec-rate-b"?3:2)} / kWh</td></tr>)}
              <tr><td>Customer charge per {officialTariff.billingPeriodMonths} months</td><td>{officialTariff.currencySymbol}{officialTariff.fixedChargePerPeriod.toFixed(2)}</td></tr>
              <tr><td>Minimum bill per {officialTariff.billingPeriodMonths} months</td><td>{officialTariff.currencySymbol}{officialTariff.minimumBillPerPeriod.toFixed(2)}</td></tr>
            </tbody></table>
            <small className="tariff-meta">Effective {fmtDate(officialTariff.effectiveFrom)} · checked against the official source on {fmtDate(officialTariff.verifiedOn)} · <a href={officialTariff.sourceUrl} target="_blank" rel="noreferrer">{officialTariff.sourceLabel} <ExternalLink size={10}/></a></small>
            {officialTariff.notes.map(n=><small className="tariff-meta" key={n}>• {n}</small>)}
          </div> : <div className="tariff-card custom">
            <div className="tariff-head"><Info size={17}/><div><b>Official tariff not loaded for {country}{utility?` / ${utility}`:""} yet</b><small>SolarWise only uses verified, official rates. For now, enter the rate printed on your own electricity bill to see a cost estimate.</small></div></div>
            <div className="custom-grid">
              <label>Currency symbol<input value={currencySymbol} maxLength={4} onChange={e=>setCurrencySymbol(e.target.value)}/></label>
              <label>Price per kWh<input type="number" min="0" step="0.001" value={customRate} onChange={e=>setCustomRate(e.target.value)} placeholder="from your bill"/></label>
              <label>Fixed charge per month<input type="number" min="0" step="0.01" value={customFixed} onChange={e=>setCustomFixed(e.target.value)} placeholder="optional"/></label>
            </div>
          </div>}
        </div>

        <div className="section-heading"><div><span className="step">02</span><div><h2>Your electricity bill</h2><p>Add a recent bill so SolarWise can check its estimate against what you actually use.</p></div></div></div>
        <div className="panel bill-panel">
          <label className="upload-btn"><Camera size={17}/> Take or upload a photo of your bill<input type="file" accept="image/*" onChange={e=>{onBillPhoto(e.target.files?.[0]); e.target.value="";}}/></label>
          <small className="tariff-meta">The photo is read on your device and is never uploaded. The first scan downloads the reader (needs internet). Reading is best-effort, so always check the figures.</small>
          {billImg && <div className="bill-preview"><img src={billImg} alt="Your bill"/><div>
            {scan.state==="scanning" && <><b>{scan.message}</b><div className="bar"><span style={{width:`${Math.round(scan.progress*100)}%`}}/></div></>}
            {scan.state!=="scanning" && <small>{scan.message}</small>}
            {found && (found.amounts.length>0 || found.kwh.length>0) && <div className="chips">
              {found.amounts.length>0 && <span>Amounts found: {found.amounts.map(v=><button key={"a"+v} onClick={()=>setBillAmount(String(v))}>{v.toLocaleString()}</button>)}</span>}
              {found.kwh.length>0 && <span>kWh found: {found.kwh.map(v=><button key={"k"+v} onClick={()=>setBillKwh(String(v))}>{v.toLocaleString()}</button>)}</span>}
            </div>}
          </div></div>}
          <div className="custom-grid">
            <label>Amount billed for the period{sym?` (${sym})`:""}<input type="number" min="0" step="0.01" value={billAmount} onChange={e=>setBillAmount(e.target.value)} placeholder="current charges only"/></label>
            <label>kWh used (if printed on bill)<input type="number" min="0" value={billKwh} onChange={e=>setBillKwh(e.target.value)} placeholder="optional, most accurate"/></label>
            <label>Days in billing period<input type="number" min="25" max="95" value={billDays} onChange={e=>setBillDays(e.target.value)}/></label>
          </div>
          {cal.usable ? <div className="calib">
            <b>Your bill vs your appliance list</b>
            <p>Your bill works out to about <strong>{money(cal.measuredMonthlyKwh)} kWh/month</strong> ({cal.source==="kwh" ? "from the kWh printed on your bill" : tariff?.official ? `worked out from the amount using the ${tariff.utility} ${tariff.name} tariff` : "worked out from the amount and your rate"}). Your appliance list adds up to <strong>{money(cal.estimatedMonthlyKwh)} kWh/month</strong>{cal.estimatedBillPerPeriod!==null && tariff ? <>, which would cost about <strong>{cost(cal.estimatedBillPerPeriod)}</strong> per {tariff.billingPeriodMonths===1?"month":`${tariff.billingPeriodMonths} months`}</> : null}. That is <strong>{Math.abs(Math.round(cal.listVsBillPct))}% {cal.listVsBillPct>=0?"higher":"lower"}</strong> than your real usage.</p>
            <p className="muted">{cal.listVsBillPct>=0 ? "Your estimated hours are probably too high. Air conditioners and fridges cycle on and off, so they rarely run the full time." : "Your list probably misses some appliances, or hours are too low. Check pumps, fans, chargers and anything left on standby."}</p>
            <label className="essential"><input type="checkbox" checked={useBill} onChange={e=>setUseBill(e.target.checked)}/> Size my solar system on my real bill (recommended){useBill?` — appliance usage scaled ×${cal.scale.toFixed(2)} to match`:""}</label>
          </div> : <p className="muted">Enter the amount billed or the kWh used (or scan a photo) to check your estimate. {Number(billAmount)>0 && !tariff ? "An amount alone needs a tariff: enter your rate in section 01 or type the kWh from your bill." : ""}</p>}
        </div>

        <div className="section-heading"><div><span className="step">03</span><div><h2>Household appliances</h2><p>Add every appliance so SolarWise can estimate monthly and annual consumption.</p></div></div></div>
        <div className="panel appliance-panel">
          <div className="appliance-top"><div><b>Your appliance inventory</b><small>{appliances.length} appliance entries · Edit the estimates to match your home</small></div><span className="count">{appliances.length} added</span></div>
          <div className="add-row"><select id="new-category" defaultValue="air_conditioner">{categories.map(c=><option value={c} key={c}>{categoryLabels[c]}</option>)}</select><button className="add-btn" onClick={()=>{const el=document.getElementById("new-category") as HTMLSelectElement;addAppliance(el.value as ApplianceCategory)}}><Plus size={16}/> Add appliance</button></div>
          <div className="appliance-list">
            {appliances.map((a, index)=><article className="appliance" key={a.id}>
              <div className="appliance-title"><div className="appliance-number">{String(index+1).padStart(2,"0")}</div><div className="appliance-name"><b>{a.name}</b><small>{categoryLabels[a.category]}</small></div><button className="icon-btn" title="Remove appliance" onClick={()=>setAppliances(old=>old.filter(x=>x.id!==a.id))}><Trash2 size={16}/></button></div>
              <div className="fields">
                <label>Appliance name<input value={a.name} onChange={e=>update(a.id,{name:e.target.value})}/></label>
                <label>Quantity<input type="number" min="1" value={a.quantity} onChange={e=>update(a.id,{quantity:Math.max(1,Number(e.target.value))})}/></label>
                {a.category==="air_conditioner" && <>
                  <label>AC type<select value={a.acType} onChange={e=>{const t=e.target.value as AcType;update(a.id,{acType:t,watts:acWatts[t][a.btu ?? 12000]})}}>{Object.entries(acNames).map(([v,n])=><option value={v} key={v}>{n}</option>)}</select></label>
                  <label>Capacity<select value={a.btu} onChange={e=>{const b=Number(e.target.value);update(a.id,{btu:b,watts:acWatts[a.acType ?? "inverter"][b]})}}>{[9000,12000,18000,24000,30000,36000].map(b=><option value={b} key={b}>{b.toLocaleString()} BTU</option>)}</select></label>
                </>}
                <label>Average running watts<input type="number" min="1" value={a.watts} onChange={e=>update(a.id,{watts:Math.max(1,Number(e.target.value))})}/></label>
                <label>Hours per day<input type="number" min="0" max="24" step=".25" value={a.hoursPerDay} onChange={e=>update(a.id,{hoursPerDay:Math.min(24,Math.max(0,Number(e.target.value)))})}/></label>
                <label>Days per month<input type="number" min="0" max="31" value={a.daysPerMonth} onChange={e=>update(a.id,{daysPerMonth:Math.min(31,Math.max(0,Number(e.target.value)))})}/></label>
              </div>
              <label className="essential"><input type="checkbox" checked={a.essential} onChange={e=>update(a.id,{essential:e.target.checked})}/> Keep this appliance running during an outage</label>
              <label className="essential"><input type="checkbox" checked={a.simultaneous!==false} onChange={e=>update(a.id,{simultaneous:e.target.checked})}/> Can run at the same time as other appliances (counts toward inverter size)</label>
              <div className="appliance-kwh"><span>Estimated consumption</span><b>{money(a.watts*a.quantity*a.hoursPerDay*a.daysPerMonth/1000)} kWh / month{bill && result.monthlyKwh>0 ? ` · ≈ ${cost(bill.monthlyEquivalent*(a.watts*a.quantity*a.hoursPerDay*a.daysPerMonth/1000)/result.monthlyKwh)} / month` : ""}</b></div>
            </article>)}
          </div>
          <p className="helper">For refrigerators, pumps and other cycling appliances, enter average running watts and realistic daily operating hours. The detailed appliance library will later add model and efficiency-specific profiles.</p>
        </div>

        <div className="section-heading"><div><span className="step">04</span><div><h2>Backup and solar goals</h2><p>Tell SolarWise what you want the system to do. It sizes both an off-grid and a hybrid design.</p></div></div></div>
        <div className="panel goals-panel">
          <div className="goal"><div><b>Emergency backup duration</b><p>How long the hybrid battery should carry your backed-up appliances when the grid is down.</p></div>
            <div className="duration-options">{[12,24,48,72].map(h=><button key={h} className={backupHours===h?"duration active":"duration"} onClick={()=>setBackupHours(h)}>{h} hours</button>)}</div></div>
          <div className="goal"><div><b>What should the hybrid system keep running in an outage?</b><p>Tick appliances above as essential, or choose a wider scope.</p></div>
            <select value={scope} onChange={e=>setScope(e.target.value as BackupScope)}>{(Object.keys(scopeLabels) as BackupScope[]).map(k=><option key={k} value={k}>{scopeLabels[k]}</option>)}</select></div>
          <div className="goal"><div><b>How much of your electricity should solar replace? {offsetPct}%</b><p>Sizes the hybrid solar array to cut your grid use by this share. The off-grid system always covers 100%.</p></div>
            <input type="range" min={20} max={100} step={5} value={offsetPct} onChange={e=>setOffsetPct(Number(e.target.value))}/></div>
          <div className="goal"><div><b>Off-grid battery: days of autonomy</b><p>Days the battery alone can run the whole house with no sun. More days costs much more.</p></div>
            <div className="duration-options">{[1,2,3].map(d=><button key={d} className={autonomy===d?"duration active":"duration"} onClick={()=>setAutonomy(d)}>{d} day{d>1?"s":""}</button>)}</div></div>
          <details className="assumptions"><summary>Assumptions and prices (you can edit all of these)</summary>
            <div className="custom-grid">
              <label>Solar yield (kWh per kW per day)<input type="number" min="0" step="0.1" value={yieldStr ?? (isTT ? "4.3" : "")} onChange={e=>setYieldStr(e.target.value)} placeholder="look up at globalsolaratlas.info"/></label>
              <label>Battery usable depth (%)<input type="number" min="30" max="100" value={dodPct} onChange={e=>setDodPct(Math.min(100,Math.max(30,Number(e.target.value))))}/></label>
              <label>Battery round-trip efficiency (%)<input type="number" min="60" max="100" value={effPct} onChange={e=>setEffPct(Math.min(100,Math.max(60,Number(e.target.value))))}/></label>
              <label>Solar array installed price per kW<input type="number" min="0" value={pvPriceStr ?? ""} onChange={e=>setPvPriceStr(e.target.value)} placeholder="from installer quote"/></label>
              <label>Hybrid / off-grid inverter price per kW<input type="number" min="0" value={invPriceStr} onChange={e=>setInvPriceStr(e.target.value)} placeholder="from installer quote"/></label>
              <label>Battery price per kWh<input type="number" min="0" value={battPriceStr} onChange={e=>setBattPriceStr(e.target.value)} placeholder="from installer quote"/></label>
            </div>
            <small className="tariff-meta">Solar yield of 4.3 kWh/kW/day is the Global Solar Atlas national average for Trinidad and Tobago (as reported by PVknowhow). In Trinidad and Tobago the cost comes from the SolarWise package prices, so the three price boxes are only needed for custom quotes or other countries. Prices are in whatever currency your quotes use.</small>
          </details>
        </div>

        <div className="section-heading"><div><span className="step">05</span><div><h2>Your recommended systems</h2><p>Both options, side by side, sized from {scale!==1 ? "your real bill" : "your appliances"}.</p></div></div></div>
        {!rec.ready || !rec.offgrid || !rec.hybrid ? <div className="panel"><p className="muted">{rec.missing}</p></div> : (() => {
          const o = rec.offgrid, h = rec.hybrid;
          const kw = (n: number) => `${n.toFixed(1)} kW`;
          const hp = hybMatch.best, op = offMatch.best;
          const hybSavings = hp ? hp.monthlySavings : h.monthlySavings;
          const hybPayback = hp ? hp.paybackYears : h.paybackYears;
          const offPayback = op && o.annualSavings ? op.pkg.price / o.annualSavings : o.paybackYears;
          const specLine = (pk: SolarPackage) => `${pk.solarKw} kW solar · ${pk.inverterKw} kW inverter · ${pk.batteryKwhNominal} kWh ${pk.batteryType ?? "battery"}`;
          const pkgBox = (m: PackageMatch, kind: "hybrid" | "offgrid") => {
            if (catalogue.length === 0) return null;
            const f = m.best ?? m.closest;
            if (!f) return null;
            const met = !!m.best;
            const shortfalls: string[] = [];
            if (!met) {
              if (kind === "hybrid") {
                if (!f.inverterCoversBackup) shortfalls.push(`its inverter is smaller than the ${kw(h.inverterKw)} your backed-up appliances need`);
                if (f.backupHours < backupHours) shortfalls.push(`its battery gives about ${hrs(f.backupHours)} of backup, not ${backupHours} hours`);
              } else {
                if (!f.inverterCoversHouse) shortfalls.push(`its inverter is smaller than the ${kw(o.inverterKw)} the whole house needs`);
                if (f.offgridSolarCoverage < 1) shortfalls.push(`its solar covers about ${Math.round(f.offgridSolarCoverage * 100)}% of your daily use`);
                if (f.autonomyDays < o.autonomyDays) shortfalls.push(`its battery runs the whole house for about ${hrs(f.autonomyDays * 24)} without sun, not ${o.autonomyDays} day${o.autonomyDays > 1 ? "s" : ""}`);
              }
            }
            return <div className={met ? "pkg-box ok" : "pkg-box warn"}>
              <b>{met ? "Matching SolarWise package" : "No single SolarWise package fully covers this"}</b>
              <div className="pkg-name">{f.pkg.name}<span>{pm(f.pkg)}</span></div>
              <small>{specLine(f.pkg)}</small>
              {kind === "hybrid"
                ? <small>Backup for your {h.backedUpCount} chosen appliance{h.backedUpCount === 1 ? "" : "s"}: about <strong>{hrs(f.backupHours)}</strong>. Solar covers about <strong>{Math.round(f.solarOffsetPct)}%</strong> of your electricity.</small>
                : <small>Runs the whole house for about <strong>{hrs(f.autonomyDays * 24)}</strong> without sun. {f.offgridSolarCoverage >= 1 ? "Its solar array more than covers your daily use." : <>Solar covers about <strong>{Math.round(f.offgridSolarCoverage * 100)}%</strong> of daily use.</>}</small>}
              {!met && <small>{"Closest complete package: " + shortfalls.join("; ") + ". Talk to the installer about a custom or combined system."}</small>}
              {f.pkg.caution && <small>{f.pkg.caution}</small>}
            </div>;
          };
          const priceBlock = (c: typeof o.costs, f: PackageFit | null) => f
            ? <div className="recommend strong"><span>Package price ({f.pkg.name})</span><b>{pm(f.pkg)}</b></div>
            : costRows(c);
          const costRows = (c: typeof o.costs) => <>
            {c.pv !== null && <div className="recommend"><span>Solar panels (installed)</span><b>≈ {cost(c.pv)}</b></div>}
            {c.inverter !== null && <div className="recommend"><span>Inverter</span><b>≈ {cost(c.inverter)}</b></div>}
            {c.battery !== null && <div className="recommend"><span>Battery</span><b>≈ {cost(c.battery)}</b></div>}
            <div className="recommend strong"><span>Estimated installation cost</span><b>{c.total !== null ? `≈ ${cost(c.total)}` : "Add inverter and battery prices"}</b></div>
          </>;
          return <>
          <div className="sys-grid">
            <article className="sys-card">
              <div className="sys-head"><Unplug size={20}/><div><b>Off-grid system</b><small>No grid connection. Solar and batteries cover everything.</small></div></div>
              <div className="sys-headline">{kw(o.pvKw)} <em>solar</em> + {o.batteryKwh.toFixed(1)} kWh <em>battery</em></div>
              <div className="recommend"><span>Solar panels</span><b>{kw(o.pvKw)}</b></div>
              <div className="recommend"><span>Inverter (peak {money(o.load.peakWatts/1000)} kW incl. start-up surge)</span><b>{kw(o.inverterKw)}</b></div>
              <div className="recommend"><span>Battery (nominal) / usable</span><b>{o.batteryKwh.toFixed(1)} / {o.batteryUsableKwh.toFixed(1)} kWh</b></div>
              <div className="recommend"><span>Daily use / daily solar generation</span><b>{money(o.dailyUseKwh)} / {money(o.dailyGenerationKwh)} kWh</b></div>
              <div className="recommend"><span>Expected backup with no sun</span><b>{o.autonomyDays} day{o.autonomyDays>1?"s":""} (whole house)</b></div>
              {pkgBox(offMatch, "offgrid")}
              {priceBlock(o.costs, op)}
              <div className="recommend"><span>Grid bill avoided</span><b>{o.annualSavings!==null ? `≈ ${cost(o.annualSavings/12)} / month` : "Enter a rate"}</b></div>
              <div className="recommend"><span>Estimated payback</span><b>{offPayback!==null ? `${offPayback.toFixed(1)} years` : "Needs full cost"}</b></div>
              <ul className="pros"><li>No dependence on the utility.</li><li>Needs a much larger battery, and solar must meet all demand.</li><li>A backup generator may be needed in long spells of poor weather.</li></ul>
            </article>
            <article className="sys-card">
              <div className="sys-head"><PlugZap size={20}/><div><b>Hybrid system</b><small>Grid connected. Solar first, battery backup when the grid fails.</small></div></div>
              <div className="sys-headline">{kw(h.pvKw)} <em>solar</em> + {h.batteryKwh.toFixed(1)} kWh <em>battery</em></div>
              <div className="recommend"><span>Solar panels (offsets {offsetPct}% of use)</span><b>{kw(h.pvKw)}</b></div>
              <div className="recommend"><span>Hybrid inverter (backup loads peak {money(h.load.peakWatts/1000)} kW)</span><b>{kw(h.inverterKw)}</b></div>
              <div className="recommend"><span>Battery (nominal) / usable</span><b>{h.batteryKwh.toFixed(1)} / {h.batteryUsableKwh.toFixed(1)} kWh</b></div>
              <div className="recommend"><span>Daily solar generation</span><b>{money(h.dailyGenerationKwh)} kWh</b></div>
              <div className="recommend"><span>Backup: {h.backedUpCount} appliance{h.backedUpCount===1?"":"s"} ({money(h.backedUpDailyKwh)} kWh/day), battery only</span><b>≈ {h.backupHours>=48?`${(h.backupHours/24).toFixed(1)} days`:`${h.backupHours.toFixed(0)} hours`}</b></div>
              {pkgBox(hybMatch, "hybrid")}
              {priceBlock(h.costs, hp)}
              <div className="recommend"><span>Bill savings</span><b>{hybSavings!==null ? `≈ ${cost(hybSavings)} / month` : "Enter a rate"}</b></div>
              <div className="recommend"><span>Estimated payback</span><b>{hybPayback!==null ? `${hybPayback.toFixed(1)} years` : "Needs full cost"}</b></div>
              <ul className="pros"><li>Stays on the grid, which tops up when solar falls short.</li><li>Battery is sized for the appliances you chose, not the whole house.</li><li>Needs far less battery than off-grid.</li></ul>
            </article>
          </div>
          <div className="panel verdict">
            <b>Reading these results</b>
            <ul>
              {hybPayback!==null && <li>The hybrid system would take about <strong>{hybPayback.toFixed(1)} years</strong> to pay for itself through bill savings alone{hybPayback>=15 ? ", which is a long time" : ""}. Battery and inverter replacement are not included.</li>}
              {bill && bill.tariff.official && <li>Your average all-in price is about <strong>{cost(bill.averageRate)} per kWh</strong>. The lower the price you pay the grid, the longer solar takes to pay back, so backup power is often the stronger reason to buy a hybrid system.</li>}
              {offPayback!==null && offPayback > 0 && <li>Going fully off-grid removes your whole bill but needs <strong>{(o.batteryKwh/Math.max(h.batteryKwh,0.5)).toFixed(0)}× the battery</strong> of the hybrid design.</li>}
              <li>SolarWise assumes the grid pays nothing for exported power, so savings only count solar energy you use yourself. The hybrid size assumes your daytime loads and battery can use the share of solar you chose; a time-of-day load profile is a later milestone.</li>
              <li>{catalogue.length>0 ? "Prices are the SolarWise package prices. Package specs and prices should be confirmed with the installer before you buy." : "Costs use the prices in the assumptions above. Get quotes from installers before deciding."} These are planning estimates, not an equipment design.</li>
            </ul>
          </div></>; })()}

        {catalogue.length>0 && <>
          <div className="section-heading"><div><span className="step">06</span><div><h2>All SolarWise packages</h2><p>How each package suits your household, based on your appliances, backup goal and bill.</p></div></div></div>
          {fits.length===0 ? <div className="panel"><p className="muted">Add appliances and a solar yield to compare packages.</p></div> : <div className="panel">
            <div className="table-wrap"><table className="pkg-table"><thead><tr><th>Package</th><th>Price</th><th>Backup ({scope==="whole"?"whole house":scope==="essential_ac"?"essentials + AC":"essentials"})</th><th>Solar covers</th><th>Saves / month</th><th>Payback</th><th>For you</th></tr></thead><tbody>
              {fits.map(f=>{
                const best = hybMatch.best?.pkg.id===f.pkg.id;
                return <tr key={f.pkg.id} className={best?"best":""}>
                  <td><b>{f.pkg.name}</b><small>{f.pkg.group}</small></td>
                  <td>{pm(f.pkg)}</td>
                  <td>{f.complete ? hrs(f.backupHours) : "–"}</td>
                  <td>{Math.round(f.solarOffsetPct)}%</td>
                  <td>{f.monthlySavings!==null ? cost(f.monthlySavings) : "–"}</td>
                  <td>{f.paybackYears!==null ? `${f.paybackYears.toFixed(1)} yrs${f.complete?"":"*"}` : "–"}</td>
                  <td>{!f.complete ? "Components only" : best ? "Best match" : f.meetsHybrid ? "Meets your goal" : !f.inverterCoversBackup ? "Inverter too small" : "Backup too short"}</td>
                </tr>;
              })}
            </tbody></table></div>
            <small className="tariff-meta">*Components packages have no battery or inverter listed, so their savings assume you add the equipment needed to use the power, and their payback excludes that extra cost. The wind turbine's output is not counted because it depends on wind conditions. Backup hours assume the battery alone, with no sun. Solar share and savings follow your tariff tiers and assume no payment for exported power. For the residential and commercial packages, the first number in the name is assumed to be both the solar array and inverter rating, and batteries are assumed to be lithium at the usable depth in your assumptions (the 1.2kW package uses its lead-acid 50%). Confirm exact specs with the installer.</small>
            <div className="pkg-details">{catalogue.map(pk=><details key={pk.id}><summary>{pk.name} · {pm(pk)}{fitById.get(pk.id)?.monthlySavings!=null ? ` · saves ≈ ${cost(fitById.get(pk.id)!.monthlySavings!)} / month` : ""}</summary><p>{pk.summary}</p><ul>{pk.suitableFor.map(x=><li key={x}>{x}</li>)}</ul>{pk.caution && <p className="muted">{pk.caution}</p>}</details>)}</div>
          </div>}
        </>}

        {catalogue.length>0 && fits.length>0 && <>
          <div className="section-heading"><div><span className="step">07</span><div><h2>Plan to add more power over time</h2><p>Start with what you can afford now and grow towards your goals, one package step at a time.</p></div></div></div>
          {plan.length===0 ? <div className="panel"><p className="muted">No single package meets your backup goal yet, so a staged plan from this catalogue is not possible. Reduce the backup hours or appliances, or ask the installer for a custom system.</p></div> : <div className="panel plan">
            <ol className="plan-list">
              {plan.map(st=>{
                const f=st.fit;
                return <li key={st.fit.pkg.id}>
                  <div className="plan-dot">{st.index}</div>
                  <div className="plan-body">
                    <div className="plan-title"><span>{st.title}</span><b>{f.pkg.name}</b><em>{pm(f.pkg)}</em></div>
                    <small className="plan-goals">{st.goals.join(" · ")}</small>
                    <div className="plan-stats">
                      <span>Backup for your chosen appliances<b>{hrs(f.backupHours)}</b></span>
                      <span>Whole-house backup<b>{hrs(f.wholeHouseBackupHours)}</b></span>
                      <span>Solar covers<b>{Math.round(f.solarOffsetPct)}%</b></span>
                      <span>Saves<b>{f.monthlySavings!==null?`${cost(f.monthlySavings)} / month`:"–"}</b></span>
                    </div>
                    {st.stepCost!==null && <small className="plan-step">Cost of this step: about <strong>{pm({...f.pkg, price: st.stepCost})}</strong> more than stage {st.index-1}.{st.yearsOfSavingsToFund!==null && (st.yearsOfSavingsToFund>10 ? ` Savings from the previous stage alone would take about ${Math.round(st.yearsOfSavingsToFund)} years to cover it, so plan to fund this step separately.` : ` Savings from the previous stage would cover it in about ${st.yearsOfSavingsToFund.toFixed(1)} years.`)}</small>}
                  </div>
                </li>;
              })}
            </ol>
            <small className="tariff-meta">This plan assumes each step reuses the equipment from the stage before and costs the difference between the two package prices. Whether a package can really be expanded (more panels, a second inverter or more battery modules) and what that costs must be confirmed with the installer before you buy the first stage. Dates are not suggested: move up when your budget and needs change.</small>
          </div>}
        </>}
        </section>

      <aside className="sidecol">
        <div className="results-card">
          <div className="results-head"><span>LIVE ASSESSMENT</span><span className="live-dot">● LIVE</span></div>
          <h2>Your energy snapshot</h2>
          <p className="muted">{scale!==1 ? `Matched to your real bill (×${scale.toFixed(2)}).` : "Updates as you add and edit appliances."}</p>
          <div className="metric"><div className="metric-icon"><Zap size={18}/></div><div><small>Estimated monthly usage</small><strong>{money(monthlyKwh)} <em>kWh</em></strong></div></div>
          <div className="metric"><div className="metric-icon"><Sun size={18}/></div><div><small>Average daily usage</small><strong>{money(dailyKwh)} <em>kWh/day</em></strong></div></div>
          <div className="metric"><div className="metric-icon"><BatteryCharging size={18}/></div><div><small>Essential load per day</small><strong>{money(essentialDailyKwh)} <em>kWh/day</em></strong></div></div>
          <div className="divider"/>
          <h3>Estimated electricity bill</h3>
          {bill ? <>
            <div className="recommend"><span>Bill per {bill.tariff.billingPeriodMonths===1?"month":`${bill.tariff.billingPeriodMonths}-month cycle`} ({money(bill.periodKwh)} kWh)</span><b>{cost(bill.totalPerPeriod)}</b></div>
            {bill.tariff.billingPeriodMonths>1 && <div className="recommend"><span>Monthly equivalent</span><b>{cost(bill.monthlyEquivalent)}</b></div>}
            <div className="recommend"><span>Yearly cost</span><b>{cost(bill.annual)}</b></div>
            <div className="recommend"><span>Price of your next kWh</span><b>{cost(bill.marginalRate)}</b></div>
            <div className="recommend"><span>Average all-in price per kWh</span><b>{cost(bill.averageRate)}</b></div>
            <details className="breakdown"><summary>Bill breakdown</summary>
              {bill.lines.map(l=><div className="recommend" key={l.label}><span>{l.label} × {sym}{l.rate.toFixed(bill.tariff.id==="tt-ttec-rate-b"?3:2)}</span><b>{cost(l.amount)}</b></div>)}
              <div className="recommend"><span>Customer charge</span><b>{cost(bill.fixedCharge)}</b></div>
              {bill.minimumApplied && <div className="recommend"><span>Minimum bill applied</span><b>{cost(bill.totalPerPeriod)}</b></div>}
            </details>
            {bill.watchTriggered && bill.tariff.watch && <div className="notice warn"><TriangleAlert size={16}/><span>{bill.tariff.watch.message}</span></div>}
            <small className="footnote">{bill.tariff.official ? `Official ${bill.tariff.utility} ${bill.tariff.name}, before VAT.` : "Based on the rate you entered. Not an official tariff."} Estimates assume a 30-day month.</small>
          </> : <p className="muted">Enter your utility rate in section 01 to see a bill estimate.</p>}
          <div className="divider"/>
          <h3>Systems at a glance</h3>
          {rec.ready && rec.offgrid && rec.hybrid ? <>
            <div className="recommend"><span>Off-grid</span><b>{rec.offgrid.pvKw.toFixed(1)} kW + {rec.offgrid.batteryKwh.toFixed(1)} kWh</b></div>
            <div className="recommend"><span>Hybrid</span><b>{rec.hybrid.pvKw.toFixed(1)} kW + {rec.hybrid.batteryKwh.toFixed(1)} kWh</b></div>
            <small className="footnote">Full breakdown in section 05.</small>
          </> : <p className="muted">{rec.missing}</p>}
          <div className="notice"><Info size={16}/><span>These are planning estimates, not an equipment design. Real designs also need roof layout, shading, hourly usage and manufacturer limits.</span></div>
          <button className="primary" onClick={()=>window.print()}>Print assessment <ChevronRight size={17}/></button>
                  </div>
        <div className="side-note"><ShieldCheck size={19}/><div><b>No one-size-fits-all system.</b><p>SolarWise sizes both an off-grid and a hybrid system so you can compare them before you spend money.</p></div></div>
      </aside>
    </div>
    <footer><b>SolarWise</b><span>Built for informed energy decisions.</span><span>Development build 0.5.0</span></footer>
  </main>;
}
