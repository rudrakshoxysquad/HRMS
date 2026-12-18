import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Download, Plus, Upload, Archive, Eye } from 'lucide-react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { ConfirmDialog, DataTable, Modal, PageHeader, StatusBadge } from '../../components/ui/index.js';
import { formatDate } from '../../utils/formatters.js';

const employeeSchema = z.object({
  firstName: z.string().min(1, 'First name is required'),
  lastName: z.string().min(1, 'Last name is required'),
  email: z.string().email('Valid email required'),
  phone: z.string().optional(),
  departmentId: z.string().optional(),
  designationId: z.string().optional(),
  branchId: z.string().optional(),
  reportingManagerId: z.string().optional(),
  employmentType: z.enum(['full_time', 'part_time', 'contract', 'intern', 'consultant']),
  joiningDate: z.string().min(1),
  status: z.enum(['onboarding', 'active', 'probation', 'on_leave', 'notice_period', 'inactive']),
  createUserAccount: z.boolean().optional(),
  initialPassword: z.string().optional(),
  pan: z.string().optional(),
  bankName: z.string().optional(),
  accountNumber: z.string().optional(),
  ifscCode: z.string().optional(),
});

export function EmployeesPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fileInputRef = useRef(null);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState(null);

  const canManage = hasPermission('employees.manage');
  const canEditFinancial = hasPermission('employees.financial.manage');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['employees', page, search, statusFilter, deptFilter],
    queryFn: async () =>
      (
        await api.get('/employees', {
          params: {
            page,
            limit: 15,
            search: search || undefined,
            status: statusFilter || undefined,
            departmentId: deptFilter || undefined,
          },
        })
      ).data,
  });

  const { data: departments } = useQuery({
    queryKey: ['departments'],
    queryFn: async () => (await api.get('/org/departments?limit=100')).data.data,
  });
  const { data: designations } = useQuery({
    queryKey: ['designations'],
    queryFn: async () => (await api.get('/org/designations?limit=100')).data.data,
  });
  const { data: branches } = useQuery({
    queryKey: ['branches'],
    queryFn: async () => (await api.get('/org/branches?limit=100')).data.data,
  });

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(employeeSchema),
    defaultValues: {
      employmentType: 'full_time',
      status: 'active',
      joiningDate: new Date().toISOString().slice(0, 10),
      createUserAccount: true,
    },
  });

  const createAccount = watch('createUserAccount');

  const createMutation = useMutation({
    mutationFn: (payload) => api.post('/employees', payload),
    onSuccess: () => {
      toast.success('Employee created successfully');
      setAddModalOpen(false);
      reset();
      queryClient.invalidateQueries({ queryKey: ['employees'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to create employee'),
  });

  const archiveMutation = useMutation({
    mutationFn: (id) => api.delete(`/employees/${id}`),
    onSuccess: () => {
      toast.success('Employee archived');
      setArchiveTarget(null);
      queryClient.invalidateQueries({ queryKey: ['employees'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to archive'),
  });

  const handleExport = async (format) => {
    try {
      const res = await api.get(`/employees/export?format=${format}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `employees.${format}`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      toast.error('Export failed');
    }
  };

  const handleImport = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('file', file);
    try {
      const res = await api.post('/employees/import', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success(`Imported ${res.data.data.createdCount} employees`);
      queryClient.invalidateQueries({ queryKey: ['employees'] });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Import failed');
    } finally {
      e.target.value = '';
    }
  };

  const onSubmit = (values) => {
    const payload = {
      firstName: values.firstName,
      lastName: values.lastName,
      email: values.email,
      phone: values.phone,
      departmentId: values.departmentId || undefined,
      designationId: values.designationId || undefined,
      branchId: values.branchId || undefined,
      reportingManagerId: values.reportingManagerId || undefined,
      employmentType: values.employmentType,
      joiningDate: values.joiningDate,
      status: values.status,
      createUserAccount: values.createUserAccount,
      initialPassword: values.initialPassword,
    };
    if (canEditFinancial && (values.pan || values.accountNumber)) {
      payload.financialDetails = {
        pan: values.pan || '',
        bankName: values.bankName || '',
        accountNumber: values.accountNumber || '',
        ifscCode: values.ifscCode || '',
      };
    }
    createMutation.mutate(payload);
  };

  const columns = [
    {
      key: 'employeeCode',
      label: 'Code',
      render: (r) => <span className="font-mono text-xs font-semibold text-brand-600">{r.employeeCode}</span>,
    },
    {
      key: 'fullName',
      label: 'Employee',
      render: (r) => (
        <div>
          <p className="font-medium text-slate-900 dark:text-white">{r.fullName}</p>
          <p className="text-xs text-slate-500">{r.email}</p>
        </div>
      ),
    },
    { key: 'department', label: 'Department', render: (r) => r.departmentId?.name || '—' },
    { key: 'designation', label: 'Designation', render: (r) => r.designationId?.title || '—' },
    { key: 'joiningDate', label: 'Joined', render: (r) => formatDate(r.joiningDate) },
    { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => navigate(`/employees/${r._id}`)}
            className="btn-secondary px-2.5 py-1 text-xs"
          >
            <Eye className="h-3.5 w-3.5" /> View
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => setArchiveTarget(r)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
              title="Archive employee"
            >
              <Archive className="h-4 w-4" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Directory"
        subtitle="Manage employee profiles, reporting lines, and sensitive HR records"
        breadcrumbs={['Home', 'Employees']}
        actions={
          <>
            <button type="button" onClick={() => handleExport('xlsx')} className="btn-secondary">
              <Download className="h-4 w-4" /> Export Excel
            </button>
            <button type="button" onClick={() => handleExport('csv')} className="btn-secondary">
              <Download className="h-4 w-4" /> CSV
            </button>
            {canManage && (
              <>
                <input ref={fileInputRef} type="file" accept=".csv,.xlsx" className="hidden" onChange={handleImport} />
                <button type="button" onClick={() => fileInputRef.current?.click()} className="btn-secondary">
                  <Upload className="h-4 w-4" /> Bulk Import
                </button>
                <button type="button" onClick={() => setAddModalOpen(true)} className="btn-primary">
                  <Plus className="h-4 w-4" /> Add Employee
                </button>
              </>
            )}
          </>
        }
      />

      <DataTable
        columns={columns}
        data={data?.data || []}
        loading={isLoading}
        error={error}
        onRetry={refetch}
        searchValue={search}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        searchPlaceholder="Search by name, code, or email..."
        meta={data?.meta}
        onPageChange={setPage}
        onRowClick={(r) => navigate(`/employees/${r._id}`)}
        filters={
          <>
            <select
              value={deptFilter}
              onChange={(e) => {
                setDeptFilter(e.target.value);
                setPage(1);
              }}
              className="input-field w-auto text-xs"
            >
              <option value="">All Departments</option>
              {(departments || []).map((d) => (
                <option key={d._id} value={d._id}>{d.name}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="input-field w-auto text-xs"
            >
              <option value="">All Statuses</option>
              <option value="active">Active</option>
              <option value="probation">Probation</option>
              <option value="onboarding">Onboarding</option>
              <option value="notice_period">Notice Period</option>
              <option value="inactive">Inactive</option>
            </select>
          </>
        }
      />

      <Modal open={addModalOpen} onClose={() => setAddModalOpen(false)} title="Add New Employee" size="xl">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">First Name</label>
              <input className="input-field" {...register('firstName')} />
              {errors.firstName && <p className="mt-1 text-xs text-rose-600">{errors.firstName.message}</p>}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Last Name</label>
              <input className="input-field" {...register('lastName')} />
              {errors.lastName && <p className="mt-1 text-xs text-rose-600">{errors.lastName.message}</p>}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Work Email</label>
              <input type="email" className="input-field" {...register('email')} />
              {errors.email && <p className="mt-1 text-xs text-rose-600">{errors.email.message}</p>}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Phone</label>
              <input className="input-field" {...register('phone')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Department</label>
              <select className="input-field" {...register('departmentId')}>
                <option value="">Select Department</option>
                {(departments || []).map((d) => (
                  <option key={d._id} value={d._id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Designation</label>
              <select className="input-field" {...register('designationId')}>
                <option value="">Select Designation</option>
                {(designations || []).map((d) => (
                  <option key={d._id} value={d._id}>{d.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Branch</label>
              <select className="input-field" {...register('branchId')}>
                <option value="">Select Branch</option>
                {(branches || []).map((b) => (
                  <option key={b._id} value={b._id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Joining Date</label>
              <input type="date" className="input-field" {...register('joiningDate')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Employment Type</label>
              <select className="input-field" {...register('employmentType')}>
                <option value="full_time">Full Time</option>
                <option value="part_time">Part Time</option>
                <option value="contract">Contract</option>
                <option value="intern">Intern</option>
                <option value="consultant">Consultant</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Status</label>
              <select className="input-field" {...register('status')}>
                <option value="active">Active</option>
                <option value="probation">Probation</option>
                <option value="onboarding">Onboarding</option>
              </select>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <input type="checkbox" {...register('createUserAccount')} />
              Create Portal Login Account for Employee
            </label>
            {createAccount && (
              <div className="mt-3">
                <label className="mb-1 block text-xs text-slate-500">Initial Temporary Password</label>
                <input type="password" className="input-field max-w-sm" placeholder="Min 8 characters" {...register('initialPassword')} />
              </div>
            )}
          </div>

          {canEditFinancial && (
            <div className="grid gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-800 sm:grid-cols-2">
              <input className="input-field" placeholder="Bank Name" {...register('bankName')} />
              <input className="input-field" placeholder="Account Number" {...register('accountNumber')} />
              <input className="input-field" placeholder="IFSC Code" {...register('ifscCode')} />
              <input className="input-field" placeholder="PAN" {...register('pan')} />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={isSubmitting || createMutation.isPending} className="btn-primary">
              Create Employee
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => archiveMutation.mutate(archiveTarget._id)}
        loading={archiveMutation.isPending}
        title="Archive Employee"
        message={`Archive ${archiveTarget?.fullName} (${archiveTarget?.employeeCode})? Historical payroll and attendance records will be preserved.`}
        confirmLabel="Archive"
        danger
      />
    </div>
  );
}
