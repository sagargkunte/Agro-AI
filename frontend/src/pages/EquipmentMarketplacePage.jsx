import React, { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import { Tractor, Plus, Search, MapPin, Phone, X, Tag, Award, GitCompare, ShoppingCart, Package, Truck } from 'lucide-react';
import SidebarLayout from '../components/common/SidebarLayout';
import { equipmentService } from '../services/marketplaceService';
import { useAuth } from '../context/AuthContext';
import { API_URL } from '../services/api';

export default function EquipmentMarketplacePage() {
  const { isAuthenticated, user } = useAuth();
  const [items, setItems] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [showAdd, setShowAdd] = useState(false);
  const [compareIds, setCompareIds] = useState([]);
  const [orderItem, setOrderItem] = useState(null);
  const [orderForm, setOrderForm] = useState({ quantity: 1, delivery_address: '', redeem_points: false });
  const [ordering, setOrdering] = useState(false);

  const [form, setForm] = useState({
    name: '',
    category: 'tractor',
    brand: '',
    condition: 'used',
    price: '',
    location: '',
    contact_phone: '',
    description: '',
  });
  const [files, setFiles] = useState([]);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const data = await equipmentService.list({
        search: search || undefined,
        category: category !== 'all' ? category : undefined,
      });
      setItems(data);
    } finally {
      setLoading(false);
    }
  }, [search, category]);

  const loadOrders = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      setOrders(await equipmentService.myOrders());
    } catch {
      // silent
    }
  }, [isAuthenticated]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (!orderItem) return;
    setOrdering(true);
    try {
      const created = await equipmentService.placeOrder(orderItem.id, {
        quantity: Number(orderForm.quantity) || 1,
        delivery_address: orderForm.delivery_address,
        redeem_points: orderForm.redeem_points,
      });
      toast.success(`Order ${created.tracking_number} confirmed!`);
      setOrderItem(null);
      setOrderForm({ quantity: 1, delivery_address: '', redeem_points: false });
      loadOrders();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Order failed.');
    } finally {
      setOrdering(false);
    }
  };

  const handleAdvanceOrder = async (orderId) => {
    try {
      const updated = await equipmentService.advanceOrder(orderId);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
      toast.success(`Order status updated to ${updated.tracking_status}`);
    } catch {
      toast.error('Failed to update tracking status.');
    }
  };

  const toggleCompare = (id) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) {
        toast.error('You can compare up to 3 items at a time.');
        return prev;
      }
      return [...prev, id];
    });
  };

  const comparedItems = items.filter((i) => compareIds.includes(i.id));

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      const created = await equipmentService.create({
        ...form,
        price: Number(form.price),
      });
      if (files.length > 0) {
        await equipmentService.uploadImages(created.id, files);
      }
      toast.success('Equipment listed!');
      setShowAdd(false);
      setForm({
        name: '',
        category: 'tractor',
        brand: '',
        condition: 'used',
        price: '',
        location: '',
        contact_phone: '',
        description: '',
      });
      setFiles([]);
      loadItems();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to list equipment.');
    }
  };

  const inner = (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            Agricultural Tools, Seeds & Equipment Marketplace
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Tractors, harvesters, irrigation kits, seeds, fertilizers & company-sponsored farmer discounts.
          </p>
        </div>
        {isAuthenticated && (
          <button
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-white text-xs font-bold agri-gradient shadow-sm"
          >
            <Plus className="w-4 h-4" /> List Equipment
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="terminal-card p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            placeholder="Search equipment, seeds, brand, location..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm"
        >
          <option value="all">All Categories</option>
          <option value="tractor">Tractors</option>
          <option value="harvester">Harvesting Machines</option>
          <option value="irrigation">Irrigation Equipment</option>
          <option value="sprayer">Sprayers</option>
          <option value="tools">Farming Tools</option>
          <option value="seeds">Seeds</option>
          <option value="fertilizer">Fertilizers</option>
          <option value="other">Other Equipment</option>
        </select>
      </div>

      {/* Product Comparison Table */}
      {comparedItems.length >= 2 && (
        <div className="terminal-card p-5 space-y-3 overflow-x-auto">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
              <GitCompare className="w-4 h-4" /> Side-by-Side Comparison ({comparedItems.length})
            </h2>
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="text-xs font-semibold text-slate-500 hover:text-red-600"
            >
              Clear Comparison
            </button>
          </div>
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800">
                <th className="py-2 pr-4 text-slate-500">Feature</th>
                {comparedItems.map((c) => (
                  <th key={c.id} className="py-2 px-3 font-bold text-slate-900 dark:text-white">
                    {c.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              <tr>
                <td className="py-2 pr-4 text-slate-500">Category / Brand</td>
                {comparedItems.map((c) => (
                  <td key={c.id} className="py-2 px-3 capitalize">
                    {c.category} {c.brand ? `(${c.brand})` : ''}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2 pr-4 text-slate-500">Condition</td>
                {comparedItems.map((c) => (
                  <td key={c.id} className="py-2 px-3 capitalize">{c.condition}</td>
                ))}
              </tr>
              <tr>
                <td className="py-2 pr-4 text-slate-500">Farmer Offer Price</td>
                {comparedItems.map((c) => {
                  const net = c.discount_percent > 0 ? c.price * (1 - c.discount_percent / 100) : c.price;
                  return (
                    <td key={c.id} className="py-2 px-3 font-bold text-emerald-700 terminal-metric">
                      ₹{Math.round(net).toLocaleString()}
                      {c.discount_percent > 0 && ` (-${c.discount_percent}%)`}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="py-2 pr-4 text-slate-500">Reward Points Discount</td>
                {comparedItems.map((c) => (
                  <td key={c.id} className="py-2 px-3">
                    {c.reward_points_discount > 0 ? `Up to ${c.reward_points_discount} pts` : '-'}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {loading ? (
        <div className="p-12 text-center text-slate-500">Loading equipment...</div>
      ) : items.length === 0 ? (
        <div className="terminal-card border-dashed p-12 text-center">
          <Tractor className="w-12 h-12 text-emerald-500 mx-auto mb-3" />
          <h3 className="text-lg font-bold">No Equipment Listings Found</h3>
          <p className="text-sm text-slate-500 mt-1">
            Add your agricultural equipment, seeds, or tools to list them for farmers!
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {items.map((item) => {
            const hasDiscount = item.discount_percent > 0;
            const discountedPrice = hasDiscount
              ? Math.round(item.price * (1 - item.discount_percent / 100))
              : item.price;
            const isCompared = compareIds.includes(item.id);

            return (
              <div
                key={item.id}
                className="terminal-card overflow-hidden flex flex-col justify-between hover:border-emerald-300 dark:hover:border-emerald-700 transition"
              >
                <div>
                  <div className="h-44 bg-emerald-50 dark:bg-slate-800 relative flex items-center justify-center">
                    {item.images?.[0] ? (
                      <img
                        src={`${API_URL}${item.images[0]}`}
                        alt={item.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Tractor className="w-12 h-12 text-emerald-500" />
                    )}
                    {item.is_company_offer && (
                      <span className="absolute top-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-400 text-slate-950 shadow-sm">
                        <Tag className="w-3 h-3" />
                        {item.discount_percent > 0
                          ? `${item.discount_percent}% Farmer Offer`
                          : 'Company Offer'}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleCompare(item.id)}
                      className={`absolute top-3 right-3 px-2.5 py-1 rounded-full text-[10px] font-bold shadow-sm transition ${
                        isCompared
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white/95 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {isCompared ? '✓ Comparing' : '+ Compare'}
                    </button>
                  </div>

                  <div className="p-5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-bold text-base text-slate-900 dark:text-white leading-snug">
                        {item.name}
                      </h3>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 capitalize font-bold shrink-0">
                        {item.condition}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 capitalize">
                      {item.category} {item.brand ? `• ${item.brand}` : ''} • {item.seller_name}
                    </p>
                    {item.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                        {item.description}
                      </p>
                    )}
                    {item.reward_points_discount > 0 && (
                      <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 rounded-lg">
                        <Award className="w-3.5 h-3.5" />
                        Redeem up to {item.reward_points_discount} reward pts
                      </div>
                    )}
                  </div>
                </div>

                <div className="px-5 pb-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-xl font-extrabold terminal-metric text-emerald-700 dark:text-emerald-400">
                      ₹{discountedPrice.toLocaleString()}
                    </span>
                    {hasDiscount && (
                      <span className="ml-2 text-xs text-slate-400 line-through terminal-metric">
                        ₹{item.price.toLocaleString()}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 flex flex-col items-end gap-0.5">
                    {item.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3" /> {item.location}
                      </span>
                    )}
                    {item.contact_phone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3 h-3" /> {item.contact_phone}
                      </span>
                    )}
                  </div>
                </div>
                {isAuthenticated && (
                  <div className="px-5 pb-4">
                    <button
                      type="button"
                      onClick={() => {
                        setOrderItem(item);
                        setOrderForm({
                          quantity: 1,
                          delivery_address: user?.farm_address || user?.district || '',
                          redeem_points: false,
                        });
                      }}
                      className="w-full py-2 rounded-xl text-xs font-bold text-white agri-gradient inline-flex items-center justify-center gap-1.5 hover:opacity-95 transition"
                    >
                      <ShoppingCart className="w-3.5 h-3.5" /> Order Now
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* My Equipment Orders & Tracking */}
      {isAuthenticated && (
        <div className="terminal-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Package className="w-5 h-5 text-emerald-600" />
              My Equipment Orders & Tracking ({orders.length})
            </h2>
          </div>
          {orders.length === 0 ? (
            <p className="text-sm text-slate-500">
              No equipment orders placed yet. Click &ldquo;Order Now&rdquo; on any item above to place an order and track delivery.
            </p>
          ) : (
            <div className="space-y-3">
              {orders.map((ord) => {
                const steps = ['confirmed', 'packed', 'shipped', 'delivered'];
                const activeIdx = steps.indexOf(ord.tracking_status);
                return (
                  <div
                    key={ord.id}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-sm">
                          {ord.equipment_name} × {ord.quantity}
                        </p>
                        <p className="text-xs text-slate-500">
                          Tracking: <span className="font-mono font-semibold">{ord.tracking_number}</span> · Delivery: {ord.delivery_address}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-extrabold text-emerald-700 dark:text-emerald-400 terminal-metric">
                          ₹{ord.total_amount.toLocaleString()}
                        </span>
                        {ord.tracking_status !== 'delivered' && (
                          <button
                            type="button"
                            onClick={() => handleAdvanceOrder(ord.id)}
                            className="px-2.5 py-1 rounded-lg border border-emerald-600 text-emerald-700 text-[11px] font-semibold hover:bg-emerald-50 inline-flex items-center gap-1"
                          >
                            <Truck className="w-3 h-3" /> Advance Status
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      {steps.map((st, idx) => (
                        <div
                          key={st}
                          className={`text-center py-1.5 rounded-lg text-[11px] font-bold capitalize ${
                            idx <= activeIdx
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                          }`}
                        >
                          {st}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Order Checkout Modal */}
      {orderItem && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handlePlaceOrder}
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-bold">Order {orderItem.name}</h2>
              <button type="button" onClick={() => setOrderItem(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="text-xs text-slate-500">
              Unit Offer Price: <span className="font-bold text-emerald-700">₹{(orderItem.discount_percent > 0 ? orderItem.price * (1 - orderItem.discount_percent / 100) : orderItem.price).toLocaleString()}</span>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Quantity</label>
              <input
                type="number"
                min={1}
                max={50}
                required
                value={orderForm.quantity}
                onChange={(e) => setOrderForm((p) => ({ ...p, quantity: e.target.value }))}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Delivery Address *</label>
              <input
                required
                minLength={3}
                placeholder="Farm / Village / District"
                value={orderForm.delivery_address}
                onChange={(e) => setOrderForm((p) => ({ ...p, delivery_address: e.target.value }))}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            {user?.role === 'farmer' && orderItem.reward_points_discount > 0 && (
              <label className="flex items-center gap-2 text-xs font-medium text-amber-700 dark:text-amber-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={orderForm.redeem_points}
                  onChange={(e) => setOrderForm((p) => ({ ...p, redeem_points: e.target.checked }))}
                />
                Redeem {orderItem.reward_points_discount} reward points for extra discount
              </label>
            )}
            <button
              type="submit"
              disabled={ordering}
              className="w-full py-2.5 rounded-xl text-white font-semibold agri-gradient disabled:opacity-60"
            >
              {ordering ? 'Placing Order...' : 'Confirm Equipment Order'}
            </button>
          </form>
        </div>
      )}

      {/* Add Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreate}
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-bold">List Agricultural Equipment / Input</h2>
              <button type="button" onClick={() => setShowAdd(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              required
              placeholder="Item Name *"
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
            />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={form.category}
                onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="tractor">Tractor</option>
                <option value="harvester">Harvester</option>
                <option value="irrigation">Irrigation</option>
                <option value="sprayer">Sprayer</option>
                <option value="tools">Farming Tools</option>
                <option value="seeds">Seeds</option>
                <option value="fertilizer">Fertilizers</option>
                <option value="other">Other</option>
              </select>
              <select
                value={form.condition}
                onChange={(e) => setForm((p) => ({ ...p, condition: e.target.value }))}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="new">New</option>
                <option value="used">Used</option>
                <option value="refurbished">Refurbished</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                min="1"
                required
                placeholder="Price (₹) *"
                value={form.price}
                onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
              />
              <input
                placeholder="Brand"
                value={form.brand}
                onChange={(e) => setForm((p) => ({ ...p, brand: e.target.value }))}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                placeholder="Location / District"
                value={form.location}
                onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
              />
              <input
                placeholder="Contact Phone"
                value={form.contact_phone}
                onChange={(e) =>
                  setForm((p) => ({ ...p, contact_phone: e.target.value }))
                }
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <textarea
              rows={2}
              placeholder="Description"
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setFiles(Array.from(e.target.files || []))}
              className="w-full text-sm"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl text-white font-semibold agri-gradient"
            >
              Publish Equipment
            </button>
          </form>
        </div>
      )}
    </div>
  );

  return isAuthenticated ? (
    <SidebarLayout>{inner}</SidebarLayout>
  ) : (
    <div className="max-w-7xl mx-auto px-4 py-8">{inner}</div>
  );
}
