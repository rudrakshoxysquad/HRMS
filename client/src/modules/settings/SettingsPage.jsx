import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Plus, Shield, Users } from 'lucide-react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { DataTable, Modal, PageHeader, StatusBadge } from '../../components/ui/index.js';
import { formatDate, formatDateTime } from '../../utils/formatters.js';

export function SettingsPage() {
  const { user, hasPermission, refreshProfile } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const isSuperAdmin = user?.roleSlug === 'super_admin';
  const canManageOrg = hasPermission('org_structure.manage');
  const canManageUsers = hasPermission('users.manage');
  const canManageRoles = hasPermission('roles.manage');
  const canReadAudit = hasPermission('audit_logs.read');

  const [tab, setTab] = useState('organization');
  const [branchModal, setBranchModal] = useState(false);
  const [deptModal, setDeptModal] = useState(false);
  const [desigModal, setDesigModal] = useState(false);
  const [holidayModal, setHolidayModal] = useState(false);
  const [userModal, setUserModal] = useState(false);
  const [roleModal, setRoleModal] = useState(false);
  const [orgModal, setOrgModal] = useState(false);

  const [branchForm, setBranchForm] = useState({ name: '', code: '' });
  const [deptForm, setDeptForm] = useState({ name: '', code: '', description: '' });
  const [desigForm, setDesigForm] = useState({ title: '', code: '', jobLevel: 'L2' });
  const [holidayForm, setHolidayForm] = useState({ name: '', date: '', type: 'company', year: new Date().getFullYear() });
  const [userForm, setUserForm] = useState({ fullName: '', email: '', password: '', roleId: '' });
  const [roleForm, setRoleForm] = useState({ name: '', description: '', permissions: [] });
  const [orgForm, setOrgForm] = useState({ name: '', code: '', email: '', timezone: 'Asia/Kolkata', currency: 'INR' });

  const { data: currentOrg } = useQuery({
    queryKey: ['current-org'],
    queryFn: async () => (await api.get('/organizations/current')).data.data,
  });
  const { data: allOrgs } = useQuery({
    queryKey: ['all-orgs'],
    queryFn: async () => (await api.get('/organizations')).data.data,
    enabled: isSuperAdmin && tab === 'tenants',
  });
  const { data: branches } = useQuery({
    queryKey: ['org-branches'],
    queryFn: async () => (await api.get('/org/branches?limit=100')).data.data,
  });
  const { data: departments } = useQuery({
    queryKey: ['org-departments'],
    queryFn: async () => (await api.get('/org/departments?limit=100')).data.data,
  });
  const { data: designations } = useQuery({
    queryKey: ['org-designations'],
    queryFn: async () => (await api.get('/org/designations?limit=100')).data.data,
  });
  const { data: holidays } = useQuery({
    queryKey: ['org-holidays'],
    queryFn: async () => (await api.get('/org/holidays?limit=100')).data.data,
  });
  const { data: usersRes } = useQuery({
    queryKey: ['admin-users'],
    queryFn: async () => (await api.get('/users?limit=100')).data,
    enabled: canManageUsers && tab === 'users',
  });
  const { data: roles } = useQuery({
    queryKey: ['admin-roles'],
    queryFn: async () => (await api.get('/roles')).data.data,
    enabled: (canManageUsers || canManageRoles) && (tab === 'roles' || tab === 'users'),
  });
  const { data: allPermissions } = useQuery({
    queryKey: ['all-permissions'],
    queryFn: async () => (await api.get('/roles/permissions')).data.data,
    enabled: canManageRoles && tab === 'roles',
  });
  const { data: auditRes } = useQuery({
    queryKey: ['audit-logs'],
    queryFn: async () => (await api.get('/settings/audit-logs?limit=50')).data,
    enabled: canReadAudit && tab === 'audit',
  });
  const { data: sysSettings } = useQuery({
    queryKey: ['system-settings'],
    queryFn: async () => (await api.get('/settings')).data.data,
    enabled: tab === 'system',
  });

  const genericPost = (url, key, closeFn, msg) => ({
    mutationFn: (payload) => api.post(url, payload),
    onSuccess: () => {
      toast.success(msg);
      closeFn(false);
      queryClient.invalidateQueries({ queryKey: [key] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Operation failed'),
  });

  const createBranch = useMutation(genericPost('/org/branches', 'org-branches', setBranchModal, 'Branch created'));
  const createDept = useMutation(genericPost('/org/departments', 'org-departments', setDeptModal, 'Department created'));
  const createDesig = useMutation(genericPost('/org/designations', 'org-designations', setDesigModal, 'Designation created'));
  const createHoliday = useMutation(genericPost('/org/holidays', 'org-holidays', setHolidayModal, 'Holiday added'));
  const createUser = useMutation(genericPost('/users', 'admin-users', setUserModal, 'User created'));
  const createRole = useMutation(genericPost('/roles', 'admin-roles', setRoleModal, 'Custom role created'));
  const createOrg = useMutation({
    ...genericPost('/organizations', 'all-orgs', setOrgModal, 'Organization tenant created'),
    onSuccess: () => {
      toast.success('Organization tenant created');
      setOrgModal(false);
      queryClient.invalidateQueries({ queryKey: ['all-orgs'] });
      queryClient.invalidateQueries({ queryKey: ['organizations-selector'] });
    },
  });

  const updateOrgMutation = useMutation({
    mutationFn: (payload) => api.put('/organizations/current', payload),
    onSuccess: () => {
      toast.success('Organization profile saved');
      queryClient.invalidateQueries({ queryKey: ['current-org'] });
      refreshProfile();
    },
  });

  const tabs = [
    { key: 'organization', label: 'Organization & Structure' },
    ...(canManageUsers ? [{ key: 'users', label: 'Users' }] : []),
    ...(canManageRoles ? [{ key: 'roles', label: 'Roles & Permissions' }] : []),
    ...(canReadAudit ? [{ key: 'audit', label: 'Audit Logs' }] : []),
    { key: 'system', label: 'System & Health' },
    ...(isSuperAdmin ? [{ key: 'tenants', label: 'Tenant Organizations' }] : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings & Administration"
        subtitle="Configure organization structure, branches, departments, RBAC roles, audit logs, and system health"
        breadcrumbs={['Home', 'Settings']}
      />

      <div className="flex gap-2 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`whitespace-nowrap border-b-2 px-4 py-2 text-xs font-semibold ${
              tab === t.key ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'organization' && (
        <div className="space-y-6">
          {currentOrg && (
            <div className="card-surface p-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{currentOrg.name} ({currentOrg.code})</h3>
                  <p className="text-xs text-slate-500">Timezone: {currentOrg.timezone} • Currency: {currentOrg.currency} • Reg: {currentOrg.registrationNumber || '—'}</p>
                </div>
                {canManageOrg && (
                  <button
                    type="button"
                    onClick={() => updateOrgMutation.mutate({ timezone: currentOrg.timezone })}
                    className="btn-secondary text-xs"
                  >
                    Verify Config
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Branches */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Branches & Offices</h3>
                {canManageOrg && (
                  <button type="button" onClick={() => setBranchModal(true)} className="btn-secondary px-2.5 py-1 text-xs">
                    <Plus className="h-3.5 w-3.5" /> Add Branch
                  </button>
                )}
              </div>
              <DataTable data={branches || []} columns={[{ key: 'code', label: 'Code' }, { key: 'name', label: 'Branch Name' }, { key: 'city', label: 'City', render: (r) => r.address?.city || '—' }]} />
            </div>

            {/* Departments */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Departments</h3>
                {canManageOrg && (
                  <button type="button" onClick={() => setDeptModal(true)} className="btn-secondary px-2.5 py-1 text-xs">
                    <Plus className="h-3.5 w-3.5" /> Add Department
                  </button>
                )}
              </div>
              <DataTable data={departments || []} columns={[{ key: 'code', label: 'Code' }, { key: 'name', label: 'Department' }]} />
            </div>

            {/* Designations */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Designations & Levels</h3>
                {canManageOrg && (
                  <button type="button" onClick={() => setDesigModal(true)} className="btn-secondary px-2.5 py-1 text-xs">
                    <Plus className="h-3.5 w-3.5" /> Add Designation
                  </button>
                )}
              </div>
              <DataTable data={designations || []} columns={[{ key: 'code', label: 'Code' }, { key: 'title', label: 'Title' }, { key: 'jobLevel', label: 'Level' }]} />
            </div>

            {/* Holidays */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Holiday Calendar</h3>
                {canManageOrg && (
                  <button type="button" onClick={() => setHolidayModal(true)} className="btn-secondary px-2.5 py-1 text-xs">
                    <Plus className="h-3.5 w-3.5" /> Add Holiday
                  </button>
                )}
              </div>
              <DataTable data={holidays || []} columns={[{ key: 'name', label: 'Holiday' }, { key: 'date', label: 'Date', render: (r) => formatDate(r.date) }, { key: 'type', label: 'Type' }]} />
            </div>
          </div>
        </div>
      )}

      {tab === 'users' && canManageUsers && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={() => setUserModal(true)} className="btn-primary">
              <Users className="h-4 w-4" /> Create User Account
            </button>
          </div>
          <DataTable
            data={usersRes?.data || []}
            columns={[
              { key: 'fullName', label: 'Name' },
              { key: 'email', label: 'Email' },
              { key: 'role', label: 'Role', render: (r) => r.roleId?.name || r.roleSlug },
              { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.isActive ? 'active' : 'inactive'} label={r.isActive ? 'Active' : 'Inactive'} /> },
              { key: 'lastLogin', label: 'Last Login', render: (r) => formatDateTime(r.lastLoginAt) },
            ]}
          />
        </div>
      )}

      {tab === 'roles' && canManageRoles && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={() => setRoleModal(true)} className="btn-primary">
              <Shield className="h-4 w-4" /> Create Custom Role
            </button>
          </div>
          <DataTable
            data={roles || []}
            columns={[
              { key: 'name', label: 'Role Name' },
              { key: 'slug', label: 'Slug' },
              { key: 'type', label: 'Type', render: (r) => (r.isSystem ? 'System' : 'Custom') },
              { key: 'perms', label: 'Permissions', render: (r) => (r.permissions?.includes('*') ? 'All (*)' : `${r.permissions?.length || 0} permissions`) },
            ]}
          />
        </div>
      )}

      {tab === 'audit' && canReadAudit && (
        <DataTable
          data={auditRes?.data || []}
          columns={[
            { key: 'createdAt', label: 'Timestamp', render: (r) => formatDateTime(r.createdAt) },
            { key: 'actorName', label: 'Actor' },
            { key: 'module', label: 'Module' },
            { key: 'action', label: 'Action' },
            { key: 'summary', label: 'Summary' },
          ]}
        />
      )}

      {tab === 'system' && sysSettings && (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="card-surface p-5 space-y-2 text-xs">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">System & Database Health</h3>
            <p>Database State: <StatusBadge status={sysSettings.systemHealth.database.state === 'connected' ? 'active' : 'rejected'} label={sysSettings.systemHealth.database.state} /></p>
            <p>Database Host: {sysSettings.systemHealth.database.host || 'Local'}</p>
            <p>SMTP Configured: <strong>{sysSettings.systemHealth.smtpConfigured ? 'Yes (Live)' : 'No (Unconfigured)'}</strong></p>
            <p>API Uptime: {sysSettings.systemHealth.uptimeSeconds}s • Node {sysSettings.systemHealth.nodeVersion}</p>
          </div>
          <div className="card-surface p-5 space-y-2 text-xs">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Security & Retention Policies</h3>
            <p>Minimum Password Length: {sysSettings.settings.passwordPolicy?.minLength} chars</p>
            <p>Max Login Attempts Before Lockout: {sysSettings.settings.passwordPolicy?.maxLoginAttempts}</p>
            <p>Data Retention Period: {sysSettings.settings.dataExportControls?.retentionYears} years</p>
          </div>
        </div>
      )}

      {tab === 'tenants' && isSuperAdmin && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={() => setOrgModal(true)} className="btn-primary">
              <Building2 className="h-4 w-4" /> Create Organization Tenant
            </button>
          </div>
          <DataTable
            data={allOrgs || []}
            columns={[
              { key: 'code', label: 'Code' },
              { key: 'name', label: 'Organization Name' },
              { key: 'timezone', label: 'Timezone' },
              { key: 'currency', label: 'Currency' },
              { key: 'plan', label: 'Plan', render: (r) => r.subscription?.plan || 'enterprise' },
              { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.isActive ? 'active' : 'inactive'} /> },
            ]}
          />
        </div>
      )}

      {/* Modals */}
      <Modal open={branchModal} onClose={() => setBranchModal(false)} title="Add Branch" size="sm">
        <form onSubmit={(e) => { e.preventDefault(); createBranch.mutate(branchForm); }} className="space-y-4">
          <input required placeholder="Branch Name" className="input-field" value={branchForm.name} onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })} />
          <input required placeholder="Code" className="input-field" value={branchForm.code} onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value })} />
          <div className="flex justify-end gap-2"><button type="submit" className="btn-primary">Save</button></div>
        </form>
      </Modal>

      <Modal open={deptModal} onClose={() => setDeptModal(false)} title="Add Department" size="sm">
        <form onSubmit={(e) => { e.preventDefault(); createDept.mutate(deptForm); }} className="space-y-4">
          <input required placeholder="Department Name" className="input-field" value={deptForm.name} onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })} />
          <input required placeholder="Code" className="input-field" value={deptForm.code} onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })} />
          <div className="flex justify-end gap-2"><button type="submit" className="btn-primary">Save</button></div>
        </form>
      </Modal>

      <Modal open={desigModal} onClose={() => setDesigModal(false)} title="Add Designation" size="sm">
        <form onSubmit={(e) => { e.preventDefault(); createDesig.mutate(desigForm); }} className="space-y-4">
          <input required placeholder="Title" className="input-field" value={desigForm.title} onChange={(e) => setDesigForm({ ...desigForm, title: e.target.value })} />
          <input required placeholder="Code" className="input-field" value={desigForm.code} onChange={(e) => setDesigForm({ ...desigForm, code: e.target.value })} />
          <input placeholder="Job Level (e.g. L3)" className="input-field" value={desigForm.jobLevel} onChange={(e) => setDesigForm({ ...desigForm, jobLevel: e.target.value })} />
          <div className="flex justify-end gap-2"><button type="submit" className="btn-primary">Save</button></div>
        </form>
      </Modal>

      <Modal open={holidayModal} onClose={() => setHolidayModal(false)} title="Add Holiday" size="sm">
        <form onSubmit={(e) => { e.preventDefault(); createHoliday.mutate({ ...holidayForm, year: new Date(holidayForm.date).getFullYear() }); }} className="space-y-4">
          <input required placeholder="Holiday Name" className="input-field" value={holidayForm.name} onChange={(e) => setHolidayForm({ ...holidayForm, name: e.target.value })} />
          <input type="date" required className="input-field" value={holidayForm.date} onChange={(e) => setHolidayForm({ ...holidayForm, date: e.target.value })} />
          <div className="flex justify-end gap-2"><button type="submit" className="btn-primary">Save</button></div>
        </form>
      </Modal>

      <Modal open={userModal} onClose={() => setUserModal(false)} title="Create User Account" size="sm">
        <form onSubmit={(e) => { e.preventDefault(); createUser.mutate(userForm); }} className="space-y-4">
          <input required placeholder="Full Name" className="input-field" value={userForm.fullName} onChange={(e) => setUserForm({ ...userForm, fullName: e.target.value })} />
          <input required type="email" placeholder="Email" className="input-field" value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} />
          <input required type="password" minLength={8} placeholder="Password (min 8 chars)" className="input-field" value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} />
          <select required className="input-field" value={userForm.roleId} onChange={(e) => setUserForm({ ...userForm, roleId: e.target.value })}>
            <option value="">Select Role</option>
            {(roles || []).map((r) => <option key={r._id} value={r._id}>{r.name}</option>)}
          </select>
          <div className="flex justify-end gap-2"><button type="submit" className="btn-primary">Create User</button></div>
        </form>
      </Modal>

      <Modal open={roleModal} onClose={() => setRoleModal(false)} title="Create Custom Role">
        <form onSubmit={(e) => { e.preventDefault(); createRole.mutate(roleForm); }} className="space-y-4">
          <input required placeholder="Role Name" className="input-field" value={roleForm.name} onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })} />
          <input placeholder="Description" className="input-field" value={roleForm.description} onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })} />
          <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-lg border p-3 text-xs dark:border-slate-800">
            {(allPermissions || []).map((p) => (
              <label key={p.key} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={roleForm.permissions.includes(p.key)}
                  onChange={(e) => {
                    const next = e.target.checked
                      ? [...roleForm.permissions, p.key]
                      : roleForm.permissions.filter((k) => k !== p.key);
                    setRoleForm({ ...roleForm, permissions: next });
                  }}
                />
                <span className="font-mono">{p.key}</span> — <span className="text-slate-500">{p.description}</span>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2"><button type="submit" className="btn-primary">Create Role</button></div>
        </form>
      </Modal>

      <Modal open={orgModal} onClose={() => setOrgModal(false)} title="Create Tenant Organization" size="sm">
        <form onSubmit={(e) => { e.preventDefault(); createOrg.mutate(orgForm); }} className="space-y-4">
          <input required placeholder="Organization Name" className="input-field" value={orgForm.name} onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })} />
          <input required placeholder="Short Code (e.g. GLOBEX)" className="input-field" value={orgForm.code} onChange={(e) => setOrgForm({ ...orgForm, code: e.target.value })} />
          <input type="email" placeholder="Contact Email" className="input-field" value={orgForm.email} onChange={(e) => setOrgForm({ ...orgForm, email: e.target.value })} />
          <div className="flex justify-end gap-2"><button type="submit" className="btn-primary">Create Tenant</button></div>
        </form>
      </Modal>
    </div>
  );
}
