import React, { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import {
  TrendingUp,
  RefreshCw,
  Upload,
  AlertTriangle,
  Clock,
} from 'lucide-react';
import SidebarLayout from '../components/common/SidebarLayout';
import { marketService } from '../services/marketplaceService';
import { useAuth } from '../context/AuthContext';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend
);

export default function MarketIntelligencePage() {
  const { isAuthenticated } = useAuth();
  const [pricesData, setPricesData] = useState(null);
  const [selectedCrop, setSelectedCrop] = useState('');
  const [analysis, setAnalysis] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [fetchingLive, setFetchingLive] = useState(false);
  const [marketState, setMarketState] = useState('Karnataka');
  const [expectedPrice, setExpectedPrice] = useState('');
  const [expectedPriceQuery, setExpectedPriceQuery] = useState(null);
  const [transportCosts, setTransportCosts] = useState({});
  const [marketRecommendation, setMarketRecommendation] = useState(null);

  const loadPrices = useCallback(async () => {
    try {
      const data = await marketService.prices();
      setPricesData(data);
      if (!selectedCrop && data.available_crops?.length > 0) {
        setSelectedCrop(data.available_crops[0]);
      }
    } catch {
      toast.error('Failed to load stored market prices.');
    }
  }, [selectedCrop]);

  useEffect(() => {
    loadPrices();
  }, [loadPrices]);

  useEffect(() => {
    if (!selectedCrop) return;
    marketService
      .predict(selectedCrop, 7, expectedPriceQuery)
      .then(setAnalysis)
      .catch(() => setAnalysis(null));
  }, [selectedCrop, expectedPriceQuery]);

  useEffect(() => {
    setMarketRecommendation(null);
    setTransportCosts({});
  }, [selectedCrop]);

  const handleMarketRecommendation = async () => {
    try {
      const costs = Object.fromEntries(
        Object.entries(transportCosts)
          .filter(([, value]) => value !== '' && Number.isFinite(Number(value)))
          .map(([market, value]) => [market, Number(value)])
      );
      setMarketRecommendation(await marketService.recommend({
        crop_name: selectedCrop,
        days_ahead: 7,
        transport_costs_per_quintal: costs,
      }));
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Market ranking failed.');
    }
  };

  const handleFetchLivePrices = async () => {
    setFetchingLive(true);
    try {
      const data = await marketService.prices({
        live: true,
        ...(selectedCrop ? { crop_name: selectedCrop } : {}),
      });
      if (data.live_sync?.live_fetched) {
        toast.success(
          `Fetched ${data.live_sync.records_fetched} live prices from ${data.live_sync.platform}!`
        );
      } else {
        toast(data.live_sync?.error || 'Live feed unavailable; showing stored market records.');
      }
      await loadPrices();
    } catch {
      toast.error('Failed to fetch live market prices.');
    } finally {
      setFetchingLive(false);
    }
  };

  const handleSyncAgmarknet = async () => {
    setSyncing(true);
    try {
      const res = await marketService.sync({
        ...(selectedCrop ? { commodity: selectedCrop } : {}),
        ...(marketState.trim() ? { state: marketState.trim() } : {}),
        limit: 200,
      });
      toast.success(`Synced ${res.records_saved} records from ${res.source}!`);
      await loadPrices();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'External API sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  const handleCsvUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await marketService.importCsv(file);
      toast.success(
        `Imported ${res.records_saved} new rows and updated ${res.records_updated || 0} existing rows.`
      );
      await loadPrices();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'CSV import failed.');
    }
  };

  const priceHistory = (analysis?.historical_prices || []).filter(
    (row) => (row.price ?? row.modal_price) != null
  );
  const arrivalHistory = (analysis?.historical_prices || []).filter(
    (row) => row.arrival_metric_tonnes != null
  );

  const chartData = analysis
    ? {
        labels: [
          ...priceHistory.map((h) => h.date),
          ...(analysis.predictions || []).map((p) => `${p.date} (forecast)`),
        ],
        datasets: [
          {
            label: 'Observed price (₹/quintal)',
            data: [
              ...priceHistory.map((h) => h.price ?? h.modal_price),
              ...analysis.predictions.map(() => null),
            ],
            borderColor: '#16a34a',
            backgroundColor: '#22c55e',
            tension: 0.25,
          },
          {
            label: `${analysis.price_validation?.selected_method || 'Price forecast'} (₹/quintal)`,
            data: [
              ...priceHistory.map((_, idx) =>
                idx === priceHistory.length - 1
                  ? (priceHistory[idx].price ?? priceHistory[idx].modal_price)
                  : null
              ),
              ...analysis.predictions.map((p) => p.predicted_price ?? p.predicted_modal_price),
            ],
            borderColor: '#2563eb',
            backgroundColor: '#3b82f6',
            borderDash: [6, 4],
            tension: 0.25,
          },
        ],
      }
    : null;

  const arrivalChartData = analysis?.arrival_predictions?.length
    ? {
        labels: [
          ...arrivalHistory.map((h) => h.date),
          ...analysis.arrival_predictions.map((p) => `${p.date} (forecast)`),
        ],
        datasets: [
          {
            label: 'Observed arrivals (metric tonnes)',
            data: [
              ...arrivalHistory.map((h) => h.arrival_metric_tonnes),
              ...analysis.arrival_predictions.map(() => null),
            ],
            borderColor: '#d97706',
            backgroundColor: '#f59e0b',
            tension: 0.25,
          },
          {
            label: `${analysis.arrival_validation?.selected_method || 'Arrival forecast'} (metric tonnes)`,
            data: [
              ...arrivalHistory.map(() => null),
              ...analysis.arrival_predictions.map((p) => p.predicted_arrival_metric_tonnes),
            ],
            borderColor: '#7c3aed',
            backgroundColor: '#8b5cf6',
            borderDash: [6, 4],
            tension: 0.25,
          },
        ],
      }
    : null;

  const demandChartData = analysis?.demand_predictions?.length
    ? {
        labels: [
          ...(analysis.demand_history || []).map((row) => row.date),
          ...analysis.demand_predictions.map((row) => `${row.date} (forecast)`),
        ],
        datasets: [
          {
            label: 'Observed platform bids per day',
            data: [
              ...(analysis.demand_history || []).map((row) => row.daily_bids),
              ...analysis.demand_predictions.map(() => null),
            ],
            borderColor: '#0891b2',
            backgroundColor: '#06b6d4',
            tension: 0.25,
          },
          {
            label: `${analysis.demand_validation?.selected_method || 'Bid forecast'} (bids/day)`,
            data: [
              ...(analysis.demand_history || []).map(() => null),
              ...analysis.demand_predictions.map((row) => row.predicted_daily_bids),
            ],
            borderColor: '#9333ea',
            backgroundColor: '#a855f7',
            borderDash: [6, 4],
            tension: 0.25,
          },
        ],
      }
    : null;

  const marketDemandChartData = analysis?.market_demand_predictions?.length
    ? {
        labels: [
          ...(analysis.market_demand_history || []).map((row) => row.date),
          ...analysis.market_demand_predictions.map((row) => `${row.date} (forecast)`),
        ],
        datasets: [
          {
            label: 'Observed market demand (quintals)',
            data: [
              ...(analysis.market_demand_history || []).map((row) => row.demand_qty_quintal),
              ...analysis.market_demand_predictions.map(() => null),
            ],
            borderColor: '#0891b2',
            backgroundColor: '#06b6d4',
            tension: 0.25,
          },
          {
            label: `${analysis.market_demand_validation?.selected_method || 'Market demand forecast'} (quintals)`,
            data: [
              ...(analysis.market_demand_history || []).map(() => null),
              ...analysis.market_demand_predictions.map((row) => row.predicted_demand_qty_quintal),
            ],
            borderColor: '#9333ea',
            backgroundColor: '#a855f7',
            borderDash: [6, 4],
            tension: 0.25,
          },
        ],
      }
    : null;

  const inner = (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <TrendingUp className="w-6 h-6 text-agri-600" />
            Market Intelligence & ML Forecasting
          </h1>
          <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            Latest Data Update:{' '}
            {pricesData?.latest_updated_at
              ? new Date(pricesData.latest_updated_at).toLocaleString()
              : 'No external market data synced yet'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleFetchLivePrices}
            disabled={fetchingLive}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-emerald-600 text-emerald-700 dark:text-emerald-400 text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
          >
            <RefreshCw className={`w-4 h-4 ${fetchingLive ? 'animate-spin' : ''}`} />
            {fetchingLive ? 'Fetching Live...' : 'Fetch Live Prices'}
          </button>

          {isAuthenticated && (
            <>
              <input
                value={marketState}
                onChange={(e) => setMarketState(e.target.value)}
                aria-label="State for Agmarknet sync"
                placeholder="State (optional)"
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-900 text-xs"
              />
              <button
                onClick={handleSyncAgmarknet}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-semibold agri-gradient"
              >
                <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                Sync {selectedCrop || 'market'} data
              </button>
              <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-agri-600 text-agri-700 text-xs font-semibold cursor-pointer hover:bg-agri-50">
                <Upload className="w-4 h-4" />
                Import market CSV
                <input
                  type="file"
                  accept=".csv"
                  onChange={handleCsvUpload}
                  className="hidden"
                />
              </label>
            </>
          )}
        </div>
      </div>

      {/* Crop Selector */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-agri-100 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <label className="text-sm font-semibold">Analyze Crop:</label>
          {pricesData?.available_crops?.length > 0 ? (
            <select
              value={selectedCrop}
              onChange={(e) => {
                setSelectedCrop(e.target.value);
                setExpectedPriceQuery(null);
              }}
              className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm"
            >
              {pricesData.available_crops.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          ) : (
            <input
              placeholder="Enter crop name (e.g. Rice, Tomato)"
              value={selectedCrop}
              onChange={(e) => setSelectedCrop(e.target.value)}
              className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm"
            />
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <label className="flex-1 text-sm font-semibold">
            Your expected minimum price (INR/quintal)
            <input
              type="number"
              min="1"
              step="0.01"
              value={expectedPrice}
              onChange={(e) => setExpectedPrice(e.target.value)}
              placeholder="Enter your asking price"
              className="mt-1 w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm font-normal"
            />
          </label>
          <button
            type="button"
            disabled={!selectedCrop || !expectedPrice || Number(expectedPrice) <= 0}
            onClick={() => setExpectedPriceQuery(Number(expectedPrice))}
            className="px-4 py-2 rounded-xl text-white text-sm font-semibold agri-gradient disabled:opacity-50"
          >
            Compare price
          </button>
        </div>

        {!analysis ? (
          <div className="p-6 rounded-xl bg-slate-50 dark:bg-slate-800 text-sm text-slate-500">
            Import a dated CSV with commodity, price, arrivals, and optionally demand and transport costs, or sync Agmarknet records. Missing values stay blank. Baselines need 8 observations; Ridge needs 42 observations and a 10% validation improvement across three rolling windows.
          </div>
        ) : (
          <div className="space-y-5">
            {!analysis.prediction_available && (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 text-amber-800 dark:text-amber-200 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <strong>Price forecast unavailable:</strong> {analysis.price_forecast_reason || analysis.reason}
                </div>
              </div>
            )}

            {analysis.recommendation && (
              <div className="p-4 rounded-xl bg-agri-50 dark:bg-agri-950/30 border border-agri-200 text-sm text-agri-900 dark:text-agri-200">
                <strong>Market insight:</strong> {analysis.recommendation}
                <div className="text-[11px] text-slate-500 mt-1">
                  {analysis.model_info}
                </div>
                {analysis.forecast_source && (
                  <div className="text-[11px] text-slate-500 mt-1">
                    Data: {analysis.forecast_source} ({analysis.forecast_scope}).
                  </div>
                )}
                {analysis.forecast_source?.includes('Synthetic demo') && (
                  <div className="mt-2 rounded-lg bg-amber-100 dark:bg-amber-950/40 p-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                    Synthetic demonstration data. Prices, demand, arrivals, markets, and transport costs are generated examples, not real market information.
                  </div>
                )}
                {analysis.price_validation?.validation_mae != null && (
                  <div className="text-[11px] text-slate-500 mt-1">
                    Price holdout MAE: ₹{analysis.price_validation.validation_mae}/quintal
                    {' '}versus ₹{analysis.price_validation.baseline_mae}/quintal for the baseline.
                    {' '}Method used: {analysis.price_validation.selected_method}.
                  </div>
                )}
                {analysis.price_validation?.note && (
                  <div className="text-[11px] text-slate-500 mt-1">
                    {analysis.price_validation.note}
                  </div>
                )}
              </div>
            )}

            {analysis.expected_price_analysis && (
              <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-agri-100 dark:border-slate-800 text-sm">
                {analysis.expected_price_analysis.available ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <strong>Expected price check:</strong>
                      <span className={`px-2.5 py-1 rounded-full text-xs font-bold uppercase ${
                        analysis.expected_price_analysis.status === 'low'
                          ? 'bg-amber-100 text-amber-800'
                          : analysis.expected_price_analysis.status === 'high'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-green-100 text-green-800'
                      }`}>
                        {analysis.expected_price_analysis.status}
                      </span>
                      <span>INR {analysis.expected_price_analysis.expected_price.toLocaleString()}/quintal</span>
                    </div>
                    <p className="mt-2 text-slate-700 dark:text-slate-300">
                      Recent reference band: INR {analysis.expected_price_analysis.recent_reference_band.lower_25th_percentile.toLocaleString()} to {analysis.expected_price_analysis.recent_reference_band.upper_75th_percentile.toLocaleString()}/quintal.
                    </p>
                    <p className="text-slate-700 dark:text-slate-300">
                      Recent average: INR {analysis.expected_price_analysis.recent_7_observation_average.toLocaleString()}/quintal.
                      {analysis.expected_price_analysis.predicted_average != null && (
                        <> Seven-day forecast average: INR {analysis.expected_price_analysis.predicted_average.toLocaleString()}/quintal.</>
                      )}
                    </p>
                    <p className="mt-1">{analysis.expected_price_analysis.advice}</p>
                    <p className="mt-1 text-[11px] text-slate-500">{analysis.expected_price_analysis.method_note}</p>
                  </>
                ) : (
                  <p>{analysis.expected_price_analysis.reason}</p>
                )}
              </div>
            )}

            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-agri-100 dark:border-slate-800 text-sm">
              <strong>Where to sell</strong>
              {analysis.market_comparison?.length ? (
                <>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">The ranking uses predicted market price minus transport cost per quintal. Demo dataset costs are examples; you can replace them.</p>
                  <div className="mt-3 space-y-2">
                    {analysis.market_comparison.map((market) => (
                      <label key={market.market} className="flex flex-wrap items-center justify-between gap-2">
                        <span>{market.market} <span className="text-slate-500">(latest INR {market.latest_price.toLocaleString()}/quintal)</span></span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={transportCosts[market.market] ?? market.transport_cost_per_quintal_inr ?? ''}
                          onChange={(event) => setTransportCosts((current) => ({ ...current, [market.market]: event.target.value }))}
                          placeholder="Transport INR/quintal"
                          className="w-48 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
                        />
                      </label>
                    ))}
                  </div>
                  <button type="button" onClick={handleMarketRecommendation} className="mt-3 px-4 py-2 rounded-xl text-white text-sm font-semibold agri-gradient">Rank markets</button>
                  {marketRecommendation?.ranked_markets?.length ? (
                    <ol className="mt-3 list-decimal pl-5 space-y-1">
                      {marketRecommendation.ranked_markets.map((market) => (
                        <li key={market.market}>{market.market}: net forecast INR {market.predicted_net_price.toLocaleString()}/quintal (forecast INR {market.predicted_average_price.toLocaleString()} minus INR {market.transport_cost_per_quintal.toLocaleString()} transport).</li>
                      ))}
                    </ol>
                  ) : marketRecommendation?.reason ? <p className="mt-2 text-amber-700 dark:text-amber-300">{marketRecommendation.reason}</p> : null}
                </>
              ) : (
                <p className="mt-1 text-slate-600 dark:text-slate-300">{analysis.market_recommendation_reason || 'Named market records are needed to compare selling locations.'}</p>
              )}
            </div>

            {/* Demand Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-sm">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800">
                <span className="text-xs text-slate-500 block">Platform Activity</span>
                <span className="font-bold">{analysis.demand_analysis.signal}</span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800">
                <span className="text-xs text-slate-500 block">Market Demand Trend</span>
                <span className="font-bold capitalize">{analysis.demand_analysis.market_demand_signal || 'Unavailable'}</span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800">
                <span className="text-xs text-slate-500 block">Active Listings</span>
                <span className="font-bold">
                  {analysis.demand_analysis.active_listings}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800">
                <span className="text-xs text-slate-500 block">Platform Bids</span>
                <span className="font-bold">
                  {analysis.demand_analysis.active_bids}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800">
                <span className="text-xs text-slate-500 block">Price Observations</span>
                <span className="font-bold">{analysis.records_count}</span>
              </div>
            </div>

            <p className="text-xs text-slate-500">Market-demand forecasts use the imported demand field when available. Platform bid forecasts describe activity on AgriConnect only; arrivals describe supply. Synthetic demo data is for testing and is not real market evidence.</p>

            {chartData && analysis.historical_prices.length > 0 && (
              <div className="h-72">
                <Line
                  data={chartData}
                  options={{ responsive: true, maintainAspectRatio: false }}
                />
              </div>
            )}
            {arrivalChartData && (
              <div>
                <h3 className="text-sm font-semibold mb-2">Supply / arrival forecast</h3>
                <div className="h-72">
                  <Line data={arrivalChartData} options={{ responsive: true, maintainAspectRatio: false }} />
                </div>
              </div>
            )}
            {marketDemandChartData && (
              <div>
                <h3 className="text-sm font-semibold mb-2">Market demand forecast</h3>
                <div className="h-72">
                  <Line data={marketDemandChartData} options={{ responsive: true, maintainAspectRatio: false }} />
                </div>
                {analysis.market_demand_validation?.validation_mae != null && (
                  <p className="mt-1 text-xs text-slate-500">
                    Holdout MAE: {analysis.market_demand_validation.validation_mae} quintals versus {analysis.market_demand_validation.baseline_mae} for {analysis.market_demand_validation.baseline_method}; selected {analysis.market_demand_validation.selected_method}.
                  </p>
                )}
              </div>
            )}
            {!analysis.arrival_predictions?.length && (
              <p className="text-xs text-slate-500">
                Arrival forecast unavailable: {analysis.arrival_forecast_reason || 'not enough dated arrival history'}
              </p>
            )}
            {demandChartData ? (
              <div>
                <h3 className="text-sm font-semibold mb-2">Platform bid activity forecast</h3>
                <div className="h-72">
                  <Line data={demandChartData} options={{ responsive: true, maintainAspectRatio: false }} />
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Platform demand forecast unavailable: {analysis.demand_forecast_reason || 'not enough dated bid history'}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Real Mandi Records Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-agri-100 dark:border-slate-800 p-5">
        <h2 className="text-lg font-bold mb-3">
          Stored Market Records ({pricesData?.count || 0})
        </h2>
        {!pricesData?.records?.length ? (
          <p className="text-sm text-slate-500">
            No market price records stored yet. Use &ldquo;Sync data.gov.in&rdquo; (with{' '}
            <code>DATA_GOV_API_KEY</code>) or &ldquo;Import market CSV&rdquo;.
          </p>
        ) : (
          <div className="overflow-x-auto max-h-80">
            <table className="w-full text-xs text-left">
              <thead className="uppercase text-slate-500 border-b border-slate-100 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 pr-4">Crop</th>
                  <th className="py-2 pr-4">Market / District</th>
                  <th className="py-2 pr-4">Price (₹/quintal)</th>
                  <th className="py-2 pr-4">MSP (₹/quintal)</th>
                  <th className="py-2 pr-4">Arrivals (tonnes)</th>
                  <th className="py-2">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pricesData.records.slice(0, 40).map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 pr-4">{r.price_date ? new Date(r.price_date).toLocaleDateString() : '-'}</td>
                    <td className="py-2 pr-4 font-semibold">{r.crop_name}</td>
                    <td className="py-2 pr-4">
                      {r.market_name || 'Not supplied'} ({r.district || r.state || 'location unavailable'})
                    </td>
                    <td className="py-2 pr-4">
                      ₹{r.price ?? r.modal_price ?? '-'}
                    </td>
                    <td className="py-2 pr-4">
                      {r.msp_price == null ? '-' : `₹${r.msp_price}`}
                    </td>
                    <td className="py-2 pr-4">
                      {r.arrival_metric_tonnes == null ? '-' : Number(r.arrival_metric_tonnes).toLocaleString()}
                    </td>
                    <td className="py-2 text-slate-500">{r.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );

  return isAuthenticated ? (
    <SidebarLayout>{inner}</SidebarLayout>
  ) : (
    <div className="max-w-7xl mx-auto px-4 py-8">{inner}</div>
  );
}
