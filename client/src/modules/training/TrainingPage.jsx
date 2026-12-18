import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { GraduationCap, Plus } from 'lucide-react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { DataTable, Modal, PageHeader, StatusBadge } from '../../components/ui/index.js';
import { formatDate } from '../../utils/formatters.js';

export function TrainingPage() {
  const { hasPermission, employee } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canManage = hasPermission('training.manage');

  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ title: '', category: 'Technical', trainerName: '', startDate: '', endDate: '', mode: 'online', maxParticipants: 30 });

  const { data: programs, isLoading } = useQuery({
    queryKey: ['training-programs'],
    queryFn: async () => (await api.get('/training')).data.data,
  });

  const createMutation = useMutation({
    mutationFn: (payload) => api.post('/training', payload),
    onSuccess: () => {
      toast.success('Training program created');
      setModal(false);
      queryClient.invalidateQueries({ queryKey: ['training-programs'] });
    },
  });

  const enrollMutation = useMutation({
    mutationFn: (id) => api.post(`/training/${id}/enroll`, {}),
    onSuccess: () => {
      toast.success('Enrolled successfully');
      queryClient.invalidateQueries({ queryKey: ['training-programs'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Enrollment failed'),
  });

  const completeMutation = useMutation({
    mutationFn: ({ programId, employeeId }) =>
      api.patch(`/training/${programId}/enrollments/${employeeId}`, {
        attendanceStatus: 'attended',
        completed: true,
        certificateIssued: true,
      }),
    onSuccess: () => {
      toast.success('Marked completed & certified');
      queryClient.invalidateQueries({ queryKey: ['training-programs'] });
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Training & Development"
        subtitle="Manage courses, enrollments, assessments, and skill certifications"
        breadcrumbs={['Home', 'Training']}
        actions={
          canManage && (
            <button type="button" onClick={() => setModal(true)} className="btn-primary">
              <Plus className="h-4 w-4" /> New Training Program
            </button>
          )
        }
      />

      <DataTable
        loading={isLoading}
        data={programs || []}
        columns={[
          { key: 'title', label: 'Course Title' },
          { key: 'category', label: 'Category' },
          { key: 'trainerName', label: 'Trainer' },
          { key: 'dates', label: 'Schedule', render: (r) => `${formatDate(r.startDate)} → ${formatDate(r.endDate)}` },
          { key: 'enrolled', label: 'Enrolled', render: (r) => `${r.enrollments?.length || 0} / ${r.maxParticipants}` },
          { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status === 'upcoming' ? 'pending' : r.status} /> },
          {
            key: 'action',
            label: 'Action',
            render: (r) => {
              const myEnrollment = employee && r.enrollments?.find((e) => (e.employeeId?._id || e.employeeId) === employee._id);
              return (
                <div className="flex gap-2">
                  {employee && !myEnrollment && (
                    <button type="button" onClick={() => enrollMutation.mutate(r._id)} className="btn-primary px-2.5 py-1 text-xs">
                      <GraduationCap className="h-3.5 w-3.5" /> Enroll
                    </button>
                  )}
                  {myEnrollment && !myEnrollment.completed && canManage && (
                    <button type="button" onClick={() => completeMutation.mutate({ programId: r._id, employeeId: employee._id })} className="btn-secondary px-2 py-1 text-xs">
                      Mark Certified
                    </button>
                  )}
                  {myEnrollment?.completed && <StatusBadge status="verified" label="Certified" />}
                </div>
              );
            },
          },
        ]}
      />

      <Modal open={modal} onClose={() => setModal(false)} title="Create Training Program">
        <form onSubmit={(e) => { e.preventDefault(); createMutation.mutate(form); }} className="space-y-4">
          <input required placeholder="Program Title" className="input-field" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <div className="grid gap-4 sm:grid-cols-2">
            <input placeholder="Category" className="input-field" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
            <input placeholder="Trainer Name" className="input-field" value={form.trainerName} onChange={(e) => setForm({ ...form, trainerName: e.target.value })} />
            <input type="date" required className="input-field" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            <input type="date" required className="input-field" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create Program</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
