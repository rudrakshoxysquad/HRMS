import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckSquare, Download, Plus } from 'lucide-react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { DataTable, Modal, PageHeader, StatCard, StatusBadge } from '../../components/ui/index.js';

export function OnboardingPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canManage = hasPermission('onboarding.manage');

  const [taskModal, setTaskModal] = useState(false);
  const [form, setForm] = useState({ employeeId: '', title: '', category: 'document_collection', description: '' });

  const { data: summary } = useQuery({
    queryKey: ['onboarding-summary'],
    queryFn: async () => (await api.get('/onboarding/summary')).data.data,
  });

  const { data: tasks, isLoading } = useQuery({
    queryKey: ['onboarding-tasks'],
    queryFn: async () => (await api.get('/onboarding/tasks')).data.data,
  });

  const { data: employees } = useQuery({
    queryKey: ['employees-lookup'],
    queryFn: async () => (await api.get('/employees?limit=100')).data.data,
    enabled: canManage,
  });

  const createTaskMutation = useMutation({
    mutationFn: (payload) => api.post('/onboarding/tasks', payload),
    onSuccess: () => {
      toast.success('Onboarding task added');
      setTaskModal(false);
      queryClient.invalidateQueries({ queryKey: ['onboarding-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['onboarding-summary'] });
    },
  });

  const completeTaskMutation = useMutation({
    mutationFn: ({ id, status }) => api.patch(`/onboarding/tasks/${id}`, { status }),
    onSuccess: () => {
      toast.success('Onboarding task updated');
      queryClient.invalidateQueries({ queryKey: ['onboarding-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['onboarding-summary'] });
    },
  });

  const downloadLetter = async (employeeId, type) => {
    const res = await api.get(`/onboarding/letters/${employeeId}/${type}`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${type}-letter.pdf`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Onboarding"
        subtitle="Track joining checklists, document verification, and offer/appointment letters"
        breadcrumbs={['Home', 'Onboarding']}
        actions={
          canManage && (
            <button type="button" onClick={() => setTaskModal(true)} className="btn-primary">
              <Plus className="h-4 w-4" /> Add Onboarding Task
            </button>
          )
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Active Joiners" value={summary?.onboardingCount ?? 0} icon={CheckSquare} accent="brand" />
        <StatCard title="Total Tasks" value={summary?.totalTasks ?? 0} icon={CheckSquare} accent="sky" />
        <StatCard title="Completed Tasks" value={summary?.completedTasks ?? 0} icon={CheckSquare} accent="emerald" />
      </div>

      {summary?.progressByEmployee?.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {summary.progressByEmployee.map((p) => (
            <div key={p.employee._id} className="card-surface p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{p.employee.fullName}</p>
                  <p className="text-xs text-slate-500">{p.employee.employeeCode}</p>
                </div>
                <span className="text-xs font-bold text-brand-600">{p.progressPercent}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div className="h-full bg-brand-600 transition-all" style={{ width: `${p.progressPercent}%` }} />
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => downloadLetter(p.employee._id, 'offer')} className="btn-secondary px-2 py-1 text-xs">
                  <Download className="h-3 w-3" /> Offer Letter
                </button>
                <button type="button" onClick={() => downloadLetter(p.employee._id, 'appointment')} className="btn-secondary px-2 py-1 text-xs">
                  <Download className="h-3 w-3" /> Appointment
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <DataTable
        loading={isLoading}
        data={tasks || []}
        columns={[
          { key: 'emp', label: 'Employee', render: (r) => r.employeeId?.fullName || '—' },
          { key: 'title', label: 'Checklist Task' },
          { key: 'category', label: 'Category', render: (r) => r.category.replace(/_/g, ' ') },
          { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
          ...(canManage
            ? [
                {
                  key: 'action',
                  label: 'Action',
                  render: (r) =>
                    r.status !== 'completed' ? (
                      <button type="button" onClick={() => completeTaskMutation.mutate({ id: r._id, status: 'completed' })} className="btn-primary px-2.5 py-1 text-xs">
                        Mark Complete
                      </button>
                    ) : (
                      'Done'
                    ),
                },
              ]
            : []),
        ]}
      />

      <Modal open={taskModal} onClose={() => setTaskModal(false)} title="Assign Onboarding Task">
        <form onSubmit={(e) => { e.preventDefault(); createTaskMutation.mutate(form); }} className="space-y-4">
          <select required className="input-field" value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })}>
            <option value="">Select Employee</option>
            {(employees || []).map((e) => <option key={e._id} value={e._id}>{e.fullName} ({e.employeeCode})</option>)}
          </select>
          <input required placeholder="Task Title" className="input-field" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <select className="input-field" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            <option value="document_collection">Document Collection</option>
            <option value="identity_verification">Identity Verification</option>
            <option value="it_setup">IT Setup</option>
            <option value="policy_ack">Policy Acknowledgement</option>
            <option value="orientation">Orientation</option>
          </select>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setTaskModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create Task</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
