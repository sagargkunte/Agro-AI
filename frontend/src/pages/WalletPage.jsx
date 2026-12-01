import React, { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import { Wallet, PlusCircle, ArrowDownLeft, ArrowUpRight, Info } from 'lucide-react';
import SidebarLayout from '../components/common/SidebarLayout';
import { paymentService } from '../services/marketplaceService';
import { launchRazorpayCheckout } from '../utils/razorpayCheckout';
import { useAuth } from '../context/AuthContext';
import { useWebSocket } from '../context/WebSocketContext';

export default function WalletPage() {
  const { user } = useAuth();
  const { subscribe } = useWebSocket();

  const [wallet, setWallet] = useState(null);
  const [history, setHistory] = useState([]);
  const [topupAmount, setTopupAmount] = useState('1000');
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);

  const loadWallet = useCallback(async () => {
    try {
      const [bal, hist] = await Promise.all([
        paymentService.walletBalance(),
        paymentService.walletHistory(),
      ]);
      setWallet(bal);
      setHistory(hist);
    } catch {
      toast.error('Failed to load wallet.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWallet();
  }, [loadWallet]);

  useEffect(() => {
    return subscribe('wallet_updated', () => loadWallet());
  }, [subscribe, loadWallet]);

  const handleTopUp = (e) => {
    e.preventDefault();
    const amt = Number(topupAmount);
    if (!amt || amt < 1) {
      toast.error('Enter an amount of at least ₹1.');
      return;
    }
    setProcessing(true);
    launchRazorpayCheckout({
      purpose: 'wallet_topup',
      amountInr: amt,
      user,
      description: `Add ₹${amt.toLocaleString()} to AgriConnect Prepaid Wallet`,
      onSuccess: () => {
        toast.success('Funds added to your Prepaid Wallet via Razorpay Test Mode!');
        setProcessing(false);
        loadWallet();
      },
      onError: (msg) => {
        toast.error(msg);
        setProcessing(false);
      },
    });
  };

  return (
    <SidebarLayout>
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Buyer Prepaid Wallet
        </h1>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Balance Card */}
          <div className="agri-gradient rounded-2xl p-6 text-white shadow-lg flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-agri-100">
                Available Balance
              </span>
              <Wallet className="w-6 h-6 text-agri-100" />
            </div>
            <div className="text-4xl font-extrabold my-4">
              {loading ? '...' : `₹${(wallet?.balance ?? 0).toLocaleString()}`}
            </div>
            {!loading && (wallet?.balance ?? 0) < 500 && (
              <div className="mb-3 px-3 py-2 rounded-xl bg-amber-500/20 border border-amber-300/40 text-xs font-semibold text-amber-100">
                Low Wallet Balance (below ₹500). Top up via Razorpay to settle accepted bids instantly.
              </div>
            )}
            <p className="text-xs text-agri-100">
              Currency: INR • Instant real-time settlement for accepted crop bids
            </p>
          </div>

          {/* Add Funds via Razorpay Test Mode */}
          <form
            onSubmit={handleTopUp}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-agri-100 dark:border-slate-800 p-6 shadow-sm space-y-4"
          >
            <h2 className="text-lg font-bold flex items-center gap-2">
              <PlusCircle className="w-5 h-5 text-agri-600" />
              Add Funds (Razorpay Test Mode)
            </h2>

            <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 text-blue-800 dark:text-blue-200 text-xs flex gap-2">
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Uses Razorpay Test Mode (no real money charged). You can test with UPI{' '}
                <code>success@razorpay</code> or Razorpay test card details.
              </span>
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">Amount (₹)</label>
              <input
                type="number"
                min="1"
                step="any"
                required
                value={topupAmount}
                onChange={(e) => setTopupAmount(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 font-bold"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              {[500, 1000, 5000, 10000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTopupAmount(String(preset))}
                  className="px-3 py-1 rounded-lg bg-agri-50 dark:bg-slate-800 text-agri-800 dark:text-agri-300 text-xs font-semibold hover:bg-agri-100"
                >
                  + ₹{preset.toLocaleString()}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={processing}
              className="w-full py-2.5 rounded-xl text-white font-semibold agri-gradient hover:opacity-95 disabled:opacity-60"
            >
              {processing ? 'Opening Razorpay...' : 'Add Funds via Razorpay'}
            </button>
          </form>
        </div>

        {/* Wallet Transaction History */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-agri-100 dark:border-slate-800 p-6 shadow-sm">
          <h2 className="text-lg font-bold mb-4">Wallet History</h2>
          {history.length === 0 ? (
            <p className="text-sm text-slate-500">
              No wallet transactions recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {history.map((h) => (
                <div
                  key={h.id}
                  className="py-3 flex items-center justify-between gap-4 text-sm"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center ${
                        h.type === 'credit'
                          ? 'bg-green-100 text-green-700'
                          : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {h.type === 'credit' ? (
                        <ArrowDownLeft className="w-4 h-4" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4" />
                      )}
                    </div>
                    <div>
                      <div className="font-semibold">{h.description}</div>
                      <div className="text-xs text-slate-500">
                        {new Date(h.created_at).toLocaleString()} • Status: {h.status}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div
                      className={`font-bold ${
                        h.type === 'credit' ? 'text-green-700' : 'text-red-600'
                      }`}
                    >
                      {h.type === 'credit' ? '+' : '-'}₹{h.amount.toLocaleString()}
                    </div>
                    <div className="text-xs text-slate-400">
                      Bal: ₹{h.balance_after.toLocaleString()}
                    </div>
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
