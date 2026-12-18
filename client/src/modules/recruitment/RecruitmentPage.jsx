import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Briefcase, Calendar, Plus, UserCheck, UserPlus } from 'lucide-react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { DataTable, Modal, PageHeader, StatCard, StatusBadge } from '../../components/ui/index.js';

const STAGES = ['Applied', 'Screening', 'Shortlisted', 'Interview', 'Selected', 'Offer Released', 'Hired'];

export function RecruitmentPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canManage = hasPermission('recruitment.manage');

  const [tab, setTab] = useState('candidates');
  const [jobModal, setJobModal] = useState(false);
  const [candModal, setCandModal] = useState(false);
  const [interviewModal, setInterviewModal] = useState(null);

  const [jobForm, setJobForm] = useState({ title: '', description: '', openings: 1, employmentType: 'full_time', requiredSkills: '' });
  const [candForm, setCandForm] = useState({ jobPostingId: '', fullName: '', email: '', phone: '', experienceYears: 2 });
  const [intForm, setIntForm] = useState({ roundName: 'Technical Round 1', scheduledAt: '', mode: 'video', meetingLinkOrLocation: '' });

  const { data: analytics } = useQuery({
    queryKey: ['recruitment-analytics'],
    queryFn: async () => (await api.get('/recruitment/analytics')).data.data,
  });
  const { data: jobsRes, isLoading: loadingJobs } = useQuery({
    queryKey: ['recruitment-jobs'],
    queryFn: async () => (await api.get('/recruitment/jobs')).data,
  });
  const { data: candsRes, isLoading: loadingCands } = useQuery({
    queryKey: ['recruitment-candidates'],
    queryFn: async () => (await api.get('/recruitment/candidates')).data,
  });

  const createJobMutation = useMutation({
    mutationFn: (payload) => api.post('/recruitment/jobs', payload),
    onSuccess: () => {
      toast.success('Job requisition created');
      setJobModal(false);
      queryClient.invalidateQueries({ queryKey: ['recruitment-jobs'] });
      queryClient.invalidateQueries({ queryKey: ['recruitment-analytics'] });
    },
  });

  const createCandMutation = useMutation({
    mutationFn: (payload) => api.post('/recruitment/candidates', payload),
    onSuccess: () => {
      toast.success('Candidate registered');
      setCandModal(false);
      queryClient.invalidateQueries({ queryKey: ['recruitment-candidates'] });
      queryClient.invalidateQueries({ queryKey: ['recruitment-analytics'] });
    },
  });

  const stageMutation = useMutation({
    mutationFn: ({ id, stage }) => api.patch(`/recruitment/candidates/${id}`, { stage }),
    onSuccess: () => {
      toast.success('Candidate stage updated');
      queryClient.invalidateQueries({ queryKey: ['recruitment-candidates'] });
      queryClient.invalidateQueries({ queryKey: ['recruitment-analytics'] });
    },
  });

  const hireMutation = useMutation({
    mutationFn: (id) => api.post(`/recruitment/candidates/${id}/hire`, {}),
    onSuccess: (res) => {
      toast.success(`Hired! Onboarding initiated (${res.data.data.employee.employeeCode})`);
      queryClient.invalidateQueries({ queryKey: ['recruitment-candidates'] });
      queryClient.invalidateQueries({ queryKey: ['recruitment-analytics'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Hire failed'),
  });

  const scheduleMutation = useMutation({
    mutationFn: (payload) => api.post('/recruitment/interviews', payload),
    onSuccess: () => {
      toast.success('Interview scheduled');
      setInterviewModal(null);
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Recruitment & Applicant Tracking"
        subtitle="Manage job requisitions, candidate pipeline stages, interviews, and hiring into onboarding"
        breadcrumbs={['Home', 'Recruitment']}
        actions={
          canManage && (
            <>
              <button type="button" onClick={() => setCandModal(true)} className="btn-secondary">
                <UserPlus className="h-4 w-4" /> Add Candidate
              </button>
              <button type="button" onClick={() => setJobModal(true)} className="btn-primary">
                <Plus className="h-4 w-4" /> New Job Requisition
              </button>
            </>
          )
        }
      />

      <div className="grid gap-4 sm:grid-cols-4">
        <StatCard title="Open Positions" value={analytics?.openPositions ?? 0} icon={Briefcase} accent="brand" />
        <StatCard title="Total Candidates" value={analytics?.totalCandidates ?? 0} icon={UserPlus} accent="sky" />
        <StatCard title="Hired" value={analytics?.hiredCount ?? 0} icon={UserCheck} accent="emerald" />
        <StatCard title="Selection Rate" value={`${analytics?.selectionRatePercent ?? 0}%`} icon={UserCheck} accent="amber" />
      </div>

      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800">
        <button type="button" onClick={() => setTab('candidates')} className={`border-b-2 px-4 py-2 text-xs font-semibold ${tab === 'candidates' ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'}`}>
          Candidate Pipeline
        </button>
        <button type="button" onClick={() => setTab('jobs')} className={`border-b-2 px-4 py-2 text-xs font-semibold ${tab === 'jobs' ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'}`}>
          Job Requisitions
        </button>
      </div>

      {tab === 'candidates' && (
        <DataTable
          loading={loadingCands}
          data={candsRes?.data || []}
          columns={[
            {
              key: 'fullName',
              label: 'Candidate',
              render: (r) => (
                <div>
                  <p className="font-medium text-slate-900 dark:text-white">{r.fullName}</p>
                  <p className="text-xs text-slate-500">{r.email}</p>
                </div>
              ),
            },
            { key: 'job', label: 'Position', render: (r) => r.jobPostingId?.title || '—' },
            { key: 'exp', label: 'Exp', render: (r) => `${r.experienceYears || 0} yrs` },
            {
              key: 'stage',
              label: 'Stage',
              render: (r) =>
                canManage && r.status !== 'hired' ? (
                  <select
                    value={r.stage}
                    onChange={(e) => stageMutation.mutate({ id: r._id, stage: e.target.value })}
                    className="input-field w-auto py-1 text-xs"
                  >
                    {STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                ) : (
                  <StatusBadge status={r.status === 'hired' ? 'hired' : 'pending'} label={r.stage} />
                ),
            },
            {
              key: 'actions',
              label: 'Actions',
              render: (r) =>
                canManage && r.status !== 'hired' ? (
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setInterviewModal(r)} className="btn-secondary px-2 py-1 text-xs">
                      <Calendar className="h-3 w-3" /> Interview
                    </button>
                    <button type="button" onClick={() => hireMutation.mutate(r._id)} className="btn-primary px-2 py-1 text-xs">
                      Hire & Onboard
                    </button>
                  </div>
                ) : (
                  <StatusBadge status={r.status} />
                ),
            },
          ]}
        />
      )}

      {tab === 'jobs' && (
        <DataTable
          loading={loadingJobs}
          data={jobsRes?.data || []}
          columns={[
            { key: 'requisitionCode', label: 'Code' },
            { key: 'title', label: 'Title' },
            { key: 'department', label: 'Department', render: (r) => r.departmentId?.name || '—' },
            { key: 'openings', label: 'Openings' },
            { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
          ]}
        />
      )}

      <Modal open={jobModal} onClose={() => setJobModal(false)} title="Create Job Requisition">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createJobMutation.mutate({
              ...jobForm,
              requiredSkills: jobForm.requiredSkills.split(',').map((s) => s.trim()).filter(Boolean),
            });
          }}
          className="space-y-4"
        >
          <input required placeholder="Position Title" className="input-field" value={jobForm.title} onChange={(e) => setJobForm({ ...jobForm, title: e.target.value })} />
          <div className="grid gap-4 sm:grid-cols-2">
            <input type="number" min={1} placeholder="Openings" className="input-field" value={jobForm.openings} onChange={(e) => setJobForm({ ...jobForm, openings: Number(e.target.value) })} />
            <select className="input-field" value={jobForm.employmentType} onChange={(e) => setJobForm({ ...jobForm, employmentType: e.target.value })}>
              <option value="full_time">Full Time</option>
              <option value="contract">Contract</option>
              <option value="intern">Intern</option>
            </select>
          </div>
          <input placeholder="Skills (comma-separated)" className="input-field" value={jobForm.requiredSkills} onChange={(e) => setJobForm({ ...jobForm, requiredSkills: e.target.value })} />
          <textarea required rows={3} placeholder="Job Description" className="input-field" value={jobForm.description} onChange={(e) => setJobForm({ ...jobForm, description: e.target.value })} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setJobModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Publish Job</button>
          </div>
        </form>
      </Modal>

      <Modal open={candModal} onClose={() => setCandModal(false)} title="Register Candidate">
        <form onSubmit={(e) => { e.preventDefault(); createCandMutation.mutate(candForm); }} className="space-y-4">
          <select required className="input-field" value={candForm.jobPostingId} onChange={(e) => setCandForm({ ...candForm, jobPostingId: e.target.value })}>
            <option value="">Select Job Requisition</option>
            {(jobsRes?.data || []).map((j) => <option key={j._id} value={j._id}>{j.title} ({j.requisitionCode})</option>)}
          </select>
          <input required placeholder="Full Name" className="input-field" value={candForm.fullName} onChange={(e) => setCandForm({ ...candForm, fullName: e.target.value })} />
          <div className="grid gap-4 sm:grid-cols-2">
            <input required type="email" placeholder="Email" className="input-field" value={candForm.email} onChange={(e) => setCandForm({ ...candForm, email: e.target.value })} />
            <input placeholder="Phone" className="input-field" value={candForm.phone} onChange={(e) => setCandForm({ ...candForm, phone: e.target.value })} />
          </div>
          <input type="number" placeholder="Years of Experience" className="input-field" value={candForm.experienceYears} onChange={(e) => setCandForm({ ...candForm, experienceYears: Number(e.target.value) })} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCandModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Add Candidate</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(interviewModal)} onClose={() => setInterviewModal(null)} title={`Schedule Interview: ${interviewModal?.fullName}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            scheduleMutation.mutate({
              candidateId: interviewModal._id,
              jobPostingId: interviewModal.jobPostingId?._id || interviewModal.jobPostingId,
              ...intForm,
            });
          }}
          className="space-y-4"
        >
          <input required placeholder="Round Name" className="input-field" value={intForm.roundName} onChange={(e) => setIntForm({ ...intForm, roundName: e.target.value })} />
          <input type="datetime-local" required className="input-field" value={intForm.scheduledAt} onChange={(e) => setIntForm({ ...intForm, scheduledAt: e.target.value })} />
          <input placeholder="Meeting Link / Room" className="input-field" value={intForm.meetingLinkOrLocation} onChange={(e) => setIntForm({ ...intForm, meetingLinkOrLocation: e.target.value })} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setInterviewModal(null)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Schedule</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
