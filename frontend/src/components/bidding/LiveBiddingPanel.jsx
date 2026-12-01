import React, { useState, useEffect, useCallback, useMemo } from 'react';
import toast from 'react-hot-toast';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Filler,
  Tooltip,
  Legend,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import {
  Gavel,
  Users,
  TrendingUp,
  Check,
  X,
  Activity,
  ArrowUpRight,
  ArrowDownRight,
  BarChart3,
} from 'lucide-react';
import { bidService, marketService } from '../../services/marketplaceService';
import { useWebSocket } from '../../context/WebSocketContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Filler,
  Tooltip,
  Legend
);

export default function LiveBiddingPanel({ product, onProductStatusChange }) {
  const { user, isAuthenticated } = useAuth();
  const { joinBiddingRoom, leaveBiddingRoom, subscribe, connected } = useWebSocket();
  const { t } = useLanguage();

  const [summary, setSummary] = useState(null);
  const [bidAmount, setBidAmount] = useState('');
  const [bidMessage, setBidMessage] = useState('');
  const [placing, setPlacing] = useState(false);
  const [marketBenchmark, setMarketBenchmark] = useState(null);
  const [benchmarkLoading, setBenchmarkLoading] = useState(false);

  useEffect(() => {
    const pricePerQuintalFactor = {
      kg: 100,
      quintal: 1,
      ton: 0.1,
    }[String(product.unit || '').toLowerCase()];

    if (!pricePerQuintalFactor || !product.crop_name || !product.expected_price) {
      setBenchmarkLoading(false);
      setMarketBenchmark({
        available: false,
        reason: `A market reference cannot be compared with listing prices measured in ${product.unit || 'an unknown unit'}.`,
      });
      return undefined;
    }

    let cancelled = false;
    setBenchmarkLoading(true);
    setMarketBenchmark(null);
    marketService
      .benchmark(
        product.crop_name,
        Number(product.expected_price) * pricePerQuintalFactor,
        product.state,
        product.district
      )
      .then((data) => {
        if (!cancelled) setMarketBenchmark(data);
      })
      .catch(() => {
        if (!cancelled) {
          setMarketBenchmark({
            available: false,
            reason: 'Could not load the market reference right now.',
          });
        }
      })
      .finally(() => {
        if (!cancelled) setBenchmarkLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [product.crop_name, product.district, product.expected_price, product.state, product.unit]);

  const loadBids = useCallback(async () => {
    try {
      const data = await bidService.getByProduct(product.id);
      setSummary(data);
      const minNext =
        data.highest_bid > 0 ? data.highest_bid + 100 : data.expected_price;
      setBidAmount((prev) => {
        const numericPrev = Number(prev);
        if (prev === '' || !Number.isFinite(numericPrev) || numericPrev < minNext) {
          return String(minNext);
        }
        return prev;
      });
    } catch {
      // ignore
    }
  }, [product.id]);

  useEffect(() => {
    loadBids();
    joinBiddingRoom(product.id);
    return () => {
      leaveBiddingRoom(product.id);
    };
  }, [product.id, loadBids, joinBiddingRoom, leaveBiddingRoom]);

  useEffect(() => {
    if (connected) {
      joinBiddingRoom(product.id);
      return undefined;
    }
    // Fallback polling when WebSocket is disconnected/unauthenticated
    const timer = window.setInterval(loadBids, 4000);
    return () => window.clearInterval(timer);
  }, [connected, product.id, joinBiddingRoom, loadBids]);

  useEffect(() => {
    const u1 = subscribe('new_bid', (payload) => {
      if (payload.product_id === product.id) {
        loadBids();
      }
    });
    const u2 = subscribe('bid_accepted', (payload) => {
      if (payload.product_id === product.id) {
        loadBids();
        onProductStatusChange?.();
      }
    });
    const u3 = subscribe('bid_rejected', (payload) => {
      if (payload.product_id === product.id) {
        loadBids();
      }
    });
    const u4 = subscribe('listing_updated', (payload) => {
      if (payload?.product?.id === product.id) {
        loadBids();
        if (payload.product.status === 'sold') {
          onProductStatusChange?.();
        }
      }
    });
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, [product.id, subscribe, loadBids, onProductStatusChange]);

  const handlePlaceBid = async (e) => {
    e.preventDefault();
    setPlacing(true);
    try {
      await bidService.place({
        product_id: product.id,
        amount: Number(bidAmount),
        message: bidMessage || undefined,
      });
      toast.success(`Live bid of ₹${Number(bidAmount).toLocaleString()} placed!`);
      setBidMessage('');
      setBidAmount(String(Number(bidAmount) + 100));
      loadBids();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not place bid.');
    } finally {
      setPlacing(false);
    }
  };

  const handleAccept = async (bidId) => {
    if (!window.confirm('Accept this bid and close bidding?')) return;
    try {
      await bidService.accept(bidId);
      toast.success('Bid accepted! Transaction created for buyer.');
      loadBids();
      onProductStatusChange?.();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to accept bid.');
    }
  };

  const handleReject = async (bidId) => {
    try {
      await bidService.reject(bidId);
      toast.success('Bid rejected.');
      loadBids();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to reject bid.');
    }
  };

  const isClosed =
    summary?.product_status === 'sold' ||
    summary?.product_status === 'cancelled' ||
    product.status === 'sold';
  const isOwnerFarmer = user?.id === product.farmer_id;

  const bids = summary?.bids || [];
  const highestBid = summary?.highest_bid ?? product.highest_bid ?? 0;
  const basePrice = highestBid > 0 ? highestBid : product.expected_price;
  const deltaPercent =
    highestBid > 0 && product.expected_price > 0
      ? ((highestBid - product.expected_price) / product.expected_price) * 100
      : 0;

  // Chronological chart data for Zerodha-style real-time bid curve
  const chartConfig = useMemo(() => {
    const chronological = [...bids].sort(
      (a, b) => new Date(a.created_at) - new Date(b.created_at)
    );
    const labels = chronological.map((b) =>
      new Date(b.created_at).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    );
    const bidValues = chronological.map((b) => b.amount);
    const reserveLine = chronological.map(() => product.expected_price);

    return {
      data: {
        labels,
        datasets: [
          {
            label: 'Live Bid (₹)',
            data: bidValues,
            borderColor: '#10b981',
            backgroundColor: 'rgba(16, 185, 129, 0.14)',
            borderWidth: 2.5,
            pointRadius: chronological.map((b) => (b.is_highest ? 6 : 3.5)),
            pointBackgroundColor: chronological.map((b) =>
              b.is_highest ? '#f59e0b' : '#10b981'
            ),
            pointBorderColor: '#ffffff',
            pointBorderWidth: 1.5,
            fill: true,
            tension: 0.25,
          },
          {
            label: 'Expected Reserve (₹)',
            data: reserveLine,
            borderColor: '#64748b',
            borderDash: [6, 4],
            borderWidth: 1.5,
            pointRadius: 0,
            fill: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            position: 'top',
            labels: {
              boxWidth: 12,
              font: { size: 11, weight: '600' },
              color: '#64748b',
            },
          },
          tooltip: {
            backgroundColor: '#0f172a',
            titleColor: '#f8fafc',
            bodyColor: '#e2e8f0',
            padding: 10,
            callbacks: {
              afterBody: (items) => {
                const idx = items?.[0]?.dataIndex;
                const bid = idx != null ? chronological[idx] : null;
                return bid ? [`Bidder: ${bid.buyer_name}`, `Status: ${bid.status}`] : [];
              },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { maxTicksLimit: 6, font: { size: 10 }, color: '#94a3b8' },
          },
          y: {
            grid: { color: 'rgba(148, 163, 184, 0.15)' },
            ticks: {
              font: { size: 10 },
              color: '#94a3b8',
              callback: (val) => `₹${Number(val).toLocaleString()}`,
            },
          },
        },
      },
    };
  }, [bids, product.expected_price]);

  const sortedDepth = useMemo(
    () => [...bids].sort((a, b) => b.amount - a.amount),
    [bids]
  );

  return (
    <div className="terminal-card overflow-hidden">
      {/* Zerodha-style Ticker Header */}
      <div className="bg-slate-900 text-white px-5 py-4 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <Gavel className="w-4 h-4 text-emerald-400" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              {t('bidding.live_room')}
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                isClosed
                  ? 'bg-slate-700 text-slate-300'
                  : connected
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              <Activity className="w-2.5 h-2.5" />
              {isClosed ? t('bidding.bidding_closed') : connected ? 'LIVE • WS' : 'POLLING'}
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-3">
            <span className="text-2xl sm:text-3xl font-extrabold terminal-metric text-emerald-400">
              ₹{(highestBid > 0 ? highestBid : product.expected_price).toLocaleString()}
            </span>
            {highestBid > 0 && (
              <span
                className={`inline-flex items-center gap-0.5 text-xs font-bold terminal-metric ${
                  deltaPercent >= 0 ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {deltaPercent >= 0 ? (
                  <ArrowUpRight className="w-3.5 h-3.5" />
                ) : (
                  <ArrowDownRight className="w-3.5 h-3.5" />
                )}
                {deltaPercent >= 0 ? '+' : ''}
                {deltaPercent.toFixed(1)}% vs reserve
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4 text-right">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
              Reserve
            </span>
            <span className="text-sm font-bold terminal-metric">
              ₹{product.expected_price.toLocaleString()}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
              Total Bids
            </span>
            <span className="text-sm font-bold terminal-metric">{bids.length}</span>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
              Bidders
            </span>
            <span className="text-sm font-bold terminal-metric inline-flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-emerald-400" />
              {summary?.unique_buyers_count ?? 0}
            </span>
          </div>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {/* Real-Time Bid Progression Chart */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 text-emerald-600" />
              Real-Time Bid Price Chart
            </span>
            <span className="text-[11px] text-slate-400">
              Auto-updates on every live bid
            </span>
          </div>
          {bids.length === 0 ? (
            <div className="h-44 flex flex-col items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
              <TrendingUp className="w-6 h-6 mb-1.5 text-slate-300" />
              Waiting for the first live bid to plot the real-time chart.
            </div>
          ) : (
            <div className="h-52">
              <Line data={chartConfig.data} options={chartConfig.options} />
            </div>
          )}
        </div>

        {/* Market Price Reference */}
        <div className="rounded-xl border border-blue-100 dark:border-slate-800 bg-blue-50/60 dark:bg-slate-800/50 px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-slate-800 dark:text-slate-100">
              Market Price Benchmark
              {product.district || product.state
                ? ` · ${[product.district, product.state].filter(Boolean).join(', ')}`
                : ''}
            </span>
            {marketBenchmark?.expected_price_analysis?.available && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold capitalize ${
                  marketBenchmark.expected_price_analysis.status === 'low'
                    ? 'bg-amber-100 text-amber-800'
                    : marketBenchmark.expected_price_analysis.status === 'high'
                      ? 'bg-blue-100 text-blue-800'
                      : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                Asking: {marketBenchmark.expected_price_analysis.status}
              </span>
            )}
          </div>
          {benchmarkLoading ? (
            <p className="mt-1 text-slate-500">Checking recent mandi prices…</p>
          ) : marketBenchmark?.expected_price_analysis?.available ? (
            (() => {
              const factor = { kg: 100, quintal: 1, ton: 0.1 }[
                String(product.unit || '').toLowerCase()
              ];
              const band = marketBenchmark.expected_price_analysis.recent_reference_band;
              return (
                <p className="mt-1 text-slate-600 dark:text-slate-300">
                  Reference band: ₹
                  {(band.lower_25th_percentile / factor).toLocaleString(undefined, {
                    maximumFractionDigits: 2,
                  })}
                  –₹
                  {(band.upper_75th_percentile / factor).toLocaleString(undefined, {
                    maximumFractionDigits: 2,
                  })}{' '}
                  per {product.unit} ({marketBenchmark.expected_price_analysis.recent_observations}{' '}
                  obs).
                </p>
              );
            })()
          ) : (
            <p className="mt-1 text-slate-500">
              {marketBenchmark?.reason || 'No matching location-specific market history yet.'}
            </p>
          )}
        </div>

        {/* Buyer Order Ticket */}
        {!isClosed && isAuthenticated && user?.role === 'buyer' && (
          <form
            onSubmit={handlePlaceBid}
            className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-slate-800/40 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                Quick Bid Ticket
              </span>
              <div className="flex flex-wrap gap-1.5">
                {[50, 100, 250, 500].map((inc) => (
                  <button
                    key={inc}
                    type="button"
                    onClick={() => setBidAmount(String(basePrice + inc))}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-slate-700 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 terminal-metric"
                  >
                    +₹{inc}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Bid Price (₹)
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={bidAmount}
                  onChange={(e) => setBidAmount(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-900 font-bold terminal-metric"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Delivery / Note (Optional)
                </label>
                <input
                  value={bidMessage}
                  onChange={(e) => setBidMessage(e.target.value)}
                  placeholder="e.g. Pickup within 48 hours"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-900 text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={placing}
              className="w-full py-2.5 rounded-xl text-white text-sm font-bold agri-gradient hover:opacity-95 flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <TrendingUp className="w-4 h-4" />
              {placing ? 'Placing Bid...' : t('bidding.place_bid')}
            </button>
          </form>
        )}

        {!isAuthenticated && (
          <div className="p-3 rounded-xl bg-amber-50 text-amber-800 text-xs font-medium">
            Sign in as a Buyer to participate in live bidding.
          </div>
        )}

        {/* Order Book / Market Depth Table */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Order Book & Bid Depth ({sortedDepth.length})
            </h3>
            <span className="text-[11px] text-slate-400">Sorted highest → lowest</span>
          </div>

          {sortedDepth.length === 0 ? (
            <p className="text-sm text-slate-500 py-3">
              No bids placed yet. Be the first buyer to bid!
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800">
              {sortedDepth.map((b) => {
                const depthPct =
                  highestBid > 0 ? Math.min(100, Math.round((b.amount / highestBid) * 100)) : 100;
                return (
                  <div
                    key={b.id}
                    className="relative px-3.5 py-2.5 flex items-center justify-between gap-3 text-sm overflow-hidden"
                  >
                    <div
                      className="absolute inset-y-0 right-0 bg-emerald-500/10 dark:bg-emerald-500/15 pointer-events-none"
                      style={{ width: `${depthPct}%` }}
                    />
                    <div className="relative z-10 min-w-0">
                      <div className="font-semibold flex items-center gap-2">
                        <span className="truncate">{b.buyer_name}</span>
                        {b.is_highest && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                            TOP BID
                          </span>
                        )}
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 capitalize">
                          {b.status}
                        </span>
                      </div>
                      {b.message && (
                        <p className="text-xs text-slate-500 mt-0.5 truncate">{b.message}</p>
                      )}
                      <span className="text-[10px] text-slate-400">
                        {new Date(b.created_at).toLocaleString()}
                      </span>
                    </div>

                    <div className="relative z-10 flex items-center gap-2 shrink-0">
                      <span className="font-extrabold terminal-metric text-emerald-700 dark:text-emerald-400">
                        ₹{b.amount.toLocaleString()}
                      </span>
                      {isOwnerFarmer && !isClosed && b.status === 'pending' && (
                        <>
                          <button
                            onClick={() => handleAccept(b.id)}
                            title="Accept Bid"
                            className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleReject(b.id)}
                            title="Reject Bid"
                            className="p-1.5 rounded-lg bg-red-100 text-red-700 hover:bg-red-200"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
