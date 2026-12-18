import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calculator, Check, Download, Lock, Play, Plus, ShieldCheck } from 'lucide-react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { ConfirmDialog, DataTable, Modal, PageHeader, StatCard, StatusBadge } from '../../components/ui/index.js';
import { formatPaise } from '../../utils/formatters.js';

export function PayrollPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const canManage = hasPermission('payroll.manage');
  const canReadOrg = hasPermission('payroll.read', 'payroll.manage');

  const [tab, setTab] = useState(canReadOrg ? 'runs' : 'payslips');
  const [selectedRunId, setSelectedRunId] = useState(null);
  const [runModal, setRunModal] = useState(false);
  const [salaryModal, setSalaryModal] = useState(false);
  const [lockConfirmId, setLockConfirmId] = useState(null);

  const now = new Date();
  const [runForm, setRunForm] = useState({ month: now.getMonth() + 1, year: now.getFullYear() });
  const [salForm, setSalForm] = useState({
    employeeId: '',
    salaryStructureId: '',
    monthlyCtcRupees: 75000,
    effectiveFrom: `${now.getFullYear()}-04-01`,
  });

  const { data: runs, isLoading: loadingRuns } = useQuery({
    queryKey: ['payroll-runs'],
    queryFn: async () => (await api.get('/payroll')).data.data,
    enabled: canReadOrg,
  });

  const { data: runDetail } = useQuery({
    queryKey: ['payroll-run-detail', selectedRunId],
    queryFn: async () => (await api.get(`/payroll/${selectedRunId}`)).data.data,
    enabled: Boolean(selectedRunId),
  });

  const { data: salaries } = useQuery({
    queryKey: ['employee-salaries'],
    queryFn: async () => (await api.get('/payroll/salaries')).data.data,
    enabled: canReadOrg && tab === 'salaries',
  });

  const { data: structures } = useQuery({
    queryKey: ['salary-structures'],
    queryFn: async () => (await api.get('/payroll/structures')).data.data,
    enabled: canReadOrg,
  });

  const { data: employees } = useQuery({
    queryKey: ['employees-lookup'],
    queryFn: async () => (await api.get('/employees?limit=100')).data.data,
    enabled: canManage,
  });

  const { data: payslips } = useQuery({
    queryKey: ['payslips', canReadOrg],
    queryFn: async () => (await api.get(`/payroll/payslips${canReadOrg ? '' : '?mine=true'}`)).data.data,
  });

  const createRunMutation = useMutation({
    mutationFn: (payload) => api.post('/payroll/run', payload),
    onSuccess: (res) => {
      toast.success('Payroll run created');
      setRunModal(false);
      setSelectedRunId(res.data.data._id);
      queryClient.invalidateQueries({ queryKey: ['payroll-runs'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to create payroll run'),
  });

  const runActionMutation = useMutation({
    mutationFn: ({ id, action }) => api.post(`/payroll/${id}/${action}`, {}),
    onSuccess: (res) => {
      toast.success(res.data.message);
      setLockConfirmId(null);
      queryClient.invalidateQueries({ queryKey: ['payroll-runs'] });
      queryClient.invalidateQueries({ queryKey: ['payroll-run-detail', selectedRunId] });
      queryClient.invalidateQueries({ queryKey: ['payslips'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Workflow transition failed'),
  });

  const assignSalaryMutation = useMutation({
    mutationFn: (payload) => api.post('/payroll/salaries', payload),
    onSuccess: () => {
      toast.success('Employee salary assigned');
      setSalaryModal(false);
      queryClient.invalidateQueries({ queryKey: ['employee-salaries'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed'),
  });

  const downloadPayslip = async (ps) => {
    const res = await api.get(`/payroll/payslips/${ps._id}/pdf`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ps.payslipNumber}.pdf`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const downloadBankExport = async (runId, label) => {
    const res = await api.get(`/payroll/${runId}/bank-export`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `bank-transfer-${label}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const latestRun = runs?.[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payroll Management"
        subtitle="Decimal-safe payroll engine, statutory deductions, approvals, bank export, and PDF payslips"
        breadcrumbs={['Home', 'Payroll']}
        actions={
          canManage && (
            <>
              <button type="button" onClick={() => setSalaryModal(true)} className="btn-secondary">
                Assign Salary
              </button>
              <button type="button" onClick={() => setRunModal(true)} className="btn-primary">
                <Plus className="h-4 w-4" /> Initialize Payroll Run
              </button>
            </>
          )
        }
      />

      {canReadOrg && latestRun && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard title="Latest Period" value={latestRun.periodLabel} subtitle={`Status: ${latestRun.status.toUpperCase()}`} icon={ShieldCheck} accent="brand" />
          <StatCard title="Gross Earnings" value={formatPaise(latestRun.totals?.grossEarningsPaise)} icon={Calculator} accent="sky" />
          <StatCard title="Total Deductions" value={formatPaise(latestRun.totals?.totalDeductionsPaise)} icon={Calculator} accent="amber" />
          <StatCard title="Net Pay" value={formatPaise(latestRun.totals?.netPayPaise)} icon={Check} accent="emerald" />
        </div>
      )}

      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800">
        {canReadOrg && (
          <>
            <button type="button" onClick={() => setTab('runs')} className={`border-b-2 px-4 py-2 text-xs font-semibold ${tab === 'runs' ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'}`}>
              Payroll Runs
            </button>
            <button type="button" onClick={() => setTab('salaries')} className={`border-b-2 px-4 py-2 text-xs font-semibold ${tab === 'salaries' ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'}`}>
              Employee Salaries & Structures
            </button>
          </>
        )}
        <button type="button" onClick={() => setTab('payslips')} className={`border-b-2 px-4 py-2 text-xs font-semibold ${tab === 'payslips' ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'}`}>
          Payslips
        </button>
      </div>

      {tab === 'runs' && canReadOrg && (
        <div className="space-y-6">
          <DataTable
            loading={loadingRuns}
            data={runs || []}
            onRowClick={(r) => setSelectedRunId(r._id)}
            columns={[
              { key: 'periodLabel', label: 'Period' },
              { key: 'count', label: 'Employees', render: (r) => r.totals?.employeeCount ?? 0 },
              { key: 'gross', label: 'Gross', render: (r) => formatPaise(r.totals?.grossEarningsPaise) },
              { key: 'ded', label: 'Deductions', render: (r) => formatPaise(r.totals?.totalDeductionsPaise) },
              { key: 'net', label: 'Net Payable', render: (r) => formatPaise(r.totals?.netPayPaise) },
              { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
              {
                key: 'actions',
                label: 'Workflow Actions',
                render: (r) => (
                  <div className="flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <button type="button" onClick={() => setSelectedRunId(r._id)} className="btn-secondary px-2 py-1 text-xs">Inspect</button>
                    {canManage && ['draft', 'calculated', 'reviewed'].includes(r.status) && (
                      <button type="button" onClick={() => runActionMutation.mutate({ id: r._id, action: 'calculate' })} className="btn-secondary px-2 py-1 text-xs">
                        <Calculator className="h-3 w-3" /> Calculate
                      </button>
                    )}
                    {canManage && r.status === 'calculated' && (
                      <button type="button" onClick={() => runActionMutation.mutate({ id: r._id, action: 'review' })} className="btn-secondary px-2 py-1 text-xs">Review</button>
                    )}
                    {canManage && r.status === 'reviewed' && (
                      <button type="button" onClick={() => runActionMutation.mutate({ id: r._id, action: 'approve' })} className="btn-secondary px-2 py-1 text-xs">Approve</button>
                    )}
                    {canManage && r.status === 'approved' && (
                      <button type="button" onClick={() => runActionMutation.mutate({ id: r._id, action: 'process' })} className="btn-primary px-2 py-1 text-xs">
                        <Play className="h-3 w-3" /> Process
                      </button>
                    )}
                    {canManage && r.status === 'processed' && (
                      <button type="button" onClick={() => setLockConfirmId(r._id)} className="btn-danger px-2 py-1 text-xs">
                        <Lock className="h-3 w-3" /> Lock
                      </button>
                    )}
                    {['processed', 'locked'].includes(r.status) && (
                      <button type="button" onClick={() => downloadBankExport(r._id, r.periodLabel)} className="btn-secondary px-2 py-1 text-xs">
                        <Download className="h-3 w-3" /> Bank CSV
                      </button>
                    )}
                  </div>
                ),
              },
            ]}
          />

          {runDetail && (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Payroll Register — {runDetail.run.periodLabel} ({runDetail.run.status.toUpperCase()})
              </h3>
              <DataTable
                data={runDetail.entries || []}
                columns={[
                  { key: 'emp', label: 'Employee', render: (e) => `${e.employeeId?.fullName} (${e.employeeId?.employeeCode})` },
                  { key: 'days', label: 'Payable Days', render: (e) => `${e.payableDays}/${e.calendarDays}` },
                  { key: 'gross', label: 'Gross', render: (e) => formatPaise(e.grossEarningsPaise) },
                  { key: 'reimb', label: 'Reimbursements', render: (e) => formatPaise(e.reimbursementsPaise) },
                  { key: 'loan', label: 'Loan Rec.', render: (e) => formatPaise(e.loanRecoveryPaise) },
                  { key: 'ded', label: 'Total Ded.', render: (e) => formatPaise(e.totalDeductionsPaise) },
                  { key: 'net', label: 'Net Pay', render: (e) => <strong className="text-emerald-600">{formatPaise(e.netPayPaise)}</strong> },
                ]}
              />
            </div>
          )}
        </div>
      )}

      {tab === 'salaries' && canReadOrg && (
        <DataTable
          data={salaries || []}
          columns={[
            { key: 'emp', label: 'Employee', render: (s) => `${s.employeeId?.fullName} (${s.employeeId?.employeeCode})` },
            { key: 'structure', label: 'Structure', render: (s) => s.salaryStructureId?.name || 'Custom' },
            { key: 'ctc', label: 'Monthly CTC', render: (s) => formatPaise(s.monthlyCtcPaise) },
            { key: 'components', label: 'Earnings Breakdown', render: (s) => (s.earnings || []).map((e) => `${e.code}: ${formatPaise(e.amountPaise)}`).join(' • ') },
          ]}
        />
      )}

      {tab === 'payslips' && (
        <DataTable
          data={payslips || []}
          columns={[
            { key: 'payslipNumber', label: 'Payslip #' },
            { key: 'emp', label: 'Employee', render: (p) => p.employeeId?.fullName || p.snapshot?.employee?.fullName },
            { key: 'periodLabel', label: 'Period' },
            { key: 'gross', label: 'Gross', render: (p) => formatPaise(p.snapshot?.grossEarningsPaise) },
            { key: 'net', label: 'Net Pay', render: (p) => formatPaise(p.snapshot?.netPayPaise) },
            {
              key: 'pdf',
              label: 'Download',
              render: (p) => (
                <button type="button" onClick={() => downloadPayslip(p)} className="btn-secondary px-2.5 py-1 text-xs">
                  <Download className="h-3.5 w-3.5" /> PDF
                </button>
              ),
            },
          ]}
        />
      )}

      <Modal open={runModal} onClose={() => setRunModal(false)} title="Initialize Monthly Payroll Run" size="sm">
        <form onSubmit={(e) => { e.preventDefault(); createRunMutation.mutate(runForm); }} className="space-y-4">
          <div className="grid gap-4 grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Month</label>
              <input type="number" min={1} max={12} className="input-field" value={runForm.month} onChange={(e) => setRunForm({ ...runForm, month: Number(e.target.value) })} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Year</label>
              <input type="number" min={2020} max={2100} className="input-field" value={runForm.year} onChange={(e) => setRunForm({ ...runForm, year: Number(e.target.value) })} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRunModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create Run</button>
          </div>
        </form>
      </Modal>

      <Modal open={salaryModal} onClose={() => setSalaryModal(false)} title="Assign Employee Salary">
        <form onSubmit={(e) => { e.preventDefault(); assignSalaryMutation.mutate(salForm); }} className="space-y-4">
          <select required className="input-field" value={salForm.employeeId} onChange={(e) => setSalForm({ ...salForm, employeeId: e.target.value })}>
            <option value="">Select Employee</option>
            {(employees || []).map((e) => <option key={e._id} value={e._id}>{e.fullName} ({e.employeeCode})</option>)}
          </select>
          <select required className="input-field" value={salForm.salaryStructureId} onChange={(e) => setSalForm({ ...salForm, salaryStructureId: e.target.value })}>
            <option value="">Select Salary Structure</option>
            {(structures || []).map((s) => <option key={s._id} value={s._id}>{s.name} ({s.code})</option>)}
          </select>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Monthly CTC (INR)</label>
              <input type="number" required className="input-field" value={salForm.monthlyCtcRupees} onChange={(e) => setSalForm({ ...salForm, monthlyCtcRupees: Number(e.target.value) })} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Effective From</label>
              <input type="date" required className="input-field" value={salForm.effectiveFrom} onChange={(e) => setSalForm({ ...salForm, effectiveFrom: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setSalaryModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Assign Salary</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(lockConfirmId)}
        onClose={() => setLockConfirmId(null)}
        onConfirm={() => runActionMutation.mutate({ id: lockConfirmId, action: 'lock' })}
        title="Lock Payroll Run"
        message="Locking this payroll prevents any future edits or recalculations. Proceed?"
        confirmLabel="Lock Payroll"
        danger
      />
    </div>
  );
}
