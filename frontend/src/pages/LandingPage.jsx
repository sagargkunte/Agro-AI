import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Sprout,
  Gavel,
  Mic,
  TrendingUp,
  ShieldCheck,
  Award,
  ArrowRight,
  Tractor,
  Wallet,
  Receipt,
  Bot,
  Activity,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

const MODULES = [
  {
    icon: Sprout,
    tag: 'Module 1 & 2',
    title: 'Free Farmer Registration & Direct Marketplace',
    desc: 'Zero registration or subscription fees. List crops with quantity, quality, harvest date, and expected price directly to verified buyers.',
  },
  {
    icon: Gavel,
    tag: 'Module 3',
    title: 'Stock Market-Style Live Bidding Terminal',
    desc: 'Real-time competitive bidding with live price graphs, order book depth, and instant bid acceptance.',
  },
  {
    icon: Bot,
    tag: 'Module 4',
    title: 'AI Agricultural & Trading Agent',
    desc: 'Ask about live bids, mandi rates, crop cultivation, rewards, equipment deals, and wallet balances in text or voice.',
  },
  {
    icon: Mic,
    tag: 'Module 5',
    title: 'Multilingual Voice Assistant',
    desc: 'Speak naturally in Indian regional languages; automatic speech recognition detects your language and replies in the same language.',
  },
  {
    icon: Award,
    tag: 'Module 6',
    title: 'Farmer Rewards & Credit Points',
    desc: 'Earn loyalty points for profile completion, crop listings, and completed trades — redeemable for tools, seeds, and equipment discounts.',
  },
  {
    icon: Tractor,
    tag: 'Module 7',
    title: 'Agricultural Tools & Equipment Marketplace',
    desc: 'Browse tractors, sprayers, irrigation gear, and exclusive company-sponsored offers for registered farmers.',
  },
  {
    icon: TrendingUp,
    tag: 'Module 8',
    title: 'AI Market Intelligence & ML Forecasting',
    desc: 'Cross-market mandi price comparison, Scikit-learn price & arrival forecasts, demand signals, and net-price market ranking.',
  },
  {
    icon: Wallet,
    tag: 'Module 9',
    title: 'Buyer Prepaid Wallet & Automated Invoices',
    desc: 'Prepaid digital wallet, Razorpay checkout, and automated PDF trade invoices & CSV/PDF transaction reports.',
  },
];

export default function LandingPage() {
  const { isAuthenticated, user } = useAuth();
  const { t } = useLanguage();

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="lg:col-span-7 space-y-6"
          >
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-bold uppercase tracking-wider">
              <Activity className="w-3.5 h-3.5" />
              {t('hero.badge')}
            </span>

            <h1 className="text-4xl sm:text-5xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-tight">
              {t('hero.title')}
            </h1>

            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl">
              {t('hero.subtitle')}
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
              {isAuthenticated ? (
                <Link
                  to={`/dashboard/${user.role}`}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-white font-bold agri-gradient shadow-md hover:opacity-95 transition"
                >
                  {t('hero.cta_dashboard')}
                  <ArrowRight className="w-4 h-4" />
                </Link>
              ) : (
                <>
                  <Link
                    to="/register?role=farmer"
                    className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-white font-bold agri-gradient shadow-md hover:opacity-95 transition"
                  >
                    {t('hero.cta_farmer')} (Free)
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    to="/register?role=buyer"
                    className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold hover:bg-slate-50 dark:hover:bg-slate-700 transition"
                  >
                    {t('hero.cta_buyer')}
                  </Link>
                </>
              )}
              <Link
                to="/marketplace"
                className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl text-emerald-700 dark:text-emerald-400 font-bold hover:bg-emerald-50 dark:hover:bg-slate-800 transition"
              >
                Explore Live Markets
              </Link>
            </div>
          </motion.div>

          {/* Trading Terminal Preview Card */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.1 }}
            className="lg:col-span-5"
          >
            <div className="rounded-2xl bg-slate-900 text-white border border-slate-800 shadow-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    AgriConnect Live Exchange
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-emerald-400">
                  Zero Middlemen
                </span>
              </div>
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-xl bg-slate-800/70 border border-slate-700/60">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                      Live Bidding
                    </span>
                    <span className="text-lg font-extrabold text-emerald-400 terminal-metric">
                      Real-Time Charts
                    </span>
                    <span className="text-[11px] text-slate-400 block mt-0.5">
                      Order book & depth
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-800/70 border border-slate-700/60">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                      Voice + AI Agent
                    </span>
                    <span className="text-lg font-extrabold text-white">
                      Multilingual
                    </span>
                    <span className="text-[11px] text-slate-400 block mt-0.5">
                      Same-language TTS
                    </span>
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-800/50 border border-slate-700/50 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <span>Automated PDF Invoices & Reports</span>
                  </div>
                  <Receipt className="w-4 h-4 text-slate-400" />
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Platform Modules Grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            Complete Farmer-to-Market Trading Ecosystem
          </h2>
          <p className="text-sm text-slate-500 mt-2">
            Built for transparent price discovery, multilingual voice access, ML market insights, and instant digital settlements.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {MODULES.map((m) => {
            const Icon = m.icon;
            return (
              <div
                key={m.title}
                className="terminal-card p-5 flex flex-col justify-between hover:border-emerald-300 dark:hover:border-emerald-700 transition"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      {m.tag}
                    </span>
                  </div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                    {m.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                    {m.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
