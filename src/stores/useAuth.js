import { create } from 'zustand';
import { clearAuth, fetchMe, loginUser, registerUser } from '../client/api';

const useAuthStore = create((set, get) => ({
  user: null,
  token: localStorage.getItem('fedmind_token') || '',
  loading: true,
  init: async () => {
    const token = localStorage.getItem('fedmind_token');
    const saved = localStorage.getItem('fedmind_user');
    if (!token) {
      set({ user: null, token: '', loading: false });
      return;
    }
    if (saved) {
      try {
        set({ user: JSON.parse(saved), token, loading: false });
      } catch {
        set({ loading: true });
      }
    }
    try {
      const data = await fetchMe();
      set({ user: data.user, token, loading: false });
      localStorage.setItem('fedmind_user', JSON.stringify(data.user));
    } catch {
      clearAuth();
      set({ user: null, token: '', loading: false });
    }
  },
  signIn: async ({ email, password }) => {
    const data = await loginUser({ email, password });
    set({ user: data.user, token: data.access_token, loading: false });
    return data.user;
  },
  signUp: async ({ name, email, password }) => {
    const data = await registerUser({ name, email, password });
    set({ user: data.user, token: data.access_token, loading: false });
    return data.user;
  },
  signOut: async () => {
    clearAuth();
    set({ user: null, token: '', loading: false });
  },
}));

export { useAuthStore };
