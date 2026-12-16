import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiRequest, getStoredAuthToken, setStoredAuthToken } from '../lib/api';
import { getSocket } from '../lib/socket';

export interface RestaurantInfo {
  id: string;
  name: string;
  slug: string;
  tagline?: string | null;
  logoUrl?: string | null;
  currencySymbol: string;
  taxRate: number;
  serviceChargeRate: number;
  gstNumber?: string | null;
  paymentMode?: string;
}

export interface UserInfo {
  id: string;
  name: string;
  email: string;
  roleName: 'SUPER_ADMIN' | 'OWNER' | 'MANAGER' | 'CHEF' | 'WAITER' | 'CUSTOMER';
  restaurantId: string | null;
  restaurant?: RestaurantInfo | null;
}

interface AuthContextValue {
  user: UserInfo | null;
  loading: boolean;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  refreshUser: () => Promise<void>;
  setAuthSession: (user: UserInfo, token: string) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    return (localStorage.getItem('dineflow_theme') as 'dark' | 'light') || 'dark';
  });

  useEffect(() => {
    const html = document.documentElement;
    if (theme === 'light') {
      html.classList.add('light');
      html.classList.remove('dark');
    } else {
      html.classList.add('dark');
      html.classList.remove('light');
    }
    localStorage.setItem('dineflow_theme', theme);
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const refreshUser = async () => {
    try {
      const data = await apiRequest<{ user: UserInfo }>('/auth/me');
      setUser(data.user);
      const token = getStoredAuthToken();
      if (token && data.user?.restaurantId) {
        getSocket().emit('join:staff', { token });
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const setAuthSession = (u: UserInfo, token: string) => {
    setStoredAuthToken(token);
    setUser(u);
    if (u.restaurantId) {
      getSocket().emit('join:staff', { token });
    }
  };

  const logout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setStoredAuthToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, theme, toggleTheme, refreshUser, setAuthSession, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
