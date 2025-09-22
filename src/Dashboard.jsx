
import React, { useMemo, useState } from "react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell
} from "recharts";
import products from "./products_static.json";

// ---------- helpers ----------
const fmtEuro = (n) =>
  isFinite(n)
    ? n.toLocaleString("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 })
    : "–";
const fmtEuro2 = (n) =>
  isFinite(n)
    ? n.toLocaleString("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 2 })
    : "–";
const fmtPct0 = (n) => (isFinite(n) ? `${Math.round(n)}%` : "–");
const fmtPct1 = (n) => (isFinite(n) ? `${(Math.round(n * 10) / 10).toFixed(1)}%` : "–");
const safeDiv = (a, b) => (b > 0 ? a / b : 0);

const COLORS = {
  "Above Benchmark": "#FF6B6B",
  "At Benchmark": "#4ECDC4",
  "Below Benchmark": "#45B7D1",
  "No Benchmark": "#96CEB4",
  Unknown: "#CBD5E1",
};

export default function CosmeticsAnalysisDashboard() {
  const [activeTab, setActiveTab] = useState("executive-summary");
  const [scenarioShift, setScenarioShift] = useState(20); // % of Above clicks behave like At

  // ---------- coercion helpers for numbers ----------
  const toNumber = (v) => (v === null || v === undefined || v === "" ? 0 : Number(v));

  const A = useMemo(() => {
    if (!products?.length) return null;

    // Normalize numeric columns
    const rows = products.map((p) => ({
      ...p,
      Clicks: toNumber(p.Clicks),
      ROAS: Number(p.ROAS) || 0,
      Cost: Number(p.Cost) || 0,
      Conversions: Number(p.Conversions) || 0,
      ConvValue: Number(p["Conv. value"]) || 0,
      Benchmark: p["Price Benchmark"] || "Unknown",
      TitleQuality: p["Title quality"] || "Unknown",
      Brand: p.Brand || "Unknown",
    }));

    const total = rows.length;
    const totals = rows.reduce(
      (acc, r) => {
        acc.revenue += r.ConvValue;
        acc.cost += r.Cost;
        acc.clicks += r.Clicks;
        acc.conversions += r.Conversions;
        return acc;
      },
      { revenue: 0, cost: 0, clicks: 0, conversions: 0 }
    );

    // group by benchmark
    const byBench = {};
    for (const r of rows) {
      const k = r.Benchmark;
      if (!byBench[k])
        byBench[k] = {
          key: k,
          count: 0,
          revenue: 0,
          cost: 0,
          clicks: 0,
          conversions: 0,
          roasSum: 0,
        };
      const g = byBench[k];
      g.count += 1;
      g.revenue += r.ConvValue;
      g.cost += r.Cost;
      g.clicks += r.Clicks;
      g.conversions += r.Conversions;
      g.roasSum += r.ROAS;
    }

    const benchmarkData = Object.values(byBench).map((g) => ({
      benchmark: g.key,
      count: g.count,
      percentage: (g.count / total) * 100,
      totalRevenue: g.revenue,
      totalCost: g.cost,
      totalClicks: g.clicks,
      totalConversions: g.conversions,
      avgRevenue: safeDiv(g.revenue, g.count),
      avgConversions: safeDiv(g.conversions, g.count),
      avgROASWeighted: safeDiv(g.revenue, g.cost) * 100,
      avgROASUnweighted: safeDiv(g.roasSum, g.count),
      CVR: safeDiv(g.conversions, g.clicks) * 100, // click→conversion rate (%)
      AOV: safeDiv(g.revenue, g.conversions),      // revenue per conversion
      RPC: safeDiv(g.revenue, g.clicks),           // revenue per click
      CPC: safeDiv(g.cost, g.clicks),              // cost per click
    }));

    const benchIndex = Object.fromEntries(benchmarkData.map((b) => [b.benchmark, b]));

    // revenue share
    const revenueByBenchmark = benchmarkData
      .map((b) => ({
        ...b,
        revenuePerProduct: b.count ? b.totalRevenue / b.count : 0,
        marketShare: totals.revenue ? (b.totalRevenue / totals.revenue) * 100 : 0,
      }))
      .sort((a, b) => b.totalRevenue - a.totalRevenue);

    // above benchmark products by revenue
    const aboveProducts = rows
      .filter((r) => r.Benchmark === "Above Benchmark")
      .sort((a, b) => b.ConvValue - a.ConvValue)
      .slice(0, 50);

    // brand grouping with weighted roas
    const brandMap = {};
    for (const r of rows) {
      const k = r.Brand;
      if (!brandMap[k])
        brandMap[k] = {
          brand: k,
          productCount: 0,
          revenue: 0,
          cost: 0,
          roasSum: 0,
          aboveCount: 0,
        };
      const g = brandMap[k];
      g.productCount += 1;
      g.revenue += r.ConvValue;
      g.cost += r.Cost;
      g.roasSum += r.ROAS;
      if (r.Benchmark === "Above Benchmark") g.aboveCount += 1;
    }
    const brandData = Object.values(brandMap)
      .map((g) => ({
        brand: g.brand,
        productCount: g.productCount,
        totalRevenue: g.revenue,
        avgROASWeighted: safeDiv(g.revenue, g.cost) * 100,
        avgROASUnweighted: safeDiv(g.roasSum, g.productCount),
        aboveBenchmarkCount: g.aboveCount,
        aboveBenchmarkPercent: g.productCount ? (g.aboveCount / g.productCount) * 100 : 0,
        revenuePerProduct: g.productCount ? g.revenue / g.productCount : 0,
      }))
      .sort((a, b) => b.totalRevenue - a.totalRevenue)
      .slice(0, 20);

    // opportunities
    const roasOverall = safeDiv(totals.revenue, totals.cost) * 100;
    const overpriced = rows
      .filter((r) => r.Benchmark === "Above Benchmark" && r.Cost > 0)
      .map((r) => ({ ...r, roasW: (r.ConvValue / r.Cost) * 100 }))
      .filter((r) => r.roasW < (benchIndex["At Benchmark"]?.avgROASWeighted || roasOverall))
      .sort((a, b) => b.ConvValue - a.ConvValue)
      .slice(0, 20);

    const scaleBase = rows
      .filter((r) => ["At Benchmark", "Below Benchmark"].includes(r.Benchmark) && r.Cost > 0)
      .map((r) => ({ ...r, roasW: (r.ConvValue / r.Cost) * 100 }))
      .filter((r) => r.roasW >= (benchIndex["At Benchmark"]?.avgROASWeighted || roasOverall));
    const medianRev = [...scaleBase].map((r) => r.ConvValue).sort((a, b) => a - b)[
      Math.floor(scaleBase.length / 2)
    ] || 0;
    const scaleCandidates = scaleBase
      .filter((r) => r.ConvValue <= medianRev)
      .sort((a, b) => b.roasW - a.roasW)
      .slice(0, 20);

    // scenario modelling – shift % of Above to perform like At
    const above = benchIndex["Above Benchmark"] || { totalClicks: 0, RPC: 0, CPC: 0 };
    const at = benchIndex["At Benchmark"] || { RPC: above.RPC, CPC: above.CPC };
    const shiftClicks = (above.totalClicks || 0) * (scenarioShift / 100);
    const deltaRevenue = shiftClicks * ((at.RPC || 0) - (above.RPC || 0));
    const deltaCost = shiftClicks * ((at.CPC || 0) - (above.CPC || 0));
    const newRevenue = totals.revenue + deltaRevenue;
    const newCost = totals.cost + deltaCost;

    return {
      totalProducts: total,
      totalRevenue: totals.revenue,
      totalCost: totals.cost,
      totalClicks: totals.clicks,
      benchmarkData,
      benchIndex,
      revenueByBenchmark,
      aboveProducts,
      brandData,
      percentAbove: (benchIndex["Above Benchmark"]?.count || 0) / total * 100,
      roasAboveWeighted: benchIndex["Above Benchmark"]?.avgROASWeighted || 0,
      opportunities: { overpriced, scaleCandidates },
      scenario: {
        shiftPercent: scenarioShift,
        deltaRevenue,
        deltaCost,
        baselineROAS: safeDiv(totals.revenue, totals.cost) * 100,
        newROAS: safeDiv(newRevenue, newCost) * 100,
        upliftPct: safeDiv(newRevenue - totals.revenue, totals.revenue) * 100,
      },
    };
  }, [scenarioShift]);

  if (!A) return <div className="p-6">No data.</div>;

  const tabs = [
    { id: "executive-summary", name: "Executive Summary", icon: "📋" },
    { id: "price-benchmark", name: "Price Benchmark", icon: "💰" },
    { id: "efficiency", name: "CVR • AOV • CPC", icon: "📐" },
    { id: "above-benchmark", name: "Above Benchmark", icon: "⬆️" },
    { id: "brand-performance", name: "Brand Performance", icon: "🏢" },
    { id: "opportunities", name: "Opportunities", icon: "🧭" },
  ];

  // ---------- small UI bits ----------
  const Tile = ({ label, value, sub }) => (
    <div className="text-center bg-white/10 border border-white/20 rounded-xl p-5 shadow">
      <div className="text-3xl font-bold text-white">{value}</div>
      <div className="text-slate-100/90">{label}</div>
      {sub ? <div className="text-xs text-slate-100/70 mt-1">{sub}</div> : null}
    </div>
  );

  // ---------- tab renderers ----------
  const Executive = () => (
    <div className="space-y-8">
      {/* Hero */}
      <div className="bg-gradient-to-r from-slate-900 to-slate-700 text-white p-8 rounded-2xl shadow-lg">
        <h1 className="text-4xl font-bold mb-2">Cosmetics Pricing Strategy Analysis</h1>
        <p className="text-slate-200 mb-6">Decision-grade view with spend-weighted ROAS</p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-5">
          <Tile label="Products Analyzed" value={A.totalProducts.toLocaleString()} />
          <Tile label="Total Revenue" value={fmtEuro(A.totalRevenue)} />
          <Tile label="Above Benchmark" value={fmtPct1(A.percentAbove)} sub="share of catalog" />
          <Tile label="Above ROAS (weighted)" value={fmtPct0(A.roasAboveWeighted)} />
        </div>
      </div>

      {/* Critical Finding */}
      <div className="bg-gradient-to-r from-red-50 to-orange-50 border-l-4 border-red-400 p-6 rounded-lg">
        <h2 className="text-2xl font-bold text-red-800 mb-3">🚨 Critical Strategic Finding</h2>
        <p className="text-red-700 text-lg font-medium">
          {fmtPct1(A.percentAbove)} of products are priced <strong>above the market price benchmark</strong> and deliver lower spend-weighted ROAS than competitively priced cohorts.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
          <div className="bg-white p-4 rounded-lg">
            <h3 className="font-semibold text-red-800 mb-2">The Problem</h3>
            <ul className="space-y-1 text-sm text-red-700">
              <li>• <strong>Priced above benchmark</strong> (weighted ROAS): <strong>{fmtPct0(A.benchIndex["Above Benchmark"]?.avgROASWeighted)}</strong></li>
              <li>• <strong>At benchmark price</strong> (weighted ROAS): <strong>{fmtPct0(A.benchIndex["At Benchmark"]?.avgROASWeighted)}</strong></li>
              <li>• <strong>Below benchmark price</strong> (weighted ROAS): <strong>{fmtPct0(A.benchIndex["Below Benchmark"]?.avgROASWeighted)}</strong></li>
            </ul>
          </div>
          <div className="bg-white p-4 rounded-lg">
            <h3 className="font-semibold text-green-800 mb-2">The Opportunity</h3>
            <ul className="space-y-1 text-sm text-green-700">
              <li>• CVR improves at competitive pricing</li>
              <li>• Scenario shift: estimated uplift <strong>{fmtPct1(A.scenario.upliftPct)}</strong> at {A.scenario.shiftPercent}% shift</li>
              <li>• Keep premium only for real differentiation</li>
            </ul>
          </div>
        </div>
      </div>

      {/* Performance Comparison + Scenario */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="bg-white p-6 rounded-xl shadow">
          <h3 className="text-lg font-semibold mb-4 text-slate-800">ROAS (Weighted) by Pricing Strategy</h3>
          <div className="space-y-3">
            {A.benchmarkData.map((b) => (
              <div
                key={b.benchmark}
                className="flex items-center justify-between p-3 rounded-lg"
                style={{ backgroundColor: `${COLORS[b.benchmark] || "#94a3b8"}15` }}
              >
                <div className="flex items-center gap-3">
                  <span className="w-3 h-3 rounded" style={{ backgroundColor: COLORS[b.benchmark] || "#94a3b8" }} />
                  <span className="font-medium">{b.benchmark}</span>
                </div>
                <div className="text-right">
                  <div className="font-bold">{fmtPct0(b.avgROASWeighted)}</div>
                  <div className="text-xs text-slate-500">{b.count} products</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white p-6 rounded-xl shadow">
          <h3 className="text-lg font-semibold mb-4 text-slate-800">Scenario: Reprice a Portion of “Above-Benchmark Price” → “At-Benchmark Price”</h3>
          <div className="space-y-3">
            <input
              type="range"
              min={0}
              max={100}
              value={A.scenario.shiftPercent}
              onChange={(e) => setScenarioShift(Number(e.target.value))}
              className="w-full"
            />
            <div className="flex justify-between text-sm text-slate-600">
              <span>{A.scenario.shiftPercent}% of clicks on <strong>above-benchmark priced</strong> items perform like the <strong>at-benchmark</strong> cohort</span>
              <span>Uplift: <strong>{fmtPct1(A.scenario.upliftPct)}</strong></span>
            </div>
            <div className="grid grid-cols-3 gap-4 mt-2">
              <div className="bg-slate-50 rounded-lg p-3">
                <div className="text-xs text-slate-500">Δ Revenue</div>
                <div className="font-semibold">{fmtEuro(A.scenario.deltaRevenue)}</div>
              </div>
              <div className="bg-slate-50 rounded-lg p-3">
                <div className="text-xs text-slate-500">Δ Cost</div>
                <div className="font-semibold">{fmtEuro(A.scenario.deltaCost)}</div>
              </div>
              <div className="bg-slate-50 rounded-lg p-3">
                <div className="text-xs text-slate-500">New ROAS</div>
                <div className="font-semibold">{fmtPct0(A.scenario.newROAS)}</div>
              </div>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed mt-2">
              We keep traffic constant and swap unit economics for the selected share of the <strong>above-benchmark price</strong> cohort to match the <strong>at-benchmark</strong> cohort.
              ΔRevenue = shifted_clicks × (RPC<sub>at</sub> − RPC<sub>above</sub>); ΔCost = shifted_clicks × (CPC<sub>at</sub> − CPC<sub>above</sub>); New ROAS = (revenue + ΔRevenue) / (cost + ΔCost).
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  const Bench = () => (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-red-50 to-orange-50 border-l-4 border-red-500 p-4 rounded">
        <h3 className="font-bold text-lg mb-2 text-red-800">Pricing Strategy Paradox</h3>
        <p className="text-red-700">
          Products <strong>priced above the benchmark price</strong> underperform on spend-weighted ROAS vs. at/ below-benchmark cohorts.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-xl shadow">
          <h3 className="font-semibold mb-4">Price Benchmark Distribution</h3>
          <ResponsiveContainer width="100%" height={300}>
            <PieChart>
              <Pie
                data={A.benchmarkData}
                dataKey="count"
                nameKey="benchmark"
                cx="50%"
                cy="50%"
                outerRadius={100}
                label={({ benchmark, percentage }) => `${benchmark}: ${fmtPct1(percentage)}`}
              >
                {A.benchmarkData.map((e, i) => (
                  <Cell key={i} fill={COLORS[e.benchmark] || "#8884d8"} />
                ))}
              </Pie>
              <Tooltip formatter={(v) => [v, "Products"]} />
            </PieChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white p-6 rounded-xl shadow">
          <h3 className="font-semibold mb-4">ROAS (Weighted) by Benchmark</h3>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={A.benchmarkData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="benchmark" angle={-45} textAnchor="end" height={80} />
              <YAxis label={{ value: "ROAS % (weighted)", angle: -90, position: "insideLeft" }} />
              <Tooltip formatter={(v) => [fmtPct0(v), "Weighted ROAS"]} />
              <Bar dataKey="avgROASWeighted" fill="#3498db" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-xl shadow">
          <h3 className="font-semibold mb-4">Revenue per Product by Benchmark</h3>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={A.revenueByBenchmark}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="benchmark" angle={-45} textAnchor="end" height={80} />
              <YAxis label={{ value: "Revenue per Product (€)", angle: -90, position: "insideLeft" }} />
              <Tooltip formatter={(v) => [fmtEuro2(v), "Rev / Product"]} />
              <Bar dataKey="revenuePerProduct" fill="#27ae60" />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="bg-white p-6 rounded-xl shadow">
          <h3 className="font-semibold mb-4">Revenue Share by Benchmark</h3>
          <ResponsiveContainer width="100%" height={300}>
            <PieChart>
              <Pie
                data={A.revenueByBenchmark}
                dataKey="totalRevenue"
                nameKey="benchmark"
                cx="50%"
                cy="50%"
                outerRadius={100}
                label={({ benchmark, marketShare }) => `${benchmark}: ${fmtPct1(marketShare)}`}
              >
                {A.revenueByBenchmark.map((e, i) => (
                  <Cell key={i} fill={COLORS[e.benchmark] || "#8884d8"} />
                ))}
              </Pie>
              <Tooltip formatter={(v) => [fmtEuro(v), "Total Revenue"]} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="bg-white p-6 rounded-xl shadow">
        <h3 className="font-semibold mb-4">Detailed Benchmark Metrics</h3>
        <div className="overflow-x-auto">
          <table className="min-w-full table-auto text-sm">
            <thead>
              <tr className="bg-gray-50">
                <th className="px-4 py-2 text-left">Benchmark</th>
                <th className="px-4 py-2 text-right">Products</th>
                <th className="px-4 py-2 text-right">ROAS (W)</th>
                <th className="px-4 py-2 text-right">Revenue</th>
                <th className="px-4 py-2 text-right">Avg Rev/Product</th>
                <th className="px-4 py-2 text-right">Avg Conversions</th>
                <th className="px-4 py-2 text-right">CVR</th>
                <th className="px-4 py-2 text-right">AOV</th>
                <th className="px-4 py-2 text-right">CPC</th>
              </tr>
            </thead>
            <tbody>
              {A.benchmarkData.map((row) => (
                <tr key={row.benchmark} className="border-t">
                  <td className="px-4 py-2">
                    <span className="inline-block w-3 h-3 rounded mr-2" style={{ backgroundColor: COLORS[row.benchmark] || "#8884d8" }} />
                    {row.benchmark}
                  </td>
                  <td className="px-4 py-2 text-right">
                    {row.count} ({fmtPct1(row.percentage)})
                  </td>
                  <td className="px-4 py-2 text-right font-semibold">{fmtPct0(row.avgROASWeighted)}</td>
                  <td className="px-4 py-2 text-right">{fmtEuro(row.totalRevenue)}</td>
                  <td className="px-4 py-2 text-right">{fmtEuro(row.avgRevenue)}</td>
                  <td className="px-4 py-2 text-right">{row.avgConversions.toFixed(2)}</td>
                  <td className="px-4 py-2 text-right">{fmtPct1(row.CVR)}</td>
                  <td className="px-4 py-2 text-right">{fmtEuro2(row.AOV)}</td>
                  <td className="px-4 py-2 text-right">{fmtEuro2(row.CPC)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  const Efficiency = () => (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-blue-50 to-green-50 border-l-4 border-blue-500 p-4 rounded">
        <h3 className="font-bold text-lg mb-2 text-blue-800">Unit Economics by Pricing Strategy</h3>
        <p className="text-blue-700">CVR (click→conversion), AOV, CPC per benchmark.</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-xl shadow">
          <h3 className="font-semibold mb-2">CVR</h3>
          <ResponsiveContainer width="100%" height={230}>
            <BarChart data={A.benchmarkData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="benchmark" tick={{ fontSize: 12 }} />
              <YAxis tickFormatter={(v) => `${Math.round(v)}%`} />
              <Tooltip formatter={(v) => [fmtPct0(v), "CVR"]} />
              <Bar dataKey="CVR" fill="#3b82f6" />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="bg-white p-6 rounded-xl shadow">
          <h3 className="font-semibold mb-2">AOV</h3>
          <ResponsiveContainer width="100%" height={230}>
            <BarChart data={A.benchmarkData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="benchmark" tick={{ fontSize: 12 }} />
              <YAxis tickFormatter={(v) => v.toLocaleString("nl-NL")} />
              <Tooltip formatter={(v) => [fmtEuro2(v), "AOV"]} />
              <Bar dataKey="AOV" fill="#10b981" />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="bg-white p-6 rounded-xl shadow">
          <h3 className="font-semibold mb-2">CPC</h3>
          <ResponsiveContainer width="100%" height={230}>
            <BarChart data={A.benchmarkData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="benchmark" tick={{ fontSize: 12 }} />
              <YAxis tickFormatter={(v) => v.toLocaleString("nl-NL")} />
              <Tooltip formatter={(v) => [fmtEuro2(v), "CPC"]} />
              <Bar dataKey="CPC" fill="#f59e0b" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );

  const Above = () => (
    <div className="space-y-6">
      <div className="bg-blue-50 border-l-4 border-blue-500 p-4 rounded">
        <h3 className="font-bold text-lg mb-2 text-blue-800">Above Benchmark Products</h3>
        <p className="text-blue-700">Track whether premium pricing yields proportional value.</p>
      </div>
      <div className="bg-white p-6 rounded-xl shadow">
        <h3 className="font-semibold mb-4">Top Performers by Revenue</h3>
        <div className="overflow-x-auto">
          <table className="min-w-full table-auto text-sm">
            <thead>
              <tr className="bg-gray-50">
                <th className="px-4 py-2 text-left">Product</th>
                <th className="px-4 py-2 text-left">Brand</th>
                <th className="px-4 py-2 text-right">Revenue</th>
                <th className="px-4 py-2 text-right">ROAS (W)</th>
                <th className="px-4 py-2 text-right">Conversions</th>
                <th className="px-4 py-2 text-right">Cost</th>
              </tr>
            </thead>
            <tbody>
              {A.aboveProducts.slice(0, 20).map((r, i) => (
                <tr key={i} className="border-t hover:bg-gray-50">
                  <td className="px-4 py-2">
                    <div className="max-w-xs">
                      <p className="truncate font-medium">{r.Title}</p>
                    </div>
                  </td>
                  <td className="px-4 py-2">{r.Brand}</td>
                  <td className="px-4 py-2 text-right">{fmtEuro(r.ConvValue)}</td>
                  <td className="px-4 py-2 text-right">{fmtPct0(safeDiv(r.ConvValue, r.Cost) * 100)}</td>
                  <td className="px-4 py-2 text-right">{(r.Conversions || 0).toFixed(1)}</td>
                  <td className="px-4 py-2 text-right">{fmtEuro2(r.Cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  const Brands = () => (
    <div className="space-y-6">
      <div className="bg-green-50 border-l-4 border-green-500 p-4 rounded">
        <h3 className="font-bold text-lg mb-2 text-green-800">Brand Performance</h3>
        <p className="text-green-700">Spend-weighted ROAS gives a fair, budget-aware view.</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-xl shadow">
          <h3 className="font-semibold mb-4">Top Brands by Revenue</h3>
          <ResponsiveContainer width="100%" height={390}>
            <BarChart data={A.brandData.slice(0, 10)} layout="vertical" margin={{ top: 20, right: 30, left: 100, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis type="number" />
              <YAxis dataKey="brand" type="category" width={100} tick={{ fontSize: 12 }} />
              <Tooltip formatter={(v) => [fmtEuro(v), "Revenue"]} />
              <Bar dataKey="totalRevenue" fill="#4ECDC4" />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="bg-white p-6 rounded-xl shadow">
          <h3 className="font-semibold mb-4">% Above Benchmark by Brand</h3>
          <ResponsiveContainer width="100%" height={390}>
            <BarChart data={A.brandData.slice(0, 10)} margin={{ top: 20, right: 30, left: 20, bottom: 80 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="brand" angle={-45} textAnchor="end" height={80} tick={{ fontSize: 11 }} />
              <YAxis label={{ value: "% Above", angle: -90, position: "insideLeft" }} />
              <Tooltip formatter={(v) => [fmtPct1(v), "% Above"]} />
              <Bar dataKey="aboveBenchmarkPercent" fill="#FF6B6B" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="bg-white p-6 rounded-xl shadow">
        <h3 className="font-semibold mb-4">Detailed Brand Table</h3>
        <div className="overflow-x-auto">
          <table className="min-w-full table-auto text-sm">
            <thead>
              <tr className="bg-gray-50">
                <th className="px-4 py-2 text-left">Brand</th>
                <th className="px-4 py-2 text-right">Products</th>
                <th className="px-4 py-2 text-right">Total Revenue</th>
                <th className="px-4 py-2 text-right">ROAS (W)</th>
                <th className="px-4 py-2 text-right">% Above</th>
                <th className="px-4 py-2 text-right">Rev/Product</th>
              </tr>
            </thead>
            <tbody>
              {A.brandData.slice(0, 15).map((b) => (
                <tr key={b.brand} className="border-t hover:bg-gray-50">
                  <td className="px-4 py-2 font-medium">{b.brand}</td>
                  <td className="px-4 py-2 text-right">{b.productCount}</td>
                  <td className="px-4 py-2 text-right">{fmtEuro(b.totalRevenue)}</td>
                  <td className="px-4 py-2 text-right">{fmtPct0(b.avgROASWeighted)}</td>
                  <td className="px-4 py-2 text-right">{fmtPct1(b.aboveBenchmarkPercent)}</td>
                  <td className="px-4 py-2 text-right">{fmtEuro2(b.revenuePerProduct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  const Opps = () => (
    <div className="space-y-6">
      <div className="bg-purple-50 border-l-4 border-purple-500 p-4 rounded">
        <h3 className="font-bold text-lg mb-2 text-purple-800">Opportunities</h3>
        <p className="text-purple-700">Data-driven shortlist of repricing and scaling candidates.</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-xl shadow">
          <h3 className="font-semibold mb-4">Potential Reprice (Above-Benchmark → At-Benchmark)</h3>
          <div className="overflow-x-auto">
            <table className="min-w-full table-auto text-sm">
              <thead>
                <tr className="bg-gray-50">
                  <th className="px-4 py-2 text-left">Product</th>
                  <th className="px-4 py-2 text-right">Revenue</th>
                  <th className="px-4 py-2 text-right">ROAS (W)</th>
                </tr>
              </thead>
              <tbody>
                {A.opportunities.overpriced.slice(0, 15).map((r, i) => (
                  <tr key={i} className="border-t hover:bg-gray-50">
                    <td className="px-4 py-2"><div className="max-w-xs"><p className="truncate">{r.Title}</p></div></td>
                    <td className="px-4 py-2 text-right">{fmtEuro(r.ConvValue)}</td>
                    <td className="px-4 py-2 text-right">{fmtPct0((r.ConvValue / r.Cost) * 100)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="bg-white p-6 rounded-xl shadow">
          <h3 className="font-semibold mb-4">Scale Candidates (High ROAS, Low Revenue)</h3>
          <div className="overflow-x-auto">
            <table className="min-w-full table-auto text-sm">
              <thead>
                <tr className="bg-gray-50">
                  <th className="px-4 py-2 text-left">Product</th>
                  <th className="px-4 py-2 text-right">Revenue</th>
                  <th className="px-4 py-2 text-right">ROAS (W)</th>
                </tr>
              </thead>
              <tbody>
                {A.opportunities.scaleCandidates.slice(0, 15).map((r, i) => (
                  <tr key={i} className="border-t hover:bg-gray-50">
                    <td className="px-4 py-2"><div className="max-w-xs"><p className="truncate">{r.Title}</p></div></td>
                    <td className="px-4 py-2 text-right">{fmtEuro(r.ConvValue)}</td>
                    <td className="px-4 py-2 text-right">{fmtPct0((r.ConvValue / r.Cost) * 100)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen" style={{ backgroundColor: "#f8fafc" }}>
      <div className="max-w-7xl mx-auto px-4 py-8">
        <h1 className="text-2xl font-bold mb-4" style={{ color: "#1e293b" }}>
          Cosmetics Product Analysis Dashboard
        </h1>

        <nav className="flex space-x-1 bg-white rounded-lg p-1 shadow mb-6">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`px-4 py-2 rounded-md text-sm font-medium transition-colors duration-200 flex items-center space-x-2 ${activeTab === t.id ? "bg-slate-700 text-white" : "hover:bg-gray-100 text-slate-600"}`}
            >
              <span>{t.icon}</span>
              <span>{t.name}</span>
            </button>
          ))}
        </nav>

        <div className="min-h-96">
          {activeTab === "executive-summary" && <Executive />}
          {activeTab === "price-benchmark" && <Bench />}
          {activeTab === "efficiency" && <Efficiency />}
          {activeTab === "above-benchmark" && <Above />}
          {activeTab === "brand-performance" && <Brands />}
          {activeTab === "opportunities" && <Opps />}
        </div>
      </div>
    </div>
  );
}
