import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Store,
  Tractor,
  TrendingUp,
  Bot,
  Wallet,
  Receipt,
  Award,
  MessageSquare,
  User,
  Shield,
  Activity,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useWebSocket } from '../../context/WebSocketContext';

export default function SidebarLayout({ children }) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { connected } = useWebSocket();
  const location = useLocation();

  if (!user) return <>{children}</>;

  const navItems = [
    {
      to: `/dashboard/${user.role}`,
      label: t('nav.dashboard'),
      icon: user.role === 'admin' ? Shield : LayoutDashboard,
    },
    { to: '/marketplace', label: t('nav.marketplace'), icon: Store },
    { to: '/market-intelligence', label: t('nav.market_intel'), icon: TrendingUp },
    { to: '/equipment', label: t('nav.equipment'), icon: Tractor },
    ...(user.role !== 'admin'
      ? [{ to: '/ai-assistant', label: t('nav.ai_assistant'), icon: Bot }]
      : []),
    ...(user.role === 'buyer'
      ? [{ to: '/wallet', label: t('nav.wallet'), icon: Wallet }]
      : []),
    ...(user.role === 'farmer'
      ? [{ to: '/rewards', label: t('nav.rewards'), icon: Award }]
      : []),
    { to: '/transactions', label: t('nav.transactions'), icon: Receipt },
    ...(user.role !== 'admin'
      ? [{ to: '/chat', label: t('nav.chat'), icon: MessageSquare }]
      : []),
    { to: '/profile', label: t('nav.profile'), icon: User },
  ];

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col lg:flex-row gap-6">
      <aside className="lg:w-64 shrink-0">
        <div className="terminal-card p-3.5 sticky top-20 space-y-3">
          <div className="px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                {user.role} Desk
              </span>
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                  connected
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                <Activity className="w-2.5 h-2.5" />
                {connected ? 'LIVE' : 'SYNC'}
              </span>
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-white truncate mt-1">
              {user.full_name}
            </div>
          </div>

          <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
                    active
                      ? 'agri-gradient text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      </aside>
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );
}
