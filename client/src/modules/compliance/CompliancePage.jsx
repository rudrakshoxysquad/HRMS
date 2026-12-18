import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Plus, Scale } from 'lucide-react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { DataTable, Modal, PageHeader, StatusBadge } from '../../components/ui/index.js';
import { formatDate, formatPaise } from '../../utils/formatters.js';

export function CompliancePage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canManage = hasPermission('compliance.manage');

  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [ruleModal, setRuleModal] = useState(false);
  const [form, setForm] = useState({
    ruleType: 'EPF',
    name: '',
    financialYear: `${now.getFullYear()}-${now.getFullYear() + 1}`,
    state: 'ALL',
    effectiveFrom: `${now.getFullYear()}-04-01`,
    employeeRatePercent: 12,
    employerRatePercent: 12,
    wageCeilingRupees: 15000,
    fixedSlabRupees: 0,
  });

  const { data: rules, isLoading } = useQuery({
    queryKey: ['statutory-rules'],
    queryFn: async () => (await api.get('/compliance/rules')).data.data,
  });

  const { data: summary } = useQuery({
    queryKey: ['compliance-summary', month, year],
    queryFn: async () => (await api.get(`/compliance/summary?month=${month}&year=${year}`)).data.data,
  });

  const createMutation = useMutation({
    mutationFn: (payload) => api.post('/compliance/rules', payload),
    onSuccess: () => {
      toast.success('Statutory rule configured');
      setRuleModal(false);
      queryClient.invalidateQueries({ queryKey: ['statutory-rules'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed'),
  });

  const toggleRuleMutation = useMutation({
    mutationFn: ({ id, isEnabled }) => api.put(`/compliance/rules/${id}`, { isEnabled, changeSummary: 'Toggled rule status' }),
    onSuccess: () => {
      toast.success('Rule status updated');
      queryClient.invalidateQueries({ queryKey: ['statutory-rules'] });
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    const config = {
      employeeRatePercent: Number(form.employeeRatePercent) || 0,
      employerRatePercent: Number(form.employerRatePercent) || 0,
      wageCeilingPaise: Math.round((Number(form.wageCeilingRupees) || 0) * 100),
    };
    if (form.ruleType === 'PT' || form.ruleType === 'LWF') {
      config.slabs = [
        { minPaise: 0, maxPaise: null, fixedAmountPaise: Math.round((Number(form.fixedSlabRupees) || 0) * 100) },
      ];
    }
    createMutation.mutate({
      ruleType: form.ruleType,
      name: form.name,
      financialYear: form.financialYear,
      state: form.state,
      effectiveFrom: form.effectiveFrom,
      isEnabled: true,
      config,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Statutory Compliance (India Payroll Rules)"
        subtitle="Configure effective-dated, state-specific EPF, ESI, PT, TDS, LWF, Gratuity & Bonus rules"
        breadcrumbs={['Home', 'Compliance']}
        actions={
          canManage && (
            <button type="button" onClick={() => setRuleModal(true)} className="btn-primary">
              <Plus className="h-4 w-4" /> Add Statutory Rule
            </button>
          )
        }
      />

      <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        <p>
          <strong>Compliance Notice:</strong> All statutory rates, wage ceilings, and state slabs are organization-configured and effective-dated. Validate all rules with qualified payroll or legal professionals before live statutory filings.
        </p>
      </div>

      <DataTable
        loading={isLoading}
        data={rules || []}
        columns={[
          { key: 'ruleType', label: 'Type', render: (r) => <span className="font-mono text-xs font-bold">{r.ruleType}</span> },
          { key: 'name', label: 'Rule Name' },
          { key: 'financialYear', label: 'FY' },
          { key: 'state', label: 'State' },
          { key: 'effectiveFrom', label: 'Effective From', render: (r) => formatDate(r.effectiveFrom) },
          {
            key: 'rates',
            label: 'Rates / Slabs',
            render: (r) =>
              r.config?.slabs?.length
                ? `${r.config.slabs.length} slab(s)`
                : `Emp ${r.config?.employeeRatePercent ?? 0}% / Er ${r.config?.employerRatePercent ?? 0}%`,
          },
          { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.isEnabled ? 'active' : 'inactive'} label={r.isEnabled ? 'Enabled' : 'Disabled'} /> },
          ...(canManage
            ? [
                {
                  key: 'toggle',
                  label: 'Action',
                  render: (r) => (
                    <button
                      type="button"
                      onClick={() => toggleRuleMutation.mutate({ id: r._id, isEnabled: !r.isEnabled })}
                      className="btn-secondary px-2.5 py-1 text-xs"
                    >
                      {r.isEnabled ? 'Disable' : 'Enable'}
                    </button>
                  ),
                },
              ]
            : []),
        ]}
      />

      <div className="card-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-brand-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Monthly Statutory Contribution Summary</h3>
          </div>
          <div className="flex items-center gap-2">
            <input type="number" min={1} max={12} value={month} onChange={(e) => setMonth(Number(e.target.value))} className="input-field w-20 text-xs" />
            <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} className="input-field w-24 text-xs" />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          {Object.entries(summary?.totalsByCode || {}).length === 0 ? (
            <p className="col-span-4 text-xs text-slate-500">No statutory deductions calculated for this period yet.</p>
          ) : (
            Object.entries(summary.totalsByCode).map(([code, paise]) => (
              <div key={code} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-500">{code}</p>
                <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">{formatPaise(paise)}</p>
              </div>
            ))
          )}
        </div>
      </div>

      <Modal open={ruleModal} onClose={() => setRuleModal(false)} title="Configure Statutory Compliance Rule">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <select className="input-field" value={form.ruleType} onChange={(e) => setForm({ ...form, ruleType: e.target.value })}>
              {['EPF', 'ESI', 'PT', 'TDS', 'LWF', 'GRATUITY', 'BONUS', 'MIN_WAGES'].map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <input required placeholder="Rule Name" className="input-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input required placeholder="Financial Year (e.g. 2026-2027)" className="input-field" value={form.financialYear} onChange={(e) => setForm({ ...form, financialYear: e.target.value })} />
            <input required placeholder="State (or ALL)" className="input-field" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} />
            <input type="date" required className="input-field" value={form.effectiveFrom} onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })} />
            <input type="number" step="0.01" placeholder="Wage Ceiling (INR)" className="input-field" value={form.wageCeilingRupees} onChange={(e) => setForm({ ...form, wageCeilingRupees: e.target.value })} />
            <input type="number" step="0.01" placeholder="Employee Rate %" className="input-field" value={form.employeeRatePercent} onChange={(e) => setForm({ ...form, employeeRatePercent: e.target.value })} />
            <input type="number" step="0.01" placeholder="Employer Rate %" className="input-field" value={form.employerRatePercent} onChange={(e) => setForm({ ...form, employerRatePercent: e.target.value })} />
          </div>
          {(form.ruleType === 'PT' || form.ruleType === 'LWF') && (
            <input type="number" placeholder="Fixed Monthly Tax / Contribution (INR)" className="input-field" value={form.fixedSlabRupees} onChange={(e) => setForm({ ...form, fixedSlabRupees: e.target.value })} />
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRuleModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Save Statutory Rule</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
