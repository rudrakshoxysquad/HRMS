import React, { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { MAIN_NAVIGATION } from '../routes/navigation.js';
import api from '../services/api.js';

export function DashboardLayout({ children }) {
  const { user, organization, activeOrgId, switchOrganization, logout, hasPermission } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const visibleNav = MAIN_NAVIGATION.filter(
    (item) => item.permissions.length === 0 || hasPermission(...item.permissions)
  );

  // Organizations selector for Super Admin
  const { data: orgList } = useQuery({
    queryKey: ['organizations-selector'],
    queryFn: async () => (await api.get('/organizations?limit=50')).data.data,
    enabled: user?.roleSlug === 'super_admin',
  });

  // Unread notifications
  const { data: notifData } = useQuery({
    queryKey: ['notifications-header', activeOrgId],
    queryFn: async () => (await api.get('/notifications?limit=8')).data,
    refetchInterval: 30000,
  });

  // Global search
  const { data: searchResults } = useQuery({
    queryKey: ['global-search', searchQuery, activeOrgId],
    queryFn: async () => (await api.get(`/search?q=${encodeURIComponent(searchQuery)}`)).data.data,
    enabled: searchQuery.trim().length >= 2,
  });

  const markReadMutation = useMutation({
    mutationFn: (id) => api.patch(`/notifications/${id}/read`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications-header'] }),
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => api.patch('/notifications/read-all'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications-header'] }),
  });

  const notifications = notifData?.data || [];
  const unreadCount = notifData?.meta?.unreadCount ?? notifications.filter((n) => !n.isRead).length;

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const SidebarContent = (
    <div className="flex h-full flex-col bg-navy-900 text-slate-200">
      <div className="flex h-16 items-center justify-between border-b border-slate-800 px-4">
        <Link to="/dashboard" className="flex items-center gap-2.5 overflow-hidden">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
            <ShieldCheck className="h-5 w-5" />
          </div>
          {!collapsed && (
            <div className="truncate">
              <p className="text-sm font-bold tracking-tight text-white">NexusHR</p>
              <p className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                Enterprise Suite
              </p>
            </div>
          )}
        </Link>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="hidden rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:inline-flex"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-4">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.key}
              to={item.path}
              onClick={() => setMobileOpen(false)}
              title={collapsed ? item.label : undefined}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </NavLink>
          );
        })}
      </nav>

      {!collapsed && (
        <div className="border-t border-slate-800 p-3 text-xs text-slate-400">
          <p className="truncate font-medium text-slate-200">{organization?.name || 'Platform Mode'}</p>
          <p className="truncate text-[11px] capitalize">{user?.roleName || user?.roleSlug?.replace(/_/g, ' ')}</p>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-slate-950">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden shrink-0 transition-all duration-200 lg:block ${
          collapsed ? 'w-[70px]' : 'w-64'
        }`}
      >
        <div className="sticky top-0 h-screen">{SidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/60" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 w-64">{SidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 sm:px-6">
          <div className="flex flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Global Search */}
            <div className="relative w-full max-w-md">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 200)}
                placeholder="Search employees, jobs, assets, documents..."
                className="input-field bg-slate-50 pl-9 dark:bg-slate-800"
              />
              {searchFocused && searchQuery.trim().length >= 2 && searchResults && (
                <div className="absolute left-0 right-0 top-11 z-40 max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-elevated dark:border-slate-700 dark:bg-slate-900">
                  {searchResults.employees?.length === 0 &&
                  searchResults.jobs?.length === 0 &&
                  searchResults.assets?.length === 0 ? (
                    <p className="px-3 py-4 text-center text-xs text-slate-500">No matching results</p>
                  ) : (
                    <>
                      {searchResults.employees?.map((emp) => (
                        <button
                          key={emp._id}
                          type="button"
                          onClick={() => {
                            navigate(`/employees/${emp._id}`);
                            setSearchQuery('');
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <span className="font-medium text-slate-900 dark:text-white">{emp.fullName}</span>
                          <span className="text-slate-400">Employee • {emp.employeeCode}</span>
                        </button>
                      ))}
                      {searchResults.jobs?.map((job) => (
                        <button
                          key={job._id}
                          type="button"
                          onClick={() => {
                            navigate('/recruitment');
                            setSearchQuery('');
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <span className="font-medium text-slate-900 dark:text-white">{job.title}</span>
                          <span className="text-slate-400">Job • {job.requisitionCode}</span>
                        </button>
                      ))}
                      {searchResults.assets?.map((asset) => (
                        <button
                          key={asset._id}
                          type="button"
                          onClick={() => {
                            navigate('/assets');
                            setSearchQuery('');
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <span className="font-medium text-slate-900 dark:text-white">{asset.name}</span>
                          <span className="text-slate-400">Asset • {asset.assetCode}</span>
                        </button>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Organization Selector */}
            {user?.roleSlug === 'super_admin' && orgList?.length > 0 ? (
              <div className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 md:flex">
                <Building2 className="h-3.5 w-3.5 text-brand-600" />
                <select
                  value={activeOrgId || organization?._id || ''}
                  onChange={(e) => {
                    switchOrganization(e.target.value);
                    queryClient.invalidateQueries();
                  }}
                  className="bg-transparent font-medium text-slate-700 focus:outline-none dark:text-slate-200"
                >
                  {orgList.map((org) => (
                    <option key={org._id} value={org._id}>
                      {org.name} ({org.code})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              organization && (
                <div className="hidden items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200 md:flex">
                  <Building2 className="h-3.5 w-3.5 text-brand-600" />
                  <span>{organization.name}</span>
                </div>
              )
            )}

            {/* Theme toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              title="Toggle light/dark theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
                className="relative rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 top-11 z-40 w-80 rounded-xl border border-slate-200 bg-white shadow-elevated dark:border-slate-700 dark:bg-slate-900">
                  <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      Notifications
                    </span>
                    <button
                      type="button"
                      onClick={() => markAllReadMutation.mutate()}
                      className="text-xs font-medium text-brand-600 hover:underline"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                    {notifications.length === 0 ? (
                      <p className="px-4 py-6 text-center text-xs text-slate-500">No notifications</p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n._id}
                          type="button"
                          onClick={() => {
                            if (!n.isRead) markReadMutation.mutate(n._id);
                            setNotifOpen(false);
                            if (n.link) navigate(n.link);
                          }}
                          className={`block w-full px-4 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800 ${
                            !n.isRead ? 'bg-brand-50/40 dark:bg-brand-950/20' : ''
                          }`}
                        >
                          <p className="text-xs font-semibold text-slate-900 dark:text-white">{n.title}</p>
                          <p className="mt-0.5 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                            {n.message}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                  <Link
                    to="/notifications"
                    onClick={() => setNotifOpen(false)}
                    className="block border-t border-slate-200 px-4 py-2.5 text-center text-xs font-medium text-brand-600 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800"
                  >
                    View all notifications
                  </Link>
                </div>
              )}
            </div>

            {/* User Profile */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-left transition hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-600 text-xs font-semibold text-white">
                  {user?.fullName?.slice(0, 2).toUpperCase() || 'U'}
                </div>
                <div className="hidden text-xs sm:block">
                  <p className="font-semibold text-slate-900 dark:text-white">{user?.fullName}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {user?.roleName || user?.roleSlug}
                  </p>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 top-12 z-40 w-52 rounded-xl border border-slate-200 bg-white p-1.5 shadow-elevated dark:border-slate-700 dark:bg-slate-900">
                  <Link
                    to="/workspace"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <UserIcon className="h-4 w-4" /> My Workspace & Profile
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                  >
                    <LogOut className="h-4 w-4" /> Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8" data-route={location.pathname}>
          {children}
        </main>
      </div>
    </div>
  );
}
