import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  MapPin,
  Sprout,
  MessageSquare,
  Flag,
  Calendar,
  User,
} from 'lucide-react';
import SidebarLayout from '../components/common/SidebarLayout';
import LiveBiddingPanel from '../components/bidding/LiveBiddingPanel';
import LocationPickerMap from '../components/maps/LocationPickerMap';
import { productService, adminService } from '../services/marketplaceService';
import { useAuth } from '../context/AuthContext';
import { API_URL } from '../services/api';

export default function ProductDetailPage() {
  const { productId } = useParams();
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const [product, setProduct] = useState(null);
  const [farmerProfile, setFarmerProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadProduct = useCallback(async () => {
    try {
      const p = await productService.get(productId);
      setProduct(p);
      if (isAuthenticated) {
        try {
          const fp = await productService.getPublicUser(p.farmer_id);
          setFarmerProfile(fp);
        } catch {
          // ignore
        }
      }
    } catch {
      toast.error('Listing not found.');
      navigate('/marketplace');
    } finally {
      setLoading(false);
    }
  }, [productId, isAuthenticated, navigate]);

  useEffect(() => {
    loadProduct();
  }, [loadProduct]);

  const handleReport = async () => {
    const reason = window.prompt('Describe why you are reporting this listing:');
    if (!reason || reason.trim().length < 5) return;
    try {
      await adminService.submitReport({
        target_type: 'listing',
        target_id: product.id,
        reason: reason.trim(),
      });
      toast.success('Report submitted to administrators.');
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to submit report.');
    }
  };

  const inner = loading ? (
    <div className="p-12 text-center text-slate-500">Loading crop listing...</div>
  ) : !product ? null : (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Link
          to="/marketplace"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-agri-700 hover:underline"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Marketplace
        </Link>
        {isAuthenticated && user?.id !== product.farmer_id && (
          <button
            onClick={handleReport}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-red-600"
          >
            <Flag className="w-3.5 h-3.5" /> Report Listing
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Images, Specs & Map */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-agri-100 dark:border-slate-800 overflow-hidden shadow-sm">
            <div className="h-72 bg-agri-100 flex items-center justify-center">
              {product.images?.[0] ? (
                <img
                  src={`${API_URL}${product.images[0]}`}
                  alt={product.crop_name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Sprout className="w-16 h-16 text-agri-500" />
              )}
            </div>
            {product.images?.length > 1 && (
              <div className="p-3 flex gap-2 overflow-x-auto">
                {product.images.map((img, i) => (
                  <img
                    key={i}
                    src={`${API_URL}${img}`}
                    alt=""
                    className="w-16 h-16 rounded-lg object-cover border"
                  />
                ))}
              </div>
            )}

            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                    {product.crop_name}
                  </h1>
                  <p className="text-sm text-slate-500 flex items-center gap-1 mt-1">
                    <MapPin className="w-4 h-4" />
                    {product.location || product.district || 'India'}, {product.state}
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-agri-100 text-agri-800 capitalize">
                  {product.quality} Quality
                </span>
              </div>

              {product.description && (
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {product.description}
                </p>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <span className="text-xs text-slate-500 block">Quantity</span>
                  <span className="font-bold">
                    {product.quantity} {product.unit}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Category</span>
                  <span className="font-bold capitalize">{product.category}</span>
                </div>
                {product.harvest_date && (
                  <div>
                    <span className="text-xs text-slate-500 flex items-center gap-1">
                      <Calendar className="w-3 h-3" /> Harvested
                    </span>
                    <span className="font-bold">
                      {new Date(product.harvest_date).toLocaleDateString()}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Farmer Info Card */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-agri-100 dark:border-slate-800 p-5 shadow-sm flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-full bg-agri-100 text-agri-700 flex items-center justify-center font-bold">
                <User className="w-5 h-5" />
              </div>
              <div>
                <div className="font-bold text-slate-900 dark:text-white">
                  {product.farmer_name}
                </div>
                <div className="text-xs text-slate-500">
                  {farmerProfile?.district || product.district || 'Verified Farmer'}
                  {farmerProfile?.farm_size ? ` • ${farmerProfile.farm_size}` : ''}
                </div>
              </div>
            </div>
            {isAuthenticated && user?.id !== product.farmer_id && (
              <Link
                to={`/chat?userId=${product.farmer_id}`}
                className="px-4 py-2 rounded-xl border border-agri-600 text-agri-700 text-xs font-semibold hover:bg-agri-50 inline-flex items-center gap-1.5"
              >
                <MessageSquare className="w-4 h-4" />
                Chat with Farmer
              </Link>
            )}
          </div>

          {/* Leaflet Farm Map */}
          {product.location_coords?.lat && product.location_coords?.lng && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-agri-100 dark:border-slate-800 p-4 shadow-sm">
              <h3 className="text-sm font-bold mb-2">Farm Pickup Location</h3>
              <LocationPickerMap coords={product.location_coords} height="220px" />
            </div>
          )}
        </div>

        {/* Right: Live Bidding Terminal */}
        <div className="lg:col-span-7">
          <LiveBiddingPanel product={product} onProductStatusChange={loadProduct} />
        </div>
      </div>
    </div>
  );

  return isAuthenticated ? (
    <SidebarLayout>{inner}</SidebarLayout>
  ) : (
    <div className="max-w-7xl mx-auto px-4 py-8">{inner}</div>
  );
}
