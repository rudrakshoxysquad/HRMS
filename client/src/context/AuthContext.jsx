import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api, { setAuthToken, setOrganizationHeader } from '../services/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [organization, setOrganization] = useState(null);
  const [employee, setEmployee] = useState(null);
  const [accessToken, setAccessToken] = useState(null);
  const [activeOrgId, setActiveOrgId] = useState(() => localStorage.getItem('nexushr_org_id') || '');
  const [loading, setLoading] = useState(true);

  const applySession = useCallback((token, userData) => {
    setAccessToken(token);
    setAuthToken(token);
    setUser(userData);
  }, []);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setAuthToken(null);
    setUser(null);
    setOrganization(null);
    setEmployee(null);
  }, []);

  const fetchProfile = useCallback(async () => {
    const res = await api.get('/auth/me');
    const data = res.data.data;
    setUser(data.user);
    setOrganization(data.organization);
    setEmployee(data.employee);
    if (data.organization?._id) {
      setActiveOrgId(data.organization._id);
      setOrganizationHeader(data.organization._id);
    }
    return data;
  }, []);

  useEffect(() => {
    let mounted = true;
    const interceptor = api.interceptors.response.use(
      (response) => response,
      async (error) => {
        const originalRequest = error.config;
        if (
          error.response?.status === 401 &&
          !originalRequest._retry &&
          !originalRequest.url?.includes('/auth/login') &&
          !originalRequest.url?.includes('/auth/refresh')
        ) {
          originalRequest._retry = true;
          try {
            const refreshRes = await api.post('/auth/refresh');
            const { accessToken: newToken, user: refreshedUser } = refreshRes.data.data;
            applySession(newToken, refreshedUser);
            originalRequest.headers.Authorization = `Bearer ${newToken}`;
            return api(originalRequest);
          } catch {
            clearSession();
          }
        }
        return Promise.reject(error);
      }
    );

    async function bootstrapSession() {
      try {
        if (activeOrgId) setOrganizationHeader(activeOrgId);
        const refreshRes = await api.post('/auth/refresh');
        if (!mounted) return;
        const { accessToken: token, user: u } = refreshRes.data.data;
        applySession(token, u);
        await fetchProfile();
      } catch {
        if (mounted) clearSession();
      } finally {
        if (mounted) setLoading(false);
      }
    }

    bootstrapSession();

    return () => {
      mounted = false;
      api.interceptors.response.eject(interceptor);
    };
  }, [applySession, clearSession, fetchProfile]);

  const login = async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    const { accessToken: token, user: loggedInUser } = res.data.data;
    applySession(token, loggedInUser);
    await fetchProfile();
    return loggedInUser;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore logout error
    }
    clearSession();
  };

  const switchOrganization = async (orgId) => {
    setActiveOrgId(orgId);
    localStorage.setItem('nexushr_org_id', orgId);
    setOrganizationHeader(orgId);
    await fetchProfile();
  };

  const hasPermission = useCallback(
    (...required) => {
      if (!user) return false;
      const perms = user.permissions || [];
      if (perms.includes('*')) return true;
      if (required.length === 0) return true;
      return required.some((p) => perms.includes(p));
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        organization,
        employee,
        accessToken,
        activeOrgId,
        loading,
        isAuthenticated: Boolean(user && accessToken),
        login,
        logout,
        switchOrganization,
        hasPermission,
        refreshProfile: fetchProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
