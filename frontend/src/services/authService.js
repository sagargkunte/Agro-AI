import api from './api';

export const authService = {
  async register(payload) {
    const response = await api.post('/api/auth/register', payload);
    return response.data;
  },

  async login(email, password) {
    const response = await api.post('/api/auth/login', { email, password });
    return response.data;
  },

  async getMe() {
    const response = await api.get('/api/auth/me');
    return response.data;
  },

  async updateProfile(payload) {
    const response = await api.put('/api/users/me', payload);
    return response.data;
  },

  async uploadAvatar(file) {
    const formData = new FormData();
    formData.append('file', file);
    const response = await api.post('/api/users/me/avatar', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },

  async changePassword(currentPassword, newPassword) {
    const response = await api.put('/api/users/me/password', {
      current_password: currentPassword,
      new_password: newPassword,
    });
    return response.data;
  },

  async sendOtp(phone) {
    const response = await api.post('/api/auth/send-otp', { phone });
    return response.data;
  },

  async verifyOtp(phone, otp) {
    const response = await api.post('/api/auth/verify-otp', { phone, otp });
    return response.data;
  },
};
