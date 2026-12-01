import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { UserCheck, Sprout, ShoppingBag, Shield } from 'lucide-react';

export default function RoleDashboardPlaceholder({ expectedRole }) {
  const { user } = useAuth();

  const roleMeta = {
    farmer: {
      title: 'Farmer Dashboard',
      subtitle: 'Manage crop listings, view real-time buyer bids, track rewards & voice AI.',
      icon: Sprout,
    },
    buyer: {
      title: 'Buyer Dashboard',
      subtitle: 'Browse marketplace crops, place live bids, and manage Razorpay payments & wallet.',
      icon: ShoppingBag,
    },
    admin: {
      title: 'Administrator Dashboard',
      subtitle: 'Monitor platform users, listings, live bids, rewards, and system settings.',
      icon: Shield,
    },
  };

  const meta = roleMeta[expectedRole] || roleMeta.farmer;
  const Icon = meta.icon;

  return (
    <div className="max-w-5xl mx-auto px-4 py-10 space-y-6">
      <div className="bg-white rounded-2xl border border-agri-100 p-8 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl agri-gradient text-white flex items-center justify-center shadow">
            <Icon className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{meta.title}</h1>
            <p className="text-slate-600 text-sm mt-1">{meta.subtitle}</p>
          </div>
        </div>

        <div className="mt-6 p-4 rounded-xl bg-agri-50 border border-agri-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <UserCheck className="w-5 h-5 text-agri-700" />
            <div className="text-sm">
              Signed in as <span className="font-bold">{user?.full_name}</span> ({user?.email}) — Role:{' '}
              <span className="uppercase font-semibold text-agri-800">{user?.role}</span>
            </div>
          </div>
          <Link
            to="/profile"
            className="px-4 py-2 rounded-lg bg-white border border-agri-300 text-agri-800 text-sm font-semibold hover:bg-agri-100 transition text-center"
          >
            Edit Profile & Location
          </Link>
        </div>

        <p className="mt-6 text-sm text-slate-500">
          Authentication and role-based access control are active. Crop listings, marketplace search, live bidding, Razorpay checkout, AI assistant, and browser voice modules will plug directly into this workspace in the upcoming phases.
        </p>
      </div>
    </div>
  );
}
