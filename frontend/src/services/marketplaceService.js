import api from './api';

export const productService = {
  list: (params) => api.get('/api/products/', { params }).then((r) => r.data),
  myListings: () => api.get('/api/products/my-listings').then((r) => r.data),
  get: (id) => api.get(`/api/products/${id}`).then((r) => r.data),
  create: (data) => api.post('/api/products/', data).then((r) => r.data),
  update: (id, data) => api.put(`/api/products/${id}`, data).then((r) => r.data),
  remove: (id) => api.delete(`/api/products/${id}`).then((r) => r.data),
  uploadImages: (id, files) => {
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f));
    return api
      .post(`/api/products/${id}/images`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data);
  },
  getPublicUser: (userId) =>
    api.get(`/api/users/${userId}/public`).then((r) => r.data),
};

export const bidService = {
  place: (data) => api.post('/api/bids/', data).then((r) => r.data),
  getByProduct: (productId) =>
    api.get(`/api/bids/product/${productId}`).then((r) => r.data),
  myBids: () => api.get('/api/bids/my-bids').then((r) => r.data),
  farmerIncoming: () => api.get('/api/bids/farmer/incoming').then((r) => r.data),
  accept: (bidId) => api.put(`/api/bids/${bidId}/accept`).then((r) => r.data),
  reject: (bidId) => api.put(`/api/bids/${bidId}/reject`).then((r) => r.data),
};

export const paymentService = {
  createOrder: (data) =>
    api.post('/api/payment/create-order', data).then((r) => r.data),
  verify: (data) => api.post('/api/payment/verify', data).then((r) => r.data),
  walletBalance: () => api.get('/api/wallet/balance').then((r) => r.data),
  walletHistory: () => api.get('/api/wallet/history').then((r) => r.data),
  payWithWallet: (txId) =>
    api.post(`/api/wallet/pay-transaction/${txId}`).then((r) => r.data),
  listTransactions: () => api.get('/api/transactions/').then((r) => r.data),
  getTransaction: (id) => api.get(`/api/transactions/${id}`).then((r) => r.data),
  downloadInvoice: (id) =>
    api.get(`/api/transactions/${id}/invoice`, { responseType: 'blob' }).then((r) => r.data),
  downloadReport: (params) =>
    api.get('/api/transactions/report', { params, responseType: 'blob' }).then((r) => r.data),
  cancelTransaction: (id) =>
    api.post(`/api/transactions/${id}/cancel`).then((r) => r.data),
};

export const rewardService = {
  myRewards: () => api.get('/api/rewards/me').then((r) => r.data),
  rules: () => api.get('/api/rewards/rules').then((r) => r.data),
  redeem: (points, item_label) =>
    api.post('/api/rewards/redeem', { points, item_label }).then((r) => r.data),
};

export const equipmentService = {
  list: (params) => api.get('/api/equipment/', { params }).then((r) => r.data),
  create: (data) => api.post('/api/equipment/', data).then((r) => r.data),
  remove: (id) => api.delete(`/api/equipment/${id}`).then((r) => r.data),
  uploadImages: (id, files) => {
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f));
    return api
      .post(`/api/equipment/${id}/images`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data);
  },
  placeOrder: (id, data) => api.post(`/api/equipment/${id}/order`, data).then((r) => r.data),
  myOrders: () => api.get('/api/equipment/orders/me').then((r) => r.data),
  advanceOrder: (orderId) => api.put(`/api/equipment/orders/${orderId}/advance`).then((r) => r.data),
};

export const marketService = {
  prices: (params) =>
    api.get('/api/market/prices', { params: { limit: 2000, ...params } }).then((r) => r.data),
  sync: (params) => api.post('/api/market/sync', null, { params }).then((r) => r.data),
  importCsv: (file) => {
    const fd = new FormData();
    fd.append('file', file);
    return api
      .post('/api/market/import-csv', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data);
  },
  predict: (crop_name, days_ahead = 7, expected_price) =>
    api
      .get('/api/market/predict', {
        params: {
          crop_name,
          days_ahead,
          ...(expected_price != null ? { expected_price } : {}),
        },
      })
      .then((r) => r.data),
  benchmark: (crop_name, expected_price, state, district) =>
    api
      .get('/api/market/benchmark', {
        params: {
          crop_name,
          expected_price,
          ...(state ? { state } : {}),
          ...(district ? { district } : {}),
        },
      })
      .then((r) => r.data),
  recommend: (data) => api.post('/api/market/recommend', data).then((r) => r.data),
};

export const aiService = {
  chat: (data) => api.post('/api/ai/chat', data).then((r) => r.data),
  listConversations: () => api.get('/api/ai/conversations').then((r) => r.data),
  getConversation: (id) =>
    api.get(`/api/ai/conversations/${id}`).then((r) => r.data),
  deleteConversation: (id) =>
    api.delete(`/api/ai/conversations/${id}`).then((r) => r.data),
  deepgramVoiceChat: (audioBlob, conversationId, language = 'en') => {
    const fd = new FormData();
    const mimeType = audioBlob.type || 'audio/webm';
    const extension = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
    fd.append('audio', audioBlob, `recording.${extension}`);
    if (conversationId) fd.append('conversation_id', conversationId);
    fd.append('language_hint', language);
    return api
      .post('/api/voice/browser-chat', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data);
  },
};

export const chatService = {
  conversations: () => api.get('/api/chat/conversations').then((r) => r.data),
  messages: (otherUserId) =>
    api.get(`/api/chat/messages/${otherUserId}`).then((r) => r.data),
  send: (data) => api.post('/api/chat/send', data).then((r) => r.data),
};

export const notificationService = {
  list: () => api.get('/api/notifications/').then((r) => r.data),
  markRead: (id) => api.put(`/api/notifications/${id}/read`).then((r) => r.data),
  markAllRead: () => api.put('/api/notifications/read-all').then((r) => r.data),
};

export const adminService = {
  stats: () => api.get('/api/admin/stats').then((r) => r.data),
  users: () => api.get('/api/admin/users').then((r) => r.data),
  toggleUser: (id) =>
    api.put(`/api/admin/users/${id}/toggle-active`).then((r) => r.data),
  listings: () => api.get('/api/admin/listings').then((r) => r.data),
  bids: () => api.get('/api/admin/bids').then((r) => r.data),
  transactions: () => api.get('/api/admin/transactions').then((r) => r.data),
  rewards: () => api.get('/api/admin/rewards').then((r) => r.data),
  updateRewardRules: (data) =>
    api.put('/api/admin/reward-rules', data).then((r) => r.data),
  reports: () => api.get('/api/admin/reports').then((r) => r.data),
  resolveReport: (id, data) =>
    api.put(`/api/admin/reports/${id}`, data).then((r) => r.data),
  submitReport: (data) => api.post('/api/admin/reports', data).then((r) => r.data),
};
