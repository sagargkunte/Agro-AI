import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ShoppingBag,
  Wallet,
  Gavel,
  CreditCard,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import SidebarLayout from '../components/common/SidebarLayout';
import { bidService, paymentService } from '../services/marketplaceService';
import { launchRazorpayCheckout } from '../utils/razorpayCheckout';
import { useAuth } from '../context/AuthContext';
import { useWebSocket } from '../context/WebSocketContext';
import { useLanguage } from '../context/LanguageContext';

export default function BuyerDashboard() {
  const { user } = useAuth();
  const { subscribe } = useWebSocket();
  const { t } = useLanguage();

  const [myBids, setMyBids] = useState([]);
  const [wallet, setWallet] = useState(null);
  const [loading, setLoading] = useState(true);
  const [payingId, setPayingId] = useState(null);

  const loadData = useCallback(async () => {
    try {
      const [bidsData, walletData] = await Promise.all([
        bidService.myBids(),
        paymentService.walletBalance(),
      ]);
      setMyBids(bidsData);
      setWallet(walletData);
    } catch {
      toast.error('Failed to load buyer dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const u1 = subscribe('notification', () => loadData());
    const u2 = subscribe('wallet_updated', (d) => {
      setWallet((w) => (w ? { ...w, balance: d.balance } : w));
    });
    const u3 = subscribe('transaction_completed', () => loadData());
    const u4 = subscribe('listing_updated', () => loadData());
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, [subscribe, loadData]);

  const handlePayRazorpay = (bid) => {
    setPayingId(bid.transaction_id);
    launchRazorpayCheckout({
      purpose: 'transaction',
      transactionId: bid.transaction_id,
      user,
      description: `Purchase of ${bid.crop_name}`,
      onSuccess: () => {
        toast.success('Payment verified via Razorpay Test Mode!');
        setPayingId(null);
        loadData();
      },
      onError: (msg) => {
        toast.error(msg);
        setPayingId(null);
      },
    });
  };

  const handlePayWallet = async (bid) => {
    setPayingId(bid.transaction_id);
    try {
      await paymentService.payWithWallet(bid.transaction_id);
      toast.success('Paid successfully from Prepaid Wallet!');
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Wallet payment failed.');
    } finally {
      setPayingId(null);
    }
  };

  const acceptedCount = myBids.filter((b) => b.status === 'accepted').length;
  const leadingCount = myBids.filter((b) => b.is_highest && b.status === 'pending').length;

  return (
    <SidebarLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
              {t('dashboard.buyer_title')}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Buyer trading desk — monitor live bids, prepaid wallet balance, and instant settlements.
            </p>
          </div>
          <Link
            to="/marketplace"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-white text-xs font-bold agri-gradient shadow-sm hover:opacity-95"
          >
            <ShoppingBag className="w-4 h-4" /> Browse Live Markets
          </Link>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="terminal-card p-4">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <Wallet className="w-3.5 h-3.5 text-emerald-600" /> Prepaid Wallet
            </span>
            <span className="text-2xl font-extrabold terminal-metric text-emerald-600 mt-1 block">
              ₹{(wallet?.balance ?? 0).toLocaleString()}
            </span>
            <Link to="/wallet" className="text-[11px] font-bold text-emerald-700 hover:underline mt-1 inline-block">
              Manage / Add Funds →
            </Link>
          </div>
          <div className="terminal-card p-4">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block">
              Total Bids Placed
            </span>
            <span className="text-2xl font-extrabold terminal-metric text-slate-900 dark:text-white mt-1 block">
              {myBids.length}
            </span>
          </div>
          <div className="terminal-card p-4">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block">
              Currently Leading
            </span>
            <span className="text-2xl font-extrabold terminal-metric text-emerald-600 mt-1 block">
              {leadingCount}
            </span>
          </div>
          <div className="terminal-card p-4">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block">
              Accepted Deals
            </span>
            <span className="text-2xl font-extrabold terminal-metric text-slate-900 dark:text-white mt-1 block">
              {acceptedCount}
            </span>
          </div>
        </div>

        {/* My Bids & Settlements */}
        <div className="terminal-card p-5 space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-2">
            <Gavel className="w-4 h-4 text-emerald-600" />
            My Bids & Settlements ({myBids.length})
          </h2>

          {loading ? (
            <p className="text-sm text-slate-500">Loading your bids...</p>
          ) : myBids.length === 0 ? (
            <p className="text-sm text-slate-500">
              You haven&apos;t placed any bids yet. Visit the Live Marketplace to bid on crops.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {myBids.map((b) => (
                <div
                  key={b.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm">{b.crop_name}</span>
                      {b.is_highest && b.status === 'pending' && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                          LEADING
                        </span>
                      )}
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
                    <p className="text-xs text-slate-500 mt-0.5">
                      {new Date(b.created_at).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-extrabold terminal-metric text-slate-900 dark:text-white mr-2">
                      ₹{b.amount.toLocaleString()}
                    </span>

                    {b.status === 'accepted' && b.transaction_id && b.transaction_status !== 'completed' ? (
                      <>
                        <button
                          disabled={payingId === b.transaction_id}
                          onClick={() => handlePayRazorpay(b)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold disabled:opacity-50"
                        >
                          <CreditCard className="w-3.5 h-3.5" /> Razorpay
                        </button>
                        <button
                          disabled={payingId === b.transaction_id}
                          onClick={() => handlePayWallet(b)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold disabled:opacity-50"
                        >
                          <Wallet className="w-3.5 h-3.5" /> Wallet
                        </button>
                      </>
                    ) : b.transaction_status === 'completed' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                        <CheckCircle2 className="w-4 h-4" /> Paid
                      </span>
                    ) : (
                      <Link
                        to={`/marketplace/${b.product_id}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        Live Terminal <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </SidebarLayout>
  );
}
