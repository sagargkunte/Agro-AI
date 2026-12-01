import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import { Sprout, ShoppingBag, UserPlus, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { authService } from '../services/authService';

export default function RegisterPage() {
  const { register } = useAuth();
  const { availableLanguages } = useLanguage();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialRole = searchParams.get('role') === 'buyer' ? 'buyer' : 'farmer';

  const [form, setForm] = useState({
    role: initialRole,
    full_name: '',
    email: '',
    phone: '',
    password: '',
    preferred_language: 'en',
    district: '',
    state: 'Karnataka',
    farm_address: '',
    crops_grown: '',
    business_name: '',
    business_type: 'wholesaler',
  });
  const [submitting, setSubmitting] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [phoneVerified, setPhoneVerified] = useState(false);

  const handleChange = (e) => {
    if (e.target.name === 'phone') {
      setPhoneVerified(false);
      setOtpSent(false);
    }
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSendOtp = async () => {
    if (!form.phone || form.phone.replace(/\D/g, '').length < 10) {
      toast.error('Enter a valid 10-digit mobile number first.');
      return;
    }
    try {
      const res = await authService.sendOtp(form.phone);
      setOtpSent(true);
      toast.success(res.message || `OTP sent (Demo OTP: ${res.demo_otp})`, { duration: 8000 });
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to send OTP.');
    }
  };

  const handleVerifyOtp = async () => {
    try {
      await authService.verifyOtp(form.phone, otpCode);
      setPhoneVerified(true);
      toast.success('Mobile number verified!');
    } catch (err) {
      toast.error(err.response?.data?.detail || 'OTP verification failed.');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        full_name: form.full_name,
        email: form.email,
        phone: form.phone || undefined,
        password: form.password,
        role: form.role,
        preferred_language: form.preferred_language,
      };

      if (form.role === 'farmer') {
        payload.district = form.district || undefined;
        payload.state = form.state || 'Karnataka';
        payload.farm_address = form.farm_address || undefined;
        payload.crops_grown = form.crops_grown
          ? form.crops_grown.split(',').map((c) => c.trim()).filter(Boolean)
          : [];
      } else {
        payload.business_name = form.business_name || undefined;
        payload.business_type = form.business_type;
      }

      const user = await register(payload);
      toast.success(`Account created! Welcome, ${user.full_name}`);
      navigate(`/dashboard/${user.role}`);
    } catch (err) {
      const errData = err.response?.data;
      const msg =
        errData?.detail ||
        errData?.errors?.[0]?.message ||
        errData?.message ||
        'Registration failed. Please check your details.';
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-10 bg-agri-50">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-xl bg-white rounded-2xl shadow-lg border border-agri-100 p-8"
      >
        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold text-slate-900">Create Your Free Account</h1>
          <p className="text-sm text-slate-500 mt-1">
            Farmer & Buyer registration is completely free
          </p>
        </div>

        {/* Role Selector */}
        <div className="grid grid-cols-2 gap-3 mb-6">
          <button
            type="button"
            onClick={() => setForm((p) => ({ ...p, role: 'farmer' }))}
            className={`p-4 rounded-xl border-2 flex items-center gap-3 text-left transition ${
              form.role === 'farmer'
                ? 'border-agri-600 bg-agri-50 text-agri-900'
                : 'border-slate-200 hover:border-agri-300 text-slate-700'
            }`}
          >
            <Sprout className="w-6 h-6 text-agri-600 shrink-0" />
            <div>
              <div className="font-bold text-sm">Farmer</div>
              <div className="text-xs text-slate-500">Sell crops & earn rewards</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setForm((p) => ({ ...p, role: 'buyer' }))}
            className={`p-4 rounded-xl border-2 flex items-center gap-3 text-left transition ${
              form.role === 'buyer'
                ? 'border-agri-600 bg-agri-50 text-agri-900'
                : 'border-slate-200 hover:border-agri-300 text-slate-700'
            }`}
          >
            <ShoppingBag className="w-6 h-6 text-agri-600 shrink-0" />
            <div>
              <div className="font-bold text-sm">Buyer</div>
              <div className="text-xs text-slate-500">Bid live & buy directly</div>
            </div>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Full Name *
              </label>
              <input
                name="full_name"
                required
                minLength={2}
                value={form.full_name}
                onChange={handleChange}
                placeholder="Ramesh Kumar"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-agri-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Phone Number (OTP Verification)
              </label>
              <div className="flex gap-2">
                <input
                  name="phone"
                  minLength={10}
                  maxLength={15}
                  value={form.phone}
                  onChange={handleChange}
                  placeholder="9876543210"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-agri-500 outline-none"
                />
                {!phoneVerified ? (
                  <button
                    type="button"
                    onClick={handleSendOtp}
                    className="px-3 py-2 rounded-xl border border-agri-600 text-agri-700 text-xs font-semibold hover:bg-agri-50 shrink-0"
                  >
                    {otpSent ? 'Resend OTP' : 'Send OTP'}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-semibold shrink-0">
                    <CheckCircle2 className="w-4 h-4" /> Verified
                  </span>
                )}
              </div>
              {otpSent && !phoneVerified && (
                <div className="flex gap-2 mt-2">
                  <input
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="Enter 6-digit OTP"
                    maxLength={6}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleVerifyOtp}
                    className="px-3 py-1.5 rounded-lg bg-agri-600 text-white text-xs font-semibold hover:bg-agri-700 shrink-0"
                  >
                    Verify OTP
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Email Address *
              </label>
              <input
                type="email"
                name="email"
                required
                value={form.email}
                onChange={handleChange}
                placeholder="ramesh@example.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-agri-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Preferred Language
              </label>
              <select
                name="preferred_language"
                value={form.preferred_language}
                onChange={handleChange}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-agri-500 outline-none bg-white"
              >
                {availableLanguages.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Password * (min 8 characters)
            </label>
            <input
              type="password"
              name="password"
              required
              minLength={8}
              value={form.password}
              onChange={handleChange}
              placeholder="Create a strong password"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-agri-500 outline-none"
            />
          </div>

          {form.role === 'farmer' ? (
            <div className="space-y-4 pt-2 border-t border-slate-100">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    District
                  </label>
                  <input
                    name="district"
                    value={form.district}
                    onChange={handleChange}
                    placeholder="Shivamogga"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-agri-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    State
                  </label>
                  <input
                    name="state"
                    value={form.state}
                    onChange={handleChange}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-agri-500 outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Crops Grown (comma-separated)
                </label>
                <input
                  name="crops_grown"
                  value={form.crops_grown}
                  onChange={handleChange}
                  placeholder="Rice, Tomato, Arecanut"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-agri-500 outline-none"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Business Name
                </label>
                <input
                  name="business_name"
                  value={form.business_name}
                  onChange={handleChange}
                  placeholder="Karnataka Agro Traders"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-agri-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Buyer Type
                </label>
                <select
                  name="business_type"
                  value={form.business_type}
                  onChange={handleChange}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-agri-500 outline-none bg-white"
                >
                  <option value="wholesaler">Wholesaler</option>
                  <option value="retailer">Retailer</option>
                  <option value="company">Agri Company</option>
                  <option value="consumer">Direct Consumer</option>
                </select>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 rounded-xl text-white font-semibold agri-gradient hover:opacity-95 transition flex items-center justify-center gap-2 disabled:opacity-60 mt-2"
          >
            {submitting ? (
              <span className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : (
              <>
                <UserPlus className="w-4 h-4" />
                Create Free Account
              </>
            )}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          Already registered?{' '}
          <Link to="/login" className="text-agri-700 font-semibold hover:underline">
            Sign in
          </Link>
        </p>
      </motion.div>
    </div>
  );
}
