import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import axios from "axios";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";

/* ============================
   Utilities: INR formatting
   ============================ */
const fmtINRPlain = (n) =>
  Number(n ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 0 });

const fmtINRCurrency = (n) =>
  Number(n ?? 0).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  });

const fmtINRCompact = (n) => {
  const v = Number(n ?? 0);
  const sign = v < 0 ? "-" : "";
  const abs = Math.abs(v);
  if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(1)}Cr`;
  if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(1)}L`;
  if (abs >= 1e3) return `${sign}₹${(abs / 1e3).toFixed(1)}k`;
  return `${sign}₹${fmtINRPlain(abs)}`;
};

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

/* ============================
   Risk–Reward helpers (NEW)
   ============================ */
// Constants
const RISK_FREE_RATE = 0.06; // illustrative risk-free (FD-ish, India)
const RHO_WITHIN = { LOW: 0.60, MID: 0.50, HIGH: 0.70 };
const RHO_ACROSS = {
  LOW:  { MID: 0.30, HIGH: 0.20 },
  MID:  { LOW: 0.30, HIGH: 0.50 },
  HIGH: { LOW: 0.20, MID: 0.50 },
};

// Build flat list of selected assets with portfolio weights
function buildSelectedAssetsFlat(allocNorm, selectedAssets, ASSETS, surplus) {
  const entries = [];
  ["LOW", "MID", "HIGH"].forEach((key) => {
    const allocPct = allocNorm[key.toLowerCase()] ?? 0;
    const sel = selectedAssets[key.toLowerCase()] || [];
    const bucketPrincipal = (allocPct / 100) * surplus;
    const n = sel.length || 0;
    const perAssetPrincipal = n > 0 ? bucketPrincipal / n : 0;
    sel.forEach((label) => {
      const a = (ASSETS[key] || []).find((x) => x.label === label);
      if (a) {
        const w = (allocPct / 100) * (n > 0 ? 1 / n : 0);
        entries.push({
          bucket: key,
          label: a.label,
          rate: a.rate,
          vol: a.vol,
          downsideVol: a.downsideVol,
          principal: perAssetPrincipal,
          weight: w,
        });
      }
    });
  });
  return entries;
}

// Portfolio metrics using pairwise covariance with bucket-based rho
function computePortfolioRiskMetrics(items) {
  const mu = items.reduce((acc, it) => acc + it.weight * it.rate, 0);
  let varSum = 0;
  for (let i = 0; i < items.length; i++) {
    varSum += Math.pow(items[i].weight, 2) * Math.pow(items[i].vol, 2);
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      let rho = 0.15;
      if (a.bucket === b.bucket) rho = RHO_WITHIN[a.bucket];
      else rho = RHO_ACROSS[a.bucket]?.[b.bucket] ?? RHO_ACROSS[b.bucket]?.[a.bucket] ?? rho;
      varSum += 2 * a.weight * b.weight * rho * a.vol * b.vol;
    }
  }
  const sigma = Math.sqrt(varSum);
  const sharpe = (mu - RISK_FREE_RATE) / (sigma || 1e-9);
  const sortino = (mu - RISK_FREE_RATE) / (
    Math.sqrt(items.reduce((acc, it) => acc + Math.pow(it.weight * (it.downsideVol ?? it.vol), 2), 0)) || 1e-9
  );

  // 1-month normal VaR at 95%: VaR = -(μ_m - z * σ_m), z=1.645
  const mu_m = mu / 12;
  const sigma_m = sigma / Math.sqrt(12);
  const VaR95_1m = -(mu_m - 1.645 * sigma_m); // fraction of portfolio value

  return { mu, sigma, sharpe, sortino, VaR95_1m };
}

// Per-asset risk-adjusted rows
function perAssetRiskRows(items) {
  return items.map((it) => {
    const sharpe = (it.rate - RISK_FREE_RATE) / (it.vol || 1e-9);
    const sortino = (it.rate - RISK_FREE_RATE) / ((it.downsideVol ?? it.vol) || 1e-9);
    const mu_m = it.rate / 12;
    const sigma_m = it.vol / Math.sqrt(12);
    const VaR95_1m = -(mu_m - 1.645 * sigma_m) * it.principal; // ₹ loss estimate
    return {
      bucket: it.bucket,
      label: it.label,
      allocPctOfPortfolio: (it.weight * 100).toFixed(2),
      expectedReturnAnnual: it.rate,
      volatilityAnnual: it.vol,
      sharpe,
      sortino,
      var95_1m_amount: VaR95_1m,
    };
  });
}

// Risk–reward table (as requested)
const RiskRewardTable = ({ rows, fmtINR }) => (
  <div className="mt-2 overflow-x-auto rounded-xl border bg-white shadow-lg">
    <table className="min-w-full text-sm">
      <thead className="bg-gray-50">
        <tr>
          <th className="px-3 py-2 text-left">Bucket</th>
          <th className="px-3 py-2 text-left">Asset</th>
          <th className="px-3 py-2 text-right">% Alloc</th>
          <th className="px-3 py-2 text-right">Exp. Return (p.a.)</th>
          <th className="px-3 py-2 text-right">Volatility (p.a.)</th>
          <th className="px-3 py-2 text-right">Sharpe</th>
          <th className="px-3 py-2 text-right">Sortino</th>
          <th className="px-3 py-2 text-right">VaR 95% (1m)</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={`${r.bucket}-${r.label}`} className="border-t">
            <td className="px-3 py-2">{r.bucket}</td>
            <td className="px-3 py-2">{r.label}</td>
            <td className="px-3 py-2 text-right">{r.allocPctOfPortfolio}%</td>
            <td className="px-3 py-2 text-right">{(r.expectedReturnAnnual * 100).toFixed(1)}%</td>
            <td className="px-3 py-2 text-right">{(r.volatilityAnnual * 100).toFixed(1)}%</td>
            <td className="px-3 py-2 text-right">{r.sharpe.toFixed(2)}</td>
            <td className="px-3 py-2 text-right">{r.sortino.toFixed(2)}</td>
            <td className="px-3 py-2 text-right">₹ {fmtINR(r.var95_1m_amount)}</td>
          </tr>
        ))}
      </tbody>
    </table>
    <div className="px-3 py-2 text-[11px] text-gray-500">
      VaR 95% (1m) is an illustrative normal-approximation of 1-month loss; actual outcomes may differ.
    </div>
  </div>
);

/* ============================
   MultiSelectDropdown (with onOpenChange)
   ============================ */
const MultiSelectDropdown = ({
  label,
  options,          // [{label, value, rightText?}]
  selectedValues,   // string[]
  onChange,         // (newArray) => void
  buttonClassName = "",
  onOpenChange,     // (open:boolean) => void
  idPrefix = "msd",
}) => {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    onOpenChange?.(open);
  }, [open, onOpenChange]);

  const toggleValue = (val) => {
    const setVals = new Set(selectedValues || []);
    if (setVals.has(val)) setVals.delete(val);
    else setVals.add(val);
    onChange(Array.from(setVals));
  };

  const selectedText =
    selectedValues?.length > 0 ? `${selectedValues.length} selected` : "Select assets";

  return (
    <div className="relative">
      <button
        type="button"
        className={`w-full justify-between inline-flex items-center px-3 py-2 border rounded-md bg-white text-sm ${buttonClassName}`}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${idPrefix}-listbox`}
      >
        <span className="font-medium">{label}</span>
        <span className="text-gray-600">{selectedText}</span>
        <svg className="ml-2 h-4 w-4 text-gray-500" viewBox="0 0 20 20" fill="currentColor">
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 10.94l3.71-3.71a.75.75 0 111.06 1.06l-4.24 4.24a.75.75 0 01-1.06 0L5.21 8.29a.75.75 0 01.02-1.08z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {open && (
        <div
          id={`${idPrefix}-listbox`}
          className="absolute z-30 mt-2 w-full max-h-64 overflow-auto rounded-md border bg-white shadow-lg p-2 space-y-1"
          role="listbox"
          aria-multiselectable="true"
        >
          {options.map((opt) => {
            const checked = (selectedValues || []).includes(opt.value);
            return (
              <label
                key={opt.value}
                className="flex items-center justify-between px-2 py-1 rounded hover:bg-gray-50 cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleValue(opt.value)}
                    className="rounded"
                  />
                  <span className="text-sm text-gray-800">{opt.label}</span>
                </div>
                {opt.rightText && (
                  <span className="text-xs text-gray-500">{opt.rightText}</span>
                )}
              </label>
            );
          })}
          <div className="pt-2 text-[11px] text-gray-500">
            Equal split across selected assets within this bucket.
          </div>
          <div className="pt-1">
            <button
              className="text-xs text-blue-600 hover:underline"
              onClick={() => setOpen(false)}
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================
   Main Component
   ============================ */
const Portfolio = ({
  defaultSurplus = 25000,
  defaultAllocations = { low: 40, mid: 30, high: 30 },
  defaultRiskCategory = "Moderate",
}) => {
  /* ---- 0) State ---- */
  const [surplus, setSurplus] = useState(defaultSurplus);

  // dynamic category defaults
  const CATEGORY_DEFAULTS = useMemo(
    () => ({
      Conservative: { low: 60, mid: 30, high: 10 },
      Moderate:     { low: 40, mid: 30, high: 30 },
      Aggressive:   { low: 20, mid: 20, high: 60 },
    }),
    []
  );

  const [alloc, setAlloc] = useState({
    low: defaultAllocations.low ?? 0,
    mid: defaultAllocations.mid ?? 0,
    high: defaultAllocations.high ?? 0,
  });

  const [riskCategory, setRiskCategory] = useState(() => {
    const storedData = JSON.parse(localStorage.getItem("riskAppetiteData"));
    const category = storedData?.risk_result?.category || defaultRiskCategory; 
  });

  // assets
  const ASSETS = {
    LOW: [
      { index: "a", label: "Fixed Deposit (FD)", rate: 0.067, notes: "Bank Deposits", vol: 0.03, downsideVol: 0.02, riskScore: 1 },
      { index: "b", label: "Recurring Deposit (RD)", rate: 0.065, notes: "Bank Deposits", vol: 0.03, downsideVol: 0.02, riskScore: 1 },
    ],
    MID: [
      { index: "c", label: "Short Duration Fund (1–3 yrs)", rate: 0.09, notes: "Debt Fund", vol: 0.07, downsideVol: 0.05, riskScore: 2 },
      { index: "d", label: "Medium Duration Fund (3–5 yrs)", rate: 0.095, notes: "Debt Fund", vol: 0.08, downsideVol: 0.06, riskScore: 2 },
      { index: "e", label: "Long Duration Fund (>5 yrs)", rate: 0.10, notes: "Debt Fund", vol: 0.09, downsideVol: 0.07, riskScore: 2 },
    ],
    HIGH: [
      { index: "f", label: "S&P 500 Index Fund", rate: 0.14, notes: "Index Fund", vol: 0.18, downsideVol: 0.14, riskScore: 3 },
      { index: "g", label: "Nifty 50 Index Fund", rate: 0.16, notes: "Index Fund", vol: 0.20, downsideVol: 0.16, riskScore: 3 },
      { index: "h", label: "Nifty 500 Index Fund", rate: 0.15, notes: "Index Fund", vol: 0.22, downsideVol: 0.17, riskScore: 3 },
      { index: "i", label: "Nifty Next 50 Index Fund", rate: 0.18, notes: "Index Fund", vol: 0.28, downsideVol: 0.22, riskScore: 3 },
      { index: "j", label: "Large-Cap Fund", rate: 0.15, notes: "Equity MF", vol: 0.20, downsideVol: 0.16, riskScore: 3 },
      { index: "k", label: "Mid-Cap Fund", rate: 0.25, notes: "Equity MF", vol: 0.30, downsideVol: 0.24, riskScore: 3 },
      { index: "l", label: "Small-Cap Fund", rate: 0.30, notes: "Equity MF", vol: 0.35, downsideVol: 0.28, riskScore: 3 },
      { index: "m", label: "Flexi-Cap Fund", rate: 0.17, notes: "Equity MF", vol: 0.22, downsideVol: 0.18, riskScore: 3 },
      { index: "n", label: "Multi-Cap Fund", rate: 0.18, notes: "Equity MF", vol: 0.24, downsideVol: 0.19, riskScore: 3 },
      { index: "o", label: "Thematic / Sectoral", rate: 0.20, notes: "Smallcase", vol: 0.28, downsideVol: 0.22, riskScore: 3 },
      { index: "p", label: "Momentum", rate: 0.18, notes: "Smallcase", vol: 0.25, downsideVol: 0.20, riskScore: 3 },
      { index: "q", label: "Bitcoin (BTC)", rate: 1.50, notes: "Crypto (illustrative)", vol: 1.00, downsideVol: 0.80, riskScore: 4 },
      { index: "r", label: "Altcoins", rate: 1.00, notes: "Crypto (illustrative)", vol: 1.20, downsideVol: 1.00, riskScore: 4 },
    ],
  };

  const [selectedAssets, setSelectedAssets] = useState({
    low: [ASSETS.LOW[0].label],
    mid: [ASSETS.MID[0].label],
    high: [ASSETS.HIGH[0].label],
  });

  // chart mode
  const [chartMode, setChartMode] = useState("benefit"); // "benefit" | "total"

  // dropdown open flags to show risk window
  const [openLow, setOpenLow] = useState(false);
  const [openMid, setOpenMid] = useState(false);
  const [openHigh, setOpenHigh] = useState(false);

  // Save button state
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(null);

  // Portfolio data loading state
  const [loadingPortfolio, setLoadingPortfolio] = useState(true);
  const [portfolioError, setPortfolioError] = useState(null);

  /* ---- 1) Normalization ---- */
  const { allocNorm, normalized } = useMemo(() => {
    const sum = (alloc.low || 0) + (alloc.mid || 0) + (alloc.high || 0);
    if (sum <= 0) return { allocNorm: { low: 0, mid: 0, high: 0 }, normalized: false };
    if (Math.abs(sum - 100) < 1e-6) return { allocNorm: alloc, normalized: false };
    const factor = 100 / sum;
    return {
      allocNorm: {
        low: (alloc.low || 0) * factor,
        mid: (alloc.mid || 0) * factor,
        high: (alloc.high || 0) * factor,
      },
      normalized: true,
    };
  }, [alloc]);

  /* ---- 2) Risk meta & colors ---- */
  const [showTooltip, setShowTooltip] = useState(false);
  const [tooltipMessage, setTooltipMessage] = useState('');

  const showTooltipPopup = (message) => {
    setTooltipMessage(message);
    setShowTooltip(true);
    setTimeout(() => {
      setShowTooltip(false);
    }, 3000); // Hide after 3 seconds
  };


  const COLORS = {
    LOW: ["#10b981", "#34d399", "#059669"],
    MID: ["#f59e0b", "#fbbf24", "#d97706"],
    HIGH: ["#ef4444", "#f87171", "#dc2626", "#fb7185", "#f43f5e"],
    TOTAL: "#2563eb",
  };

  const RISK_META = {
    Conservative: { drawdown: "≈5–10%", badge: "bg-emerald-100 text-emerald-700", border: "border-emerald-300" },
    Moderate: { drawdown: "≈10–20%", badge: "bg-amber-100 text-amber-800", border: "border-amber-300" },
    Aggressive: { drawdown: "≈20–35%+", badge: "bg-rose-100 text-rose-700", border: "border-rose-300" },
  };
  const riskInfo = RISK_META[riskCategory] || RISK_META.Moderate;

  /* ---- 3) Months with baseline ---- */
  const months = [0, 1, 3, 6, 9, 12];

  const navigate = useNavigate();

  /* ---- 4) Data builder (monthly compounding) ---- */
  const getAsset = (group, label) => (ASSETS[group] || []).find((a) => a.label === label);
  const { data, lineDefs } = useMemo(() => {
    const buckets = [
      { key: "LOW", allocPct: allocNorm.low, selected: selectedAssets.low },
      { key: "MID", allocPct: allocNorm.mid, selected: selectedAssets.mid },
      { key: "HIGH", allocPct: allocNorm.high, selected: selectedAssets.high },
    ];

    const defs = [];
    const rows = months.map((m) => {
      const row = { month: `${m}m${m === 0 ? " (baseline)" : ""}` };
      let totalBenefit = 0;
      let totalValue = 0;

      buckets.forEach(({ key, allocPct, selected }) => {
        const bucketPrincipal = (allocPct / 100) * surplus;
        const assets = (selected || []).map((label) => getAsset(key, label)).filter(Boolean);
        const n = assets.length || 0;
        const perAssetPrincipal = n > 0 ? bucketPrincipal / n : 0;

        assets.forEach((asset, idx) => {
          const rAnnual = asset.rate;
          const value = perAssetPrincipal * Math.pow(1 + rAnnual / 12, m);
          const benefit = value - perAssetPrincipal;

          const dataKeyBase = `${key}-${slug(asset.label)}`;
          row[`benefit_${dataKeyBase}`] = Number(benefit.toFixed(2));
          row[`total_${dataKeyBase}`] = Number(value.toFixed(2));

          totalBenefit += benefit;
          totalValue += value;

          if (!defs.find((d) => d.dataKeyBase === dataKeyBase)) {
            defs.push({
              dataKeyBase,
              name: `${key}: ${asset.label}`,
              stroke: COLORS[key][idx % COLORS[key].length],
            });
          }
        });
      });

      row["total_benefit"] = Number(totalBenefit.toFixed(2));
      row["total_value"] = Number(totalValue.toFixed(2));
      return row;
    });

    return { data: rows, lineDefs: defs };
  }, [allocNorm, selectedAssets, surplus]);

  /* ---- 5) Dynamic risk classification logic ---- */
  // Infer category from allocation (normalized)
  const inferRiskCategoryFromAlloc = useCallback((aNorm) => {
    const low = aNorm.low || 0;
    const mid = aNorm.mid || 0;
    const high = aNorm.high || 0;
    if (high >= 60 || (high + mid) >= 80 && low < 20) return "Aggressive";
    if (low >= 50 && high <= 20) return "Conservative";
    return "Moderate";
  }, []);

  // Guard to avoid feedback loop when setting alloc from category selection
  const allocSetByCategory = useRef(false);

  // Chart ref for PDF capture
  const chartRef = useRef(null);

  // Function to show LLM advice tooltip
  const showLLMAdviceTooltip = () => {
    const riskData = localStorage.getItem('riskAppetiteData');
    if (riskData) {
      try {
        const parsed = JSON.parse(riskData);
        const llmAdvice = parsed.risk_result?.llm_advice;
        if (llmAdvice) {
          setTooltipMessage(llmAdvice);
          setShowTooltip(true);
          // Auto-hide after 8 seconds (longer for LLM advice)
          setTimeout(() => {
            setShowTooltip(false);
          }, 8000);
        }
      } catch (error) {
        console.error('Error parsing risk appetite data:', error);
      }
    }
  };

  // Show LLM advice when component mounts
  useEffect(() => {
    showLLMAdviceTooltip();
  }, []);

  // When riskCategory changes via dropdown, set allocations to defaults
  useEffect(() => {
    const def = CATEGORY_DEFAULTS[riskCategory];
    if (!def) return;
    allocSetByCategory.current = true;
    setAlloc({ ...def });
  }, [riskCategory, CATEGORY_DEFAULTS]);


  // When allocations change (user edits), re-infer category (unless it was just set by category)
  useEffect(() => {
    if (allocSetByCategory.current) {
      allocSetByCategory.current = false;
      return;
    }
    const newCat = inferRiskCategoryFromAlloc(allocNorm);
    if (newCat !== riskCategory) {
      setRiskCategory(newCat);
    }
  }, [allocNorm, inferRiskCategoryFromAlloc, riskCategory]);

  /* ---- 6) Options for dropdowns ---- */
  const optionsLOW = useMemo(
    () => ASSETS.LOW.map((a) => ({ label: a.label, value: a.label, rightText: `${(a.rate * 100).toFixed(1)}%` })),
    []
  );
  const optionsMID = useMemo(
    () => ASSETS.MID.map((a) => ({ label: a.label, value: a.label, rightText: `${(a.rate * 100).toFixed(1)}%` })),
    []
  );
  const optionsHIGH = useMemo(
    () => ASSETS.HIGH.map((a) => ({ label: a.label, value: a.label, rightText: `${(a.rate * 100).toFixed(1)}%` })),
    []
  );

  /* ---- 7) Fetch portfolio data from API ---- */
  useEffect(() => {
    const fetchPortfolioData = async () => {
      try {
        setLoadingPortfolio(true);
        setPortfolioError(null);
        
        const response = await axios.get('http://localhost:8080/api/portfolio');
        const portfolioData = response.data;
        
        // Update surplus from portfolio data
        if (portfolioData.surplus) {
          setSurplus(portfolioData.surplus);
        }
        
        // Update allocations from portfolio data
        if (portfolioData.low !== undefined && portfolioData.mid !== undefined && portfolioData.high !== undefined) {
          setAlloc({
            low: portfolioData.low,
            mid: portfolioData.mid,
            high: portfolioData.high,
          });
        }
        
        // Update risk category from portfolio data
        if (portfolioData.category) {
          setRiskCategory(portfolioData.category);
        }
        
        // Update selected assets from chosen_assets
        if (portfolioData.chosen_assets) {
          try {
            const chosenAssets = typeof portfolioData.chosen_assets === 'string' 
              ? JSON.parse(portfolioData.chosen_assets) 
              : portfolioData.chosen_assets;
            
            // Build index -> label map
            const idxToLabel = {};
            ["LOW", "MID", "HIGH"].forEach((k) => {
              (ASSETS[k] || []).forEach((a) => (idxToLabel[`${k}:${a.index}`] = a.label));
            });

            const next = { low: [], mid: [], high: [] };
            (chosenAssets.LOW || []).forEach((idx) => {
              const lbl = idxToLabel[`LOW:${idx}`];
              if (lbl) next.low.push(lbl);
            });
            (chosenAssets.MID || []).forEach((idx) => {
              const lbl = idxToLabel[`MID:${idx}`];
              if (lbl) next.mid.push(lbl);
            });
            (chosenAssets.HIGH || []).forEach((idx) => {
              const lbl = idxToLabel[`HIGH:${idx}`];
              if (lbl) next.high.push(lbl);
            });

            // Only set if at least something present
            if (next.low.length || next.mid.length || next.high.length) {
              setSelectedAssets((prev) => ({
                low: next.low.length ? next.low : prev.low,
                mid: next.mid.length ? next.mid : prev.mid,
                high: next.high.length ? next.high : prev.high,
              }));
            }
          } catch (parseError) {
            console.warn("Failed to parse chosen_assets from portfolio data", parseError);
          }
        }
        
      } catch (error) {
        console.error("Failed to fetch portfolio data:", error);
        setPortfolioError(error.response?.data?.detail || "Failed to load portfolio data");
      } finally {
        setLoadingPortfolio(false);
      }
    };

    fetchPortfolioData();
  }, []); // Run only once on mount

  /* ---- 8) Risk summary for overlay ---- */
  const { riskRows, portfolioRisk } = useMemo(() => {
    const flat = buildSelectedAssetsFlat(allocNorm, selectedAssets, ASSETS, surplus);
    return {
      riskRows: perAssetRiskRows(flat),
      portfolioRisk: computePortfolioRiskMetrics(flat),
    };
  }, [allocNorm, selectedAssets, ASSETS, surplus]);

  const anyDropdownOpen = openLow || openMid || openHigh;

  /* ---- 9) Handlers ---- */
  const onAllocNumber = useCallback(
    (key) => (e) => {
      const v = Number(e.target.value);
      const safe = Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 0;
      setAlloc((prev) => ({ ...prev, [key]: safe }));
    },
    []
  );

  const generatePdf = async () => {
    // 1) Capture the chart area (high-DPI)
    const chartNode = chartRef.current;
    if (!chartNode) throw new Error("Chart element not found");
    const canvas = await html2canvas(chartNode, {
      backgroundColor: "#ffffff",
      scale: 2,        // higher quality
      useCORS: true,   // in case of external images (safe for SVG too)
    });
    const imgData = canvas.toDataURL("image/png");

    // 2) Prepare the PDF document
    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const pageWidth = doc.internal.pageSize.getWidth();   // 297mm
    const pageHeight = doc.internal.pageSize.getHeight(); // 210mm
    const M = 10; // margin

    // 3) Header
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text("Portfolio Snapshot", M, 15);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    const ts = new Date().toLocaleString();
    doc.text(`Generated: ${ts}`, M, 21);

    // 4) Summary block (surplus, risk, allocations)
    const sumY = 30;
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.text("Summary", M, sumY);

    const allocText = `Low ${alloc.low}% | Mid ${alloc.mid}% | High ${alloc.high}%` +
      (normalized ? "  (normalized to 100% internally)" : "");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text(`Risk Category: ${riskCategory}`, M, sumY + 6);
    doc.text(`Monthly Surplus: ${surplus}`, M, sumY + 12);
    doc.text(`Allocation %: ${allocText}`, M, sumY + 18);

    // 5) Selected assets block
    const assetsY = sumY + 30;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("Selected Assets", M, assetsY);

    const toLine = (arr) => (arr.length ? arr.join(", ") : "None");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text(`LOW: ${toLine(selectedAssets.low)}`, M, assetsY + 6);
    doc.text(`MID: ${toLine(selectedAssets.mid)}`, M, assetsY + 12);
    doc.text(`HIGH: ${toLine(selectedAssets.high)}`, M, assetsY + 18);

    // 6) Chart image (scale to fit remaining area)
    const imgY = assetsY + 28;
    const imgW = pageWidth - M * 2;
    const ratio = canvas.height / canvas.width;
    const imgH = Math.min(pageHeight - imgY - M, imgW * ratio);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("Projection Chart", M, imgY - 5);

    doc.addImage(imgData, "PNG", M, imgY, imgW, imgH);

    // 7) Save
    const fname = `portfolio_${new Date().toISOString().slice(0, 10)}.pdf`;
    doc.save(fname);
  };

  const savePortfolioData = async () => {
    setSaving(true);
    try {
      // Prepare chosen assets data in the format expected by backend
      const chosenAssets = {
        LOW: selectedAssets.low.map(label => {
          const asset = ASSETS.LOW.find(a => a.label === label);
          return asset ? asset.index : null;
        }).filter(Boolean),
        MID: selectedAssets.mid.map(label => {
          const asset = ASSETS.MID.find(a => a.label === label);
          return asset ? asset.index : null;
        }).filter(Boolean),
        HIGH: selectedAssets.high.map(label => {
          const asset = ASSETS.HIGH.find(a => a.label === label);
          return asset ? asset.index : null;
        }).filter(Boolean)
      };

      const portfolioData = {
        category: riskCategory,
        surplus: surplus,
        high: alloc.high,
        mid: alloc.mid,
        low: alloc.low,
        chosen_assets: chosenAssets
      };

      const response = await axios.put('http://localhost:8080/api/portfolio', portfolioData);
      
      if (response.status === 200) {
        setSavedAt(new Date());
        console.log('Portfolio data saved successfully');
      }
    } catch (error) {
      console.error("Failed to save portfolio data:", error);
      alert("Failed to save portfolio data. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleExportPdf = async () => {
    setSaving(true);
    try {
      // Generate the PDF
      await generatePdf();
    } catch (e) {
      console.error("PDF generation failed:", e);
      alert("Failed to generate PDF. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  /* ============================
     Render (Full-screen layout)
     ============================ */
  return (
    <div className="w-full h-full bg-gray-50 overflow-hidden">
      {/* Top bar */}
      <div className="w-full flex items-center justify-between px-4 md:px-6 py-3 border-b bg-white">
        <div>
          <h2 className="text-xl font-semibold flex">Welcome to your Personalised Portfolio | You have been classified as &nbsp;<p className="font-mono text-2xl font-bold text-[#8884d8] underline">{riskCategory}</p>&nbsp; Risk Taker</h2>
          <p className="text-xs text-gray-500">
            Monthly compounding; baseline at 0 months. Rates/vol are illustrative.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/dashboard')}
            className="px-4 py-2 rounded-md text-sm font-medium text-white bg-[#8884d8] cursor-pointer"
          >
            Go to Dashboard!
          </button>
          <button
            onClick={savePortfolioData}
            disabled={saving || loadingPortfolio}
            className={`px-4 py-2 rounded-md text-sm font-medium ${
              saving || loadingPortfolio 
                ? "bg-gray-300 text-gray-500 cursor-wait" 
                : "bg-[#baffc9] cursor-pointer text-black"
            }`}
          >
            {saving ? "Saving..." : "Save Portfolio"}
          </button>
          
          <button
            onClick={handleExportPdf}
            disabled={saving || loadingPortfolio}
            className={`px-4 py-2 rounded-md text-sm font-medium text-white ${
              saving || loadingPortfolio ? "bg-blue-300 cursor-wait" : "bg-blue-600 hover:bg-blue-700"
            }`}
          >
            {saving ? "Generating PDF..." : "Export PDF"}
          </button>
          
          {savedAt && (
            <span className="text-xs text-gray-500">
              Saved at {savedAt.toLocaleTimeString()}
            </span>
          )}
        </div>
      </div>

      {/* Loading and Error States */}
      {loadingPortfolio && (
        <div className="w-full flex items-center justify-center py-8">
          <div className="text-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-2"></div>
            <p className="text-sm text-gray-600">Loading portfolio data...</p>
          </div>
        </div>
      )}

      {portfolioError && (
        <div className="w-full flex items-center justify-center py-8">
          <div className="text-center">
            <div className="text-red-600 mb-2">⚠️</div>
            <p className="text-sm text-red-600 mb-2">{portfolioError}</p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-blue-600 text-white rounded-md text-sm hover:bg-blue-700"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Main grid: full width and height - only show when not loading and no error */}
      {!loadingPortfolio && !portfolioError && (
        <div className="w-full h-[calc(100vh-64px)] p-4 md:p-6">
        <div className="w-full h-full bg-white rounded-2xl shadow-lg p-4 md:p-6 grid grid-cols-1 md:grid-cols-3 gap-6 overflow-hidden">
          {/* Left: Summary + Controls */}
          <div className="space-y-6 md:col-span-1 overflow-auto pr-2">
            {/* Risk Category Panel (dynamic) */}
            <div className={`p-4 rounded-xl border ${riskInfo.border}`}>
              <div className="flex items-center justify-between">
                <h2 className="text-sm text-gray-600">Risk Profile</h2>
                <select
                  className="text-sm border rounded-md px-2 py-1"
                  value={riskCategory}
                  onChange={(e) => setRiskCategory(e.target.value)}
                >
                  <option>Conservative</option>
                  <option>Moderate</option>
                  <option>Aggressive</option>
                </select>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <span className={`text-xs px-2 py-1 rounded-full ${riskInfo.badge}`}>
                  {riskCategory}
                </span>
                <span className="text-xs text-gray-600">Drawdown:</span>
                <span className="text-xs font-medium text-gray-800">{riskInfo.drawdown}</span>
              </div>
            </div>

            {/* Portfolio inputs */}
            <div className="p-4 rounded-xl border">
              <h2 className="text-sm text-gray-500">Your Portfolio</h2>
              <h1 className="text-xl font-semibold mt-2">Allocate Surplus Across Buckets</h1>
              <div className="mt-3 text-sm text-gray-600">
                Surplus: <span className="font-bold">{fmtINRCurrency(surplus)}</span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-3">
                {/* Low */}
                <div>
                  <label className="text-xs text-gray-500">Low %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={alloc.low}
                    onChange={onAllocNumber("low")}
                    className="w-full px-2 py-1 border rounded-md text-sm"
                  />
                </div>
                {/* Mid */}
                <div>
                  <label className="text-xs text-gray-500">Mid %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={alloc.mid}
                    onChange={onAllocNumber("mid")}
                    className="w-full px-2 py-1 border rounded-md text-sm"
                  />
                </div>
                {/* High */}
                <div>
                  <label className="text-xs text-gray-500">High %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={alloc.high}
                    onChange={onAllocNumber("high")}
                    className="w-full px-2 py-1 border rounded-md text-sm"
                  />
                </div>
              </div>

              <div className="mt-2 inline-flex items-center px-3 py-1 bg-blue-50 text-blue-700 rounded-full text-xs font-medium">
                {normalized ? "Allocations normalized to 100% internally." : "Allocations sum to 100%."}
              </div>
            </div>

            {/* Low bucket */}
            <div className="p-4 rounded-xl border">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-gray-700">Low</h3>
              </div>
              <MultiSelectDropdown
                idPrefix="low-bucket"
                label="Low-risk assets"
                options={optionsLOW}
                selectedValues={selectedAssets.low}
                onOpenChange={setOpenLow}
                onChange={(arr) => setSelectedAssets((p) => ({ ...p, low: arr }))}
              />
              {selectedAssets.low.length === 0 && (
                <div className="mt-2 text-xs text-gray-500">No assets selected; this bucket contributes 0.</div>
              )}
            </div>

            {/* Mid bucket */}
            <div className="p-4 rounded-xl border">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-gray-700">Mid</h3>
              </div>
              <MultiSelectDropdown
                idPrefix="mid-bucket"
                label="Mid-risk assets"
                options={optionsMID}
                selectedValues={selectedAssets.mid}
                onOpenChange={setOpenMid}
                onChange={(arr) => setSelectedAssets((p) => ({ ...p, mid: arr }))}
              />
            </div>

            {/* High bucket */}
            <div className="p-4 rounded-xl border">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-gray-700">High</h3>
              </div>
              <MultiSelectDropdown
                idPrefix="high-bucket"
                label="High-risk assets"
                options={optionsHIGH}
                selectedValues={selectedAssets.high}
                onOpenChange={setOpenHigh}
                onChange={(arr) => setSelectedAssets((p) => ({ ...p, high: arr }))}
              />
            </div>

            {/* Allocation status */}
            <div className="p-3 rounded-lg border bg-gray-50">
              <div className="text-xs text-gray-600">
                Current total:{" "}
                <span className="font-semibold">
                  {(alloc.low || 0) + (alloc.mid || 0) + (alloc.high || 0)}%
                </span>
              </div>
              {normalized ? (
                <div className="text-xs text-amber-600 mt-1">Auto-normalized to 100% internally for projection.</div>
              ) : (
                <div className="text-xs text-green-600 mt-1">Sum is 100%.</div>
              )}
            </div>
          </div>

          {/* Right: Chart / canvas */}
          <div className="md:col-span-2 p-5 rounded-xl border bg-gray-50 flex flex-col overflow-hidden">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold">Projection</h3>
                <p className="text-sm text-gray-500">
                  Based on splitting {fmtINRCurrency(surplus)} across Low/Mid/High and selected assets.
                </p>
              </div>

              {/* Chart mode toggle */}
              <div className="inline-flex rounded-md border overflow-hidden">
                <button
                  aria-label="Show projected return (benefit over principal)"
                  aria-pressed={chartMode === "benefit"}
                  className={`px-3 py-1.5 text-sm ${chartMode === "benefit" ? "bg-blue-600 text-white" : "bg-white text-gray-700"}`}
                  onClick={() => setChartMode("benefit")}
                >
                  Projected Return
                </button>
                <button
                  aria-label="Show total portfolio value"
                  aria-pressed={chartMode === "total"}
                  className={`px-3 py-1.5 text-sm ${chartMode === "total" ? "bg-blue-600 text-white" : "bg-white text-gray-700"}`}
                  onClick={() => setChartMode("total")}
                >
                  Total Value
                </button>
              </div>
            </div>

             {/* Chart area */}
             <div className="mt-4 flex-1" ref={chartRef}>
               <ResponsiveContainer width="100%" height={460}>
                <LineChart data={data} margin={{ top: 12, right: 24, left: 8, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="month" />
                  <YAxis tickFormatter={(v) => fmtINRCompact(v)} />
                  <Tooltip
                    formatter={(v, name) => [
                      fmtINRCurrency(v),
                      name === "Total"
                        ? chartMode === "benefit"
                          ? "Total Benefit"
                          : "Total Value"
                        : name,
                    ]}
                    labelFormatter={(label) => `Duration: ${label}`}
                  />
                  <Legend />

                  {lineDefs.map((d) => (
                    <Line
                      key={d.dataKeyBase}
                      type="monotone"
                      dataKey={chartMode === "benefit" ? `benefit_${d.dataKeyBase}` : `total_${d.dataKeyBase}`}
                      name={d.name}
                      stroke={d.stroke}
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  ))}

                  <Line
                    type="monotone"
                    dataKey={chartMode === "benefit" ? "total_benefit" : "total_value"}
                    name="Total"
                    stroke={COLORS.TOTAL}
                    strokeWidth={3}
                    dot={{ r: 4 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>

            {/* Month cards */}
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-6 gap-3 overflow-auto">
              {data.map((d) => (
                <div key={d.month} className="bg-white p-3 rounded-lg border">
                  <div className="text-xs text-gray-500">{d.month}</div>
                  <div className="text-lg font-semibold">
                    {fmtINRCurrency(chartMode === "benefit" ? d["total_benefit"] : d["total_value"])}
                  </div>
                  <div className="text-xs text-gray-400">
                    {chartMode === "benefit" ? "Projected Total Return" : "Total Portfolio Value"}
                  </div>
                </div>
              ))}
            </div>

            <div className="text-[11px] text-gray-500 mt-3">
              Returns are illustrative based on typical annualized rates and <strong>monthly compounding</strong>. Not investment advice.
            </div>
          </div>
        </div>
        </div>
      )}

      {/* Hovering Risk–Reward mini window (top-right) */}
      {anyDropdownOpen && (
        <div className="fixed top-4 right-4 w-[min(560px,calc(100vw-2rem))] z-50">
          <div className="rounded-xl border bg-white shadow-xl p-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold">Risk–Reward Snapshot</h4>
              {/* Portfolio headline metrics */}
              <div className="text-xs text-gray-600">
                μ: {(portfolioRisk.mu * 100).toFixed(1)}% &nbsp;|&nbsp; σ: {(portfolioRisk.sigma * 100).toFixed(1)}% &nbsp;|&nbsp; Sharpe: {portfolioRisk.sharpe.toFixed(2)} &nbsp;|&nbsp; Sortino: {portfolioRisk.sortino.toFixed(2)} &nbsp;|&nbsp; VaR95 (1m): {(portfolioRisk.VaR95_1m * 100).toFixed(1)}%
              </div>
            </div>
            <RiskRewardTable rows={riskRows} fmtINR={fmtINRPlain} />
          </div>
        </div>
      )}
      
      {showTooltip && (
        <div className="fixed bottom-6 right-6 z-50 max-w-xs rounded-xl bg-gray-800 text-white px-4 py-3 shadow-lg animate-fade-in">
          <p className="text-sm leading-snug">{tooltipMessage}</p>
        </div>
      )}
    </div>
  );
};



export default Portfolio;
