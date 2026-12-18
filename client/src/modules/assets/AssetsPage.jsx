import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, RotateCcw, UserCheck, Wrench } from 'lucide-react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { DataTable, Modal, PageHeader, StatusBadge } from '../../components/ui/index.js';
import { formatPaise } from '../../utils/formatters.js';

export function AssetsPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canManage = hasPermission('assets.manage');

  const [createModal, setCreateModal] = useState(false);
  const [assignModal, setAssignModal] = useState(null);
  const [maintModal, setMaintModal] = useState(null);

  const [form, setForm] = useState({ name: '', assetCode: '', category: 'laptop', serialNumber: '', purchaseValueRupees: 0 });
  const [assignEmpId, setAssignEmpId] = useState('');
  const [maintIssue, setMaintIssue] = useState('');

  const { data: assets, isLoading } = useQuery({
    queryKey: ['assets'],
    queryFn: async () => (await api.get('/assets')).data.data,
  });

  const { data: employees } = useQuery({
    queryKey: ['employees-lookup'],
    queryFn: async () => (await api.get('/employees?limit=100')).data.data,
    enabled: canManage,
  });

  const createMutation = useMutation({
    mutationFn: (payload) => api.post('/assets', payload),
    onSuccess: () => {
      toast.success('Asset added to inventory');
      setCreateModal(false);
      queryClient.invalidateQueries({ queryKey: ['assets'] });
    },
  });

  const assignMutation = useMutation({
    mutationFn: ({ id, employeeId }) => api.post(`/assets/${id}/assign`, { employeeId }),
    onSuccess: () => {
      toast.success('Asset assigned');
      setAssignModal(null);
      queryClient.invalidateQueries({ queryKey: ['assets'] });
    },
  });

  const returnMutation = useMutation({
    mutationFn: (id) => api.post(`/assets/${id}/return`, { condition: 'good' }),
    onSuccess: () => {
      toast.success('Asset returned to inventory');
      queryClient.invalidateQueries({ queryKey: ['assets'] });
    },
  });

  const maintMutation = useMutation({
    mutationFn: ({ id, issue }) => api.post(`/assets/${id}/maintenance`, { issue, resolved: false }),
    onSuccess: () => {
      toast.success('Maintenance logged');
      setMaintModal(null);
      setMaintIssue('');
      queryClient.invalidateQueries({ queryKey: ['assets'] });
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Asset Management"
        subtitle="Track company laptops, mobiles, serial numbers, employee allocations, returns, and maintenance"
        breadcrumbs={['Home', 'Assets']}
        actions={
          canManage && (
            <button type="button" onClick={() => setCreateModal(true)} className="btn-primary">
              <Plus className="h-4 w-4" /> Add Asset
            </button>
          )
        }
      />

      <DataTable
        loading={isLoading}
        data={assets || []}
        columns={[
          { key: 'assetCode', label: 'Asset ID' },
          { key: 'name', label: 'Device / Asset' },
          { key: 'category', label: 'Category', render: (r) => <span className="capitalize">{r.category}</span> },
          { key: 'serialNumber', label: 'Serial #' },
          { key: 'val', label: 'Value', render: (r) => formatPaise(r.purchaseValuePaise) },
          { key: 'assignedTo', label: 'Assigned To', render: (r) => r.assignedToEmployeeId?.fullName || 'Unassigned' },
          { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status === 'available' ? 'active' : r.status} /> },
          ...(canManage
            ? [
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (r) => (
                    <div className="flex gap-1.5">
                      {r.status === 'available' && (
                        <button type="button" onClick={() => setAssignModal(r)} className="btn-secondary px-2 py-1 text-xs">
                          <UserCheck className="h-3 w-3" /> Assign
                        </button>
                      )}
                      {r.status === 'assigned' && (
                        <button type="button" onClick={() => returnMutation.mutate(r._id)} className="btn-secondary px-2 py-1 text-xs">
                          <RotateCcw className="h-3 w-3" /> Return
                        </button>
                      )}
                      <button type="button" onClick={() => setMaintModal(r)} className="btn-secondary px-2 py-1 text-xs" title="Log Maintenance">
                        <Wrench className="h-3 w-3" />
                      </button>
                    </div>
                  ),
                },
              ]
            : []),
        ]}
      />

      <Modal open={createModal} onClose={() => setCreateModal(false)} title="Register Company Asset">
        <form onSubmit={(e) => { e.preventDefault(); createMutation.mutate(form); }} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <input required placeholder="Asset Name" className="input-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input placeholder="Asset Code (auto if blank)" className="input-field" value={form.assetCode} onChange={(e) => setForm({ ...form, assetCode: e.target.value })} />
            <select className="input-field" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              <option value="laptop">Laptop</option>
              <option value="desktop">Desktop</option>
              <option value="mobile">Mobile</option>
              <option value="monitor">Monitor</option>
              <option value="accessory">Accessory</option>
            </select>
            <input placeholder="Serial Number" className="input-field" value={form.serialNumber} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} />
            <input type="number" placeholder="Purchase Value (INR)" className="input-field" value={form.purchaseValueRupees} onChange={(e) => setForm({ ...form, purchaseValueRupees: Number(e.target.value) })} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Save Asset</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(assignModal)} onClose={() => setAssignModal(null)} title={`Assign ${assignModal?.name}`} size="sm">
        <form onSubmit={(e) => { e.preventDefault(); assignMutation.mutate({ id: assignModal._id, employeeId: assignEmpId }); }} className="space-y-4">
          <select required className="input-field" value={assignEmpId} onChange={(e) => setAssignEmpId(e.target.value)}>
            <option value="">Select Employee</option>
            {(employees || []).map((e) => <option key={e._id} value={e._id}>{e.fullName} ({e.employeeCode})</option>)}
          </select>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAssignModal(null)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Assign</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(maintModal)} onClose={() => setMaintModal(null)} title={`Log Maintenance: ${maintModal?.name}`} size="sm">
        <form onSubmit={(e) => { e.preventDefault(); maintMutation.mutate({ id: maintModal._id, issue: maintIssue }); }} className="space-y-4">
          <textarea required rows={3} placeholder="Describe hardware/software issue" className="input-field" value={maintIssue} onChange={(e) => setMaintIssue(e.target.value)} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setMaintModal(null)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Log Issue</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
