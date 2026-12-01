import React, { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import { Receipt, CreditCard, Wallet, CheckCircle2, FileDown, FileSpreadsheet } from 'lucide-react';
import SidebarLayout from '../components/common/SidebarLayout';
import { paymentService } from '../services/marketplaceService';
import { launchRazorpayCheckout } from '../utils/razorpayCheckout';
import { useAuth } from '../context/AuthContext';
import { useWebSocket } from '../context/WebSocketContext';

function triggerBlobDownload(blob, filename) {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

export default function TransactionsPage() {
  const { user } = useAuth();
  const { subscribe } = useWebSocket();
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reportFormat, setReportFormat] = useState('pdf');
  const [statusFilter, setStatusFilter] = useState('all');
  const [cropFilter, setCropFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [exporting, setExporting] = useState(false);

  const loadTransactions = useCallback(async () => {
    try {
      const data = await paymentService.listTransactions();
      setTransactions(data);
    } catch {
      toast.error('Failed to load transactions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions]);

  useEffect(() => {
    return subscribe('transaction_completed', () => loadTransactions());
  }, [subscribe, loadTransactions]);

  const handleRazorpay = (tx) => {
    launchRazorpayCheckout({
      purpose: 'transaction',
      transactionId: tx.id,
      user,
      description: `${tx.crop_name} (${tx.quantity} ${tx.unit})`,
      onSuccess: () => {
        toast.success('Payment verified and transaction completed!');
        loadTransactions();
      },
      onError: (m) => toast.error(m),
    });
  };

  const handleWallet = async (tx) => {
    try {
      await paymentService.payWithWallet(tx.id);
      toast.success('Paid via Prepaid Wallet!');
      loadTransactions();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Wallet payment failed.');
    }
  };

  const handleDownloadInvoice = async (tx) => {
    try {
      const blob = await paymentService.downloadInvoice(tx.id);
      triggerBlobDownload(blob, `invoice-${tx.id}.pdf`);
      toast.success('Invoice PDF downloaded!');
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to download invoice.');
    }
  };

  const handleCancelTransaction = async (tx) => {
    if (!window.confirm(`Cancel transaction for ${tx.crop_name} (₹${tx.amount.toLocaleString()})?${tx.status === 'completed' ? ' Paid amount will be refunded to the buyer wallet.' : ''}`)) {
      return;
    }
    try {
      const res = await paymentService.cancelTransaction(tx.id);
      toast.success(
        res.refunded
          ? `Transaction cancelled & ₹${res.refunded_amount.toLocaleString()} refunded to wallet!`
          : 'Transaction cancelled.'
      );
      loadTransactions();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to cancel transaction.');
    }
  };

  const handleExportReport = async () => {
    setExporting(true);
    try {
      const params = { format: reportFormat };
      if (statusFilter !== 'all') params.status = statusFilter;
      if (cropFilter.trim()) params.crop_name = cropFilter.trim();
      if (dateFrom) params.date_from = dateFrom;
      if (dateTo) params.date_to = dateTo;
      const blob = await paymentService.downloadReport(params);
      triggerBlobDownload(blob, `agriconnect-transactions-report.${reportFormat}`);
      toast.success(`Transaction report (${reportFormat.toUpperCase()}) downloaded!`);
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to export transaction report.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <SidebarLayout>
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Receipt className="w-6 h-6 text-agri-600" />
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              Transactions & Automated Invoices
            </h1>
          </div>
        </div>

        {/* Automated Transaction Report Toolbar */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-agri-100 dark:border-slate-800 p-4 shadow-sm">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Format</label>
              <select
                value={reportFormat}
                onChange={(e) => setReportFormat(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
              >
                <option value="pdf">PDF Report</option>
                <option value="csv">CSV Spreadsheet</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Status</label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
              >
                <option value="all">All Statuses</option>
                <option value="completed">Completed</option>
                <option value="pending">Pending</option>
                <option value="refunded">Refunded</option>
              </select>
            </div>

            <div className="flex-1 min-w-[140px]">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Crop Filter</label>
              <input
                value={cropFilter}
                onChange={(e) => setCropFilter(e.target.value)}
                placeholder="e.g. Tomato"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">From</label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">To</label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-xs"
              />
            </div>

            <button
              type="button"
              disabled={exporting}
              onClick={handleExportReport}
              className="px-4 py-2 rounded-xl agri-gradient text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {reportFormat === 'csv' ? (
                <FileSpreadsheet className="w-4 h-4" />
              ) : (
                <FileDown className="w-4 h-4" />
              )}
              {exporting ? 'Generating...' : 'Export Report'}
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-agri-100 dark:border-slate-800 p-6 shadow-sm">
          {loading ? (
            <p className="text-sm text-slate-500">Loading transactions...</p>
          ) : transactions.length === 0 ? (
            <p className="text-sm text-slate-500">
              No transactions yet. Transactions are created when a farmer accepts a buyer's bid.
            </p>
          ) : (
            <div className="space-y-4">
              {transactions.map((tx) => (
                <div
                  key={tx.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-base">{tx.crop_name}</span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                          tx.status === 'completed'
                            ? 'bg-green-100 text-green-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {tx.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Qty: {tx.quantity} {tx.unit} • Created:{' '}
                      {new Date(tx.created_at).toLocaleString()}
                    </p>
                    {tx.razorpay_payment_id && (
                      <p className="text-xs text-slate-400 mt-0.5">
                        Razorpay Ref: {tx.razorpay_payment_id}
                      </p>
                    )}
                    {tx.reward_points_earned > 0 && (
                      <p className="text-xs text-agri-700 font-semibold mt-0.5">
                        Farmer Reward Points Earned: +{tx.reward_points_earned} pts
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col sm:items-end gap-2">
                    <div className="text-xl font-extrabold text-agri-700 dark:text-agri-400">
                      ₹{tx.amount.toLocaleString()}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {tx.status !== 'completed' && user?.role === 'buyer' ? (
                        <>
                          <button
                            onClick={() => handleRazorpay(tx)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
                          >
                            <CreditCard className="w-3.5 h-3.5" /> Razorpay
                          </button>
                          <button
                            onClick={() => handleWallet(tx)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-agri-600 text-white text-xs font-semibold"
                          >
                            <Wallet className="w-3.5 h-3.5" /> Wallet
                          </button>
                        </>
                      ) : tx.status === 'completed' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-green-700">
                          <CheckCircle2 className="w-4 h-4" /> Settled ({tx.payment_method})
                        </span>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => handleDownloadInvoice(tx)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold"
                      >
                        <FileDown className="w-3.5 h-3.5" /> Invoice PDF
                      </button>
                      {(tx.status === 'pending' || tx.status === 'completed') && (
                        <button
                          type="button"
                          onClick={() => handleCancelTransaction(tx)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-300 text-red-700 hover:bg-red-50 text-xs font-semibold"
                        >
                          {tx.status === 'completed' ? 'Cancel & Refund' : 'Cancel'}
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
    </SidebarLayout>
  );
}
