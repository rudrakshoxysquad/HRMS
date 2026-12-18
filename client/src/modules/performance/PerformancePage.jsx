import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Star } from 'lucide-react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { DataTable, Modal, PageHeader, StatusBadge } from '../../components/ui/index.js';
import { formatDate } from '../../utils/formatters.js';

export function PerformancePage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canManage = hasPermission('performance.manage');

  const [cycleModal, setCycleModal] = useState(false);
  const [reviewModal, setReviewModal] = useState(null);
  const [cycleForm, setCycleForm] = useState({ name: '', startDate: '', endDate: '', ratingScaleMax: 5 });
  const [assessForm, setAssessForm] = useState({ summary: '', rating: 4, promotionRecommended: false });

  const { data: cycles } = useQuery({
    queryKey: ['perf-cycles'],
    queryFn: async () => (await api.get('/performance/cycles')).data.data,
  });

  const { data: reviews, isLoading } = useQuery({
    queryKey: ['perf-reviews'],
    queryFn: async () => (await api.get('/performance/reviews')).data.data,
  });

  const createCycleMutation = useMutation({
    mutationFn: (payload) => api.post('/performance/cycles', payload),
    onSuccess: () => {
      toast.success('Performance cycle created');
      setCycleModal(false);
      queryClient.invalidateQueries({ queryKey: ['perf-cycles'] });
    },
  });

  const submitAssessmentMutation = useMutation({
    mutationFn: ({ id, payload }) => api.put(`/performance/reviews/${id}`, payload),
    onSuccess: () => {
      toast.success('Assessment saved');
      setReviewModal(null);
      queryClient.invalidateQueries({ queryKey: ['perf-reviews'] });
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Performance Management"
        subtitle="Manage review cycles, KPI/OKR goals, self-assessments, and manager evaluations"
        breadcrumbs={['Home', 'Performance']}
        actions={
          canManage && (
            <button type="button" onClick={() => setCycleModal(true)} className="btn-primary">
              <Plus className="h-4 w-4" /> New Review Cycle
            </button>
          )
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        {(cycles || []).map((c) => (
          <div key={c._id} className="card-surface p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{c.name}</h3>
              <StatusBadge status={c.status} />
            </div>
            <p className="mt-1 text-xs text-slate-500">{formatDate(c.startDate)} → {formatDate(c.endDate)}</p>
          </div>
        ))}
      </div>

      <DataTable
        loading={isLoading}
        data={reviews || []}
        columns={[
          { key: 'emp', label: 'Employee', render: (r) => r.employeeId?.fullName || '—' },
          { key: 'cycle', label: 'Cycle', render: (r) => r.cycleId?.name || '—' },
          { key: 'goals', label: 'Goals', render: (r) => `${r.goals?.length || 0} KPI/OKRs` },
          { key: 'finalRating', label: 'Final Rating', render: (r) => (r.finalRating ? `${r.finalRating} / ${r.cycleId?.ratingScaleMax || 5}` : 'Pending') },
          { key: 'status', label: 'Stage', render: (r) => <StatusBadge status={r.status} /> },
          {
            key: 'action',
            label: 'Action',
            render: (r) => (
              <button type="button" onClick={() => setReviewModal(r)} className="btn-secondary px-2.5 py-1 text-xs">
                <Star className="h-3.5 w-3.5" /> {canManage ? 'Evaluate' : 'Self-Review'}
              </button>
            ),
          },
        ]}
      />

      <Modal open={cycleModal} onClose={() => setCycleModal(false)} title="Create Performance Cycle">
        <form onSubmit={(e) => { e.preventDefault(); createCycleMutation.mutate(cycleForm); }} className="space-y-4">
          <input required placeholder="Cycle Name (e.g. FY 2026-27 Annual)" className="input-field" value={cycleForm.name} onChange={(e) => setCycleForm({ ...cycleForm, name: e.target.value })} />
          <div className="grid gap-4 sm:grid-cols-2">
            <input type="date" required className="input-field" value={cycleForm.startDate} onChange={(e) => setCycleForm({ ...cycleForm, startDate: e.target.value })} />
            <input type="date" required className="input-field" value={cycleForm.endDate} onChange={(e) => setCycleForm({ ...cycleForm, endDate: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCycleModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create Cycle</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(reviewModal)} onClose={() => setReviewModal(null)} title={`Performance Review: ${reviewModal?.employeeId?.fullName}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const payload = canManage
              ? { managerAssessment: { summary: assessForm.summary, rating: Number(assessForm.rating), promotionRecommended: assessForm.promotionRecommended } }
              : { selfAssessment: { summary: assessForm.summary, rating: Number(assessForm.rating) } };
            submitAssessmentMutation.mutate({ id: reviewModal._id, payload });
          }}
          className="space-y-4"
        >
          <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
            <p className="font-semibold">Assigned Goals:</p>
            {(reviewModal?.goals || []).map((g, i) => (
              <p key={i}>• {g.title} ({g.type}, {g.weightPercent}%): {g.target}</p>
            ))}
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Rating (1 - 5)</label>
            <input type="number" min={1} max={5} step="0.5" className="input-field" value={assessForm.rating} onChange={(e) => setAssessForm({ ...assessForm, rating: e.target.value })} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Assessment Summary</label>
            <textarea required rows={3} className="input-field" value={assessForm.summary} onChange={(e) => setAssessForm({ ...assessForm, summary: e.target.value })} />
          </div>
          {canManage && (
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={assessForm.promotionRecommended} onChange={(e) => setAssessForm({ ...assessForm, promotionRecommended: e.target.checked })} />
              Recommend for Promotion
            </label>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReviewModal(null)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Submit Assessment</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
