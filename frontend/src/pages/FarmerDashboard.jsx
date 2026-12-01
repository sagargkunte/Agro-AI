import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Plus,
  Sprout,
  Gavel,
  Award,
  Check,
  X,
  Trash2,
  ExternalLink,
  TrendingUp,
} from 'lucide-react';
import SidebarLayout from '../components/common/SidebarLayout';
import CreateListingModal from '../components/farmer/CreateListingModal';
import {
  productService,
  bidService,
  rewardService,
} from '../services/marketplaceService';
import { useWebSocket } from '../context/WebSocketContext';
import { useLanguage } from '../context/LanguageContext';
import { API_URL } from '../services/api';

export default function FarmerDashboard() {
  const { t } = useLanguage();
  const { subscribe } = useWebSocket();

  const [listings, setListings] = useState([]);
  const [bids, setBids] = useState([]);
  const [rewards, setRewards] = useState(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [myProds, incBids, myRew] = await Promise.all([
        productService.myListings(),
        bidService.farmerIncoming(),
        rewardService.myRewards(),
      ]);
      setListings(myProds);
      setBids(incBids);
      setRewards(myRew);
    } catch {
      toast.error('Failed to load farmer dashboard data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const unsubNotif = subscribe('notification', (payload) => {
      const nType = payload?.notification?.type;
      if (['bid_received', 'payment_received', 'reward_earned'].includes(nType)) {
        loadData();
      }
    });
    const unsubTx = subscribe('transaction_completed', () => loadData());
    const unsubListing = subscribe('listing_updated', () => loadData());
    return () => {
      unsubNotif();
      unsubTx();
      unsubListing();
    };
  }, [subscribe, loadData]);

  const handleAcceptBid = async (bidId) => {
    if (!window.confirm('Accept this bid? This will close bidding on the listing.')) return;
    try {
      await bidService.accept(bidId);
      toast.success('Bid accepted! Buyer has been notified to complete payment.');
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to accept bid.');
    }
  };

  const handleRejectBid = async (bidId) => {
    try {
      await bidService.reject(bidId);
      toast.success('Bid rejected.');
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to reject bid.');
    }
  };

  const handleDeleteListing = async (id) => {
    if (!window.confirm('Delete this listing?')) return;
    try {
      await productService.remove(id);
      toast.success('Listing removed.');
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Cannot remove listing.');
    }
  };

  const pendingBids = bids.filter((b) => b.status === 'pending');
  const activeListings = listings.filter((l) => ['active', 'bidding'].includes(l.status));
  const bestBidAmount = pendingBids.reduce((max, b) => Math.max(max, b.amount || 0), 0);

  return (
    <SidebarLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
              {t('dashboard.farmer_title')}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Free farmer trading desk — manage crop listings, compare live bids, and track loyalty rewards.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/market-intelligence"
              className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <TrendingUp className="w-4 h-4 text-emerald-600" /> Market Rates
            </Link>
            <button
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-white text-xs font-bold agri-gradient shadow-sm hover:opacity-95"
            >
              <Plus className="w-4 h-4" />
              {t('dashboard.new_listing')}
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="terminal-card p-4">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block">
              Active Listings
            </span>
            <span className="text-2xl font-extrabold terminal-metric text-slate-900 dark:text-white mt-1 block">
              {activeListings.length}
            </span>
          </div>
          <div className="terminal-card p-4">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block">
              Pending Live Bids
            </span>
            <span className="text-2xl font-extrabold terminal-metric text-emerald-600 mt-1 block">
              {pendingBids.length}
            </span>
          </div>
          <div className="terminal-card p-4">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block">
              Top Pending Offer
            </span>
            <span className="text-2xl font-extrabold terminal-metric text-slate-900 dark:text-white mt-1 block">
              ₹{bestBidAmount.toLocaleString()}
            </span>
          </div>
          <div className="terminal-card p-4">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <Award className="w-3.5 h-3.5 text-amber-500" /> Reward Points
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl font-extrabold terminal-metric text-amber-600">
                {rewards?.total_points ?? 0}
              </span>
              <span className="text-xs font-bold text-slate-500">
                {rewards?.current_level ?? 'Bronze'}
              </span>
            </div>
          </div>
        </div>

        {/* Incoming Bids */}
        <div className="terminal-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-2">
              <Gavel className="w-4 h-4 text-emerald-600" />
              Live Incoming Bids ({bids.length})
            </h2>
          </div>

          {loading ? (
            <p className="text-sm text-slate-500">Loading bids...</p>
          ) : bids.length === 0 ? (
            <p className="text-sm text-slate-500">
              No bids received yet. Share or list crops to start receiving competitive buyer offers.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {bids.map((b) => (
                <div
                  key={b.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm">{b.crop_name}</span>
                      <span className="text-xs text-slate-500">by {b.buyer_name}</span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${
                          b.status === 'accepted'
                            ? 'bg-emerald-100 text-emerald-800'
                            : b.status === 'pending'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {b.status}
                      </span>
                    </div>
                    {b.message && (
                      <p className="text-xs text-slate-500 mt-0.5">{b.message}</p>
                    )}
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {new Date(b.created_at).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-base font-extrabold terminal-metric text-emerald-700 dark:text-emerald-400 mr-2">
                      ₹{b.amount.toLocaleString()}
                    </span>
                    <Link
                      to={`/marketplace/${b.product_id}`}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Terminal
                    </Link>
                    {b.status === 'pending' && (
                      <>
                        <button
                          onClick={() => handleAcceptBid(b.id)}
                          className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                          title="Accept Bid"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleRejectBid(b.id)}
                          className="p-1.5 rounded-lg bg-red-100 text-red-700 hover:bg-red-200"
                          title="Reject Bid"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* My Crop Listings */}
        <div className="terminal-card p-5 space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-2">
            <Sprout className="w-4 h-4 text-emerald-600" />
            My Crop Listings ({listings.length})
          </h2>
          {listings.length === 0 ? (
            <p className="text-sm text-slate-500">No crop listings yet.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {listings.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/50 dark:bg-slate-900"
                >
                  <div className="h-36 bg-emerald-50 dark:bg-slate-800 flex items-center justify-center overflow-hidden">
                    {item.images?.[0] ? (
                      <img
                        src={`${API_URL}${item.images[0]}`}
                        alt={item.crop_name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Sprout className="w-10 h-10 text-emerald-500" />
                    )}
                  </div>
                  <div className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-base truncate">{item.crop_name}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold uppercase">
                        {item.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {item.quantity} {item.unit} • Reserve ₹{item.expected_price.toLocaleString()}
                    </p>
                    <div className="text-sm font-extrabold terminal-metric text-emerald-700 dark:text-emerald-400">
                      Top Bid: ₹{(item.highest_bid || 0).toLocaleString()} ({item.total_bids} bids)
                    </div>
                    <div className="pt-2 flex items-center justify-between gap-2 border-t border-slate-200/70 dark:border-slate-800">
                      <Link
                        to={`/marketplace/${item.id}`}
                        className="text-xs font-bold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1 hover:underline"
                      >
                        Open Live Terminal <ExternalLink className="w-3.5 h-3.5" />
                      </Link>
                      {item.status !== 'sold' && (
                        <button
                          onClick={() => handleDeleteListing(item.id)}
                          className="text-slate-400 hover:text-red-600"
                          title="Delete Listing"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <CreateListingModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreated={loadData}
      />
    </SidebarLayout>
  );
}
