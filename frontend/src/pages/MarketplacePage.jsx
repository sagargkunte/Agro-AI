import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Search, Sprout, MapPin, Gavel, Map, LayoutGrid } from 'lucide-react';
import SidebarLayout from '../components/common/SidebarLayout';
import LocationPickerMap from '../components/maps/LocationPickerMap';
import { productService } from '../services/marketplaceService';
import { useWebSocket } from '../context/WebSocketContext';
import { useAuth } from '../context/AuthContext';
import { API_URL } from '../services/api';

export default function MarketplacePage() {
  const { isAuthenticated } = useAuth();
  const { subscribe } = useWebSocket();

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState('grid'); // grid | map
  const [filters, setFilters] = useState({
    search: '',
    category: 'all',
    quality: 'all',
    sort_by: 'newest',
  });

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const data = await productService.list({
        search: filters.search || undefined,
        category: filters.category !== 'all' ? filters.category : undefined,
        quality: filters.quality !== 'all' ? filters.quality : undefined,
        sort_by: filters.sort_by,
      });
      setProducts(data);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  // Real-time marketplace updates via WebSocket
  useEffect(() => {
    const u1 = subscribe('listing_created', (d) => {
      if (d?.product) {
        setProducts((prev) => [d.product, ...prev.filter((p) => p.id !== d.product.id)]);
      }
    });
    const u2 = subscribe('listing_updated', (d) => {
      if (d?.product) {
        setProducts((prev) =>
          prev
            .map((p) => (p.id === d.product.id ? d.product : p))
            .filter((p) => ['active', 'bidding'].includes(p.status))
        );
      }
    });
    const u3 = subscribe('listing_deleted', (d) => {
      if (d?.product_id) {
        setProducts((prev) => prev.filter((p) => p.id !== d.product_id));
      }
    });
    return () => {
      u1();
      u2();
      u3();
    };
  }, [subscribe]);

  const mapMarkers = products
    .filter((p) => p.location_coords?.lat && p.location_coords?.lng)
    .map((p) => ({
      id: p.id,
      lat: p.location_coords.lat,
      lng: p.location_coords.lng,
      title: `${p.crop_name} (${p.quantity} ${p.unit})`,
      subtitle: `Min ₹${p.expected_price.toLocaleString()} • By ${p.farmer_name}`,
    }));

  const content = (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Direct Farmer-to-Buyer Marketplace
          </h1>
          <p className="text-sm text-slate-500">
            Live agricultural produce listings directly from verified farmers
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setViewMode('grid')}
            className={`px-3 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 ${
              viewMode === 'grid'
                ? 'agri-gradient text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700'
            }`}
          >
            <LayoutGrid className="w-4 h-4" /> Grid
          </button>
          <button
            onClick={() => setViewMode('map')}
            className={`px-3 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 ${
              viewMode === 'map'
                ? 'agri-gradient text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700'
            }`}
          >
            <Map className="w-4 h-4" /> Map ({mapMarkers.length})
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-agri-100 dark:border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            placeholder="Search crops, districts, farmers..."
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm"
          />
        </div>
        <select
          value={filters.category}
          onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm"
        >
          <option value="all">All Categories</option>
          <option value="crops">Crops</option>
          <option value="grains">Grains & Pulses</option>
          <option value="vegetables">Vegetables</option>
          <option value="fruits">Fruits</option>
          <option value="spices">Spices</option>
          <option value="oilseeds">Oilseeds</option>
        </select>
        <select
          value={filters.quality}
          onChange={(e) => setFilters((f) => ({ ...f, quality: e.target.value }))}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm"
        >
          <option value="all">All Qualities</option>
          <option value="premium">Premium</option>
          <option value="standard">Standard</option>
          <option value="economy">Economy</option>
        </select>
        <select
          value={filters.sort_by}
          onChange={(e) => setFilters((f) => ({ ...f, sort_by: e.target.value }))}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm"
        >
          <option value="newest">Newest First</option>
          <option value="highest_bid">Highest Bid</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
        </select>
      </div>

      {loading ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-12 text-center text-slate-500">
          Loading live marketplace listings...
        </div>
      ) : products.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-agri-300 p-12 text-center">
          <Sprout className="w-12 h-12 text-agri-500 mx-auto mb-3" />
          <h3 className="text-lg font-bold">No Active Crop Listings Found</h3>
          <p className="text-sm text-slate-500 mt-1">
            When farmers publish crops, they appear here automatically in real time.
          </p>
        </div>
      ) : viewMode === 'map' ? (
        <LocationPickerMap markers={mapMarkers} height="480px" />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {products.map((p, idx) => {
            const topPrice = p.highest_bid > 0 ? p.highest_bid : p.expected_price;
            const deltaPct =
              p.highest_bid > 0 && p.expected_price > 0
                ? ((p.highest_bid - p.expected_price) / p.expected_price) * 100
                : 0;
            return (
              <motion.div
                key={p.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.03 }}
                className="terminal-card overflow-hidden hover:border-emerald-300 dark:hover:border-emerald-700 transition flex flex-col"
              >
                <div className="h-44 bg-emerald-50 dark:bg-slate-800 relative overflow-hidden flex items-center justify-center">
                  {p.images?.[0] ? (
                    <img
                      src={`${API_URL}${p.images[0]}`}
                      alt={p.crop_name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Sprout className="w-12 h-12 text-emerald-500" />
                  )}
                  <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full text-[11px] font-bold bg-white/95 text-slate-800 capitalize shadow-sm">
                    {p.quality}
                  </span>
                  <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-900/90 text-emerald-400 uppercase shadow-sm">
                    {p.status}
                  </span>
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                        {p.crop_name}
                      </h3>
                      {p.highest_bid > 0 && (
                        <span
                          className={`text-[11px] font-bold terminal-metric px-2 py-0.5 rounded-full ${
                            deltaPct >= 0
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {deltaPct >= 0 ? '+' : ''}
                          {deltaPct.toFixed(1)}%
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" />
                      {p.district || p.location || 'India'} • {p.farmer_name}
                    </p>

                    <div className="mt-4 grid grid-cols-2 gap-2 bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800 p-3 rounded-xl text-xs">
                      <div>
                        <span className="text-slate-500 block">Quantity</span>
                        <span className="font-bold text-sm terminal-metric">
                          {p.quantity} {p.unit}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">
                          {p.highest_bid > 0 ? 'Live Top Bid' : 'Reserve Price'}
                        </span>
                        <span className="font-extrabold text-sm terminal-metric text-emerald-700 dark:text-emerald-400">
                          ₹{topPrice.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>

                  <Link
                    to={`/marketplace/${p.id}`}
                    className="mt-4 w-full py-2.5 rounded-xl text-white font-bold agri-gradient text-xs flex items-center justify-center gap-2 hover:opacity-95"
                  >
                    <Gavel className="w-4 h-4" />
                    Open Live Terminal ({p.total_bids} bids)
                  </Link>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );

  return isAuthenticated ? (
    <SidebarLayout>{content}</SidebarLayout>
  ) : (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">{content}</div>
  );
}
