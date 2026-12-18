import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Edit3, Save } from 'lucide-react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { ErrorState, LoadingState, PageHeader, StatusBadge } from '../../components/ui/index.js';
import { formatDate, formatPaise } from '../../utils/formatters.js';

const TABS = [
  'Overview',
  'Personal Information',
  'Employment Details',
  'Attendance',
  'Leave',
  'Payroll',
  'Documents',
  'Assets',
  'Performance',
  'Activity History',
];

export function EmployeeDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState('Overview');
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({});

  const canManage = hasPermission('employees.manage');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['employee-profile-bundle', id],
    queryFn: async () => (await api.get(`/employees/${id}/profile`)).data.data,
  });

  const updateMutation = useMutation({
    mutationFn: (payload) => api.put(`/employees/${id}`, payload),
    onSuccess: () => {
      toast.success('Employee profile updated');
      setEditing(false);
      queryClient.invalidateQueries({ queryKey: ['employee-profile-bundle', id] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Update failed'),
  });

  if (isLoading) return <LoadingState message="Loading 360° employee profile..." />;
  if (error) return <ErrorState message={error.response?.data?.message || error.message} onRetry={refetch} />;

  const emp = data.employee;

  const startEditing = () => {
    setEditForm({
      firstName: emp.firstName,
      lastName: emp.lastName,
      phone: emp.phone || '',
      workLocation: emp.workLocation || '',
      status: emp.status,
    });
    setEditing(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={emp.fullName}
        subtitle={`${emp.employeeCode} • ${emp.designationId?.title || 'Role Unassigned'} • ${emp.departmentId?.name || 'Department Unassigned'}`}
        breadcrumbs={['Home', 'Employees', emp.employeeCode]}
        actions={
          <>
            <button type="button" onClick={() => navigate('/employees')} className="btn-secondary">
              <ArrowLeft className="h-4 w-4" /> Directory
            </button>
            {canManage && !editing && (
              <button type="button" onClick={startEditing} className="btn-primary">
                <Edit3 className="h-4 w-4" /> Edit Profile
              </button>
            )}
            {editing && (
              <button type="button" onClick={() => updateMutation.mutate(editForm)} className="btn-primary">
                <Save className="h-4 w-4" /> Save Changes
              </button>
            )}
          </>
        }
      />

      {/* Tabs */}
      <div className="flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
        {TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-xs font-semibold transition ${
              activeTab === tab
                ? 'border-brand-600 text-brand-600'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {editing && (
        <div className="card-surface grid gap-4 p-5 sm:grid-cols-3">
          <input
            className="input-field"
            value={editForm.firstName}
            onChange={(e) => setEditForm({ ...editForm, firstName: e.target.value })}
            placeholder="First Name"
          />
          <input
            className="input-field"
            value={editForm.lastName}
            onChange={(e) => setEditForm({ ...editForm, lastName: e.target.value })}
            placeholder="Last Name"
          />
          <input
            className="input-field"
            value={editForm.phone}
            onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
            placeholder="Phone"
          />
          <input
            className="input-field"
            value={editForm.workLocation}
            onChange={(e) => setEditForm({ ...editForm, workLocation: e.target.value })}
            placeholder="Work Location"
          />
          <select
            className="input-field"
            value={editForm.status}
            onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
          >
            <option value="active">Active</option>
            <option value="probation">Probation</option>
            <option value="onboarding">Onboarding</option>
            <option value="notice_period">Notice Period</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      )}

      {/* Tab Contents */}
      {activeTab === 'Overview' && (
        <div className="grid gap-6 md:grid-cols-3">
          <div className="card-surface p-5 space-y-2 text-xs">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Quick Summary</h3>
            <p><span className="text-slate-500">Status:</span> <StatusBadge status={emp.status} /></p>
            <p><span className="text-slate-500">Email:</span> {emp.email}</p>
            <p><span className="text-slate-500">Phone:</span> {emp.phone || '—'}</p>
            <p><span className="text-slate-500">Branch:</span> {emp.branchId?.name || '—'}</p>
            <p><span className="text-slate-500">Joining Date:</span> {formatDate(emp.joiningDate)}</p>
          </div>
          <div className="card-surface p-5 space-y-2 text-xs">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Reporting & Skills</h3>
            <p><span className="text-slate-500">Manager:</span> {emp.reportingManagerId?.fullName || 'None'}</p>
            <p><span className="text-slate-500">Type:</span> {emp.employmentType.replace(/_/g, ' ')}</p>
            <p><span className="text-slate-500">Work Location:</span> {emp.workLocation || 'Office'}</p>
            <p><span className="text-slate-500">Skills:</span> {(emp.skills || []).join(', ') || '—'}</p>
          </div>
          <div className="card-surface p-5 space-y-2 text-xs">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Counts</h3>
            <p>Attendance Logs (Recent): <strong>{data.attendance?.length || 0}</strong></p>
            <p>Assigned Assets: <strong>{data.assets?.length || 0}</strong></p>
            <p>Documents on File: <strong>{data.documents?.length || 0}</strong></p>
            <p>Payslips Issued: <strong>{data.payslips?.length || 0}</strong></p>
          </div>
        </div>
      )}

      {activeTab === 'Personal Information' && (
        <div className="card-surface p-5 text-xs space-y-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Personal & Emergency Contact</h3>
          <p><span className="text-slate-500">Date of Birth:</span> {formatDate(emp.dateOfBirth)}</p>
          <p><span className="text-slate-500">Gender:</span> {emp.gender || '—'}</p>
          <p><span className="text-slate-500">Blood Group:</span> {emp.bloodGroup || 'Restricted / Not set'}</p>
          <p><span className="text-slate-500">Emergency Contact:</span> {emp.emergencyContact?.name ? `${emp.emergencyContact.name} (${emp.emergencyContact.phone})` : '—'}</p>
        </div>
      )}

      {activeTab === 'Employment Details' && (
        <div className="card-surface p-5 text-xs space-y-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Employment & Probation</h3>
          <p><span className="text-slate-500">Department:</span> {emp.departmentId?.name || '—'}</p>
          <p><span className="text-slate-500">Designation:</span> {emp.designationId?.title || '—'}</p>
          <p><span className="text-slate-500">Probation Period:</span> {emp.probationMonths} months</p>
          <p><span className="text-slate-500">Confirmation Date:</span> {formatDate(emp.confirmationDate)}</p>
        </div>
      )}

      {activeTab === 'Attendance' && (
        <div className="card-surface p-5">
          <h3 className="mb-3 text-sm font-semibold">Recent Attendance Records</h3>
          <div className="space-y-2 text-xs">
            {(data.attendance || []).map((a) => (
              <div key={a._id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
                <span>{a.attendanceDate}</span>
                <span>{a.effectiveWorkingMinutes || 0} mins</span>
                <StatusBadge status={a.status} />
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'Leave' && (
        <div className="card-surface p-5 space-y-4">
          <h3 className="text-sm font-semibold">Leave Balances & Recent Applications</h3>
          <div className="grid gap-3 sm:grid-cols-4">
            {(data.leaveBalances || []).map((b) => (
              <div key={b._id} className="rounded-lg border p-3 text-xs dark:border-slate-800">
                <p className="font-semibold">{b.leaveTypeId?.name}</p>
                <p className="mt-1 text-base font-bold text-brand-600">
                  {(b.allocated + b.accrued + b.carriedForward + b.adjusted - b.used - b.pending - b.encashed)} days
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'Payroll' && (
        <div className="card-surface p-5 space-y-4 text-xs">
          <h3 className="text-sm font-semibold">Salary & Financial Details</h3>
          {emp.financialDetails ? (
            <div className="grid gap-2 sm:grid-cols-3">
              <p><span className="text-slate-500">Bank:</span> {emp.financialDetails.bankName || '—'}</p>
              <p><span className="text-slate-500">Account:</span> {emp.financialDetails.accountNumber || '—'}</p>
              <p><span className="text-slate-500">IFSC:</span> {emp.financialDetails.ifscCode || '—'}</p>
              <p><span className="text-slate-500">PAN:</span> {emp.financialDetails.pan || '—'}</p>
              <p><span className="text-slate-500">UAN:</span> {emp.financialDetails.uan || '—'}</p>
              <p><span className="text-slate-500">Tax Regime:</span> {emp.financialDetails.taxRegime || 'new'}</p>
            </div>
          ) : (
            <p className="text-slate-500">Financial details are restricted by field-level permissions.</p>
          )}
          {data.salary && (
            <p className="font-semibold text-brand-600">Active Monthly CTC: {formatPaise(data.salary.monthlyCtcPaise)}</p>
          )}
          <div className="space-y-2">
            {(data.payslips || []).map((ps) => (
              <div key={ps._id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
                <span>{ps.periodLabel} ({ps.payslipNumber})</span>
                <span className="font-semibold">{formatPaise(ps.snapshot?.netPayPaise)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'Documents' && (
        <div className="card-surface p-5 space-y-2 text-xs">
          {(data.documents || []).map((d) => (
            <div key={d._id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
              <span>{d.title} ({d.category})</span>
              <StatusBadge status={d.verificationStatus} />
            </div>
          ))}
        </div>
      )}

      {activeTab === 'Assets' && (
        <div className="card-surface p-5 space-y-2 text-xs">
          {(data.assets || []).map((a) => (
            <div key={a._id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
              <span>{a.name} ({a.assetCode})</span>
              <StatusBadge status={a.status} />
            </div>
          ))}
        </div>
      )}

      {activeTab === 'Performance' && (
        <div className="card-surface p-5 space-y-2 text-xs">
          {(data.reviews || []).map((r) => (
            <div key={r._id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
              <span>{r.cycleId?.name}</span>
              <StatusBadge status={r.status} />
            </div>
          ))}
        </div>
      )}

      {activeTab === 'Activity History' && (
        <div className="card-surface p-5 space-y-2 text-xs">
          {(data.history || []).map((h) => (
            <div key={h._id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
              <div>
                <p className="font-semibold">{h.title}</p>
                <p className="text-slate-500">{h.description}</p>
              </div>
              <span className="text-slate-400">{formatDate(h.effectiveDate)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
