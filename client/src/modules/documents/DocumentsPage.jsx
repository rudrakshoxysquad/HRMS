import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle, Download, Upload, XCircle } from 'lucide-react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { DataTable, Modal, PageHeader, StatusBadge } from '../../components/ui/index.js';
import { formatDate } from '../../utils/formatters.js';

export function DocumentsPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canManage = hasPermission('documents.manage');

  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ title: '', scope: 'employee', category: 'identity', employeeId: '', expiryDate: '' });
  const [file, setFile] = useState(null);

  const { data: docs, isLoading } = useQuery({
    queryKey: ['documents'],
    queryFn: async () => (await api.get('/documents')).data.data,
  });

  const { data: employees } = useQuery({
    queryKey: ['employees-lookup'],
    queryFn: async () => (await api.get('/employees?limit=100')).data.data,
    enabled: canManage,
  });

  const uploadMutation = useMutation({
    mutationFn: (fd) => api.post('/documents', fd, { headers: { 'Content-Type': 'multipart/form-data' } }),
    onSuccess: () => {
      toast.success('Document uploaded securely');
      setModal(false);
      setFile(null);
      queryClient.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Upload failed'),
  });

  const verifyMutation = useMutation({
    mutationFn: ({ id, status }) => api.patch(`/documents/${id}/verify`, { status }),
    onSuccess: () => {
      toast.success('Document verification updated');
      queryClient.invalidateQueries({ queryKey: ['documents'] });
    },
  });

  const handleUpload = (e) => {
    e.preventDefault();
    if (!file) return toast.error('Select a file first');
    const fd = new FormData();
    fd.append('file', file);
    Object.entries(form).forEach(([k, v]) => {
      if (v) fd.append(k, v);
    });
    uploadMutation.mutate(fd);
  };

  const downloadDoc = async (doc) => {
    try {
      const res = await api.get(`/documents/${doc._id}/download`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.originalName;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      toast.error('Download failed');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Document Center"
        subtitle="Centralized private storage for employee identity, educational, employment, and company policy documents"
        breadcrumbs={['Home', 'Documents']}
        actions={
          <button type="button" onClick={() => setModal(true)} className="btn-primary">
            <Upload className="h-4 w-4" /> Upload Document
          </button>
        }
      />

      <DataTable
        loading={isLoading}
        data={docs || []}
        columns={[
          { key: 'title', label: 'Document Title' },
          { key: 'scope', label: 'Scope', render: (r) => <span className="capitalize">{r.scope}</span> },
          { key: 'emp', label: 'Owner', render: (r) => r.employeeId?.fullName || 'Company-Wide' },
          { key: 'category', label: 'Category', render: (r) => r.category.replace(/_/g, ' ') },
          { key: 'expiryDate', label: 'Expiry', render: (r) => formatDate(r.expiryDate) },
          { key: 'verificationStatus', label: 'Verification', render: (r) => <StatusBadge status={r.verificationStatus} /> },
          {
            key: 'actions',
            label: 'Actions',
            render: (r) => (
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => downloadDoc(r)} className="btn-secondary px-2 py-1 text-xs">
                  <Download className="h-3.5 w-3.5" /> Download
                </button>
                {canManage && r.verificationStatus === 'pending' && (
                  <>
                    <button type="button" onClick={() => verifyMutation.mutate({ id: r._id, status: 'verified' })} className="text-emerald-600" title="Verify">
                      <CheckCircle className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => verifyMutation.mutate({ id: r._id, status: 'rejected' })} className="text-rose-600" title="Reject">
                      <XCircle className="h-4 w-4" />
                    </button>
                  </>
                )}
              </div>
            ),
          },
        ]}
      />

      <Modal open={modal} onClose={() => setModal(false)} title="Upload Secure Document">
        <form onSubmit={handleUpload} className="space-y-4">
          <input required placeholder="Document Title" className="input-field" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <div className="grid gap-4 sm:grid-cols-2">
            <select className="input-field" value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })}>
              <option value="employee">Employee Document</option>
              {canManage && <option value="company">Company Document</option>}
            </select>
            <select className="input-field" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              <option value="identity">Identity Proof</option>
              <option value="educational">Educational</option>
              <option value="employment">Employment</option>
              <option value="offer_letter">Offer Letter</option>
              <option value="policy">HR Policy</option>
              <option value="other">Other</option>
            </select>
          </div>
          {canManage && form.scope === 'employee' && (
            <select className="input-field" value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })}>
              <option value="">Self (or select employee)</option>
              {(employees || []).map((e) => <option key={e._id} value={e._id}>{e.fullName} ({e.employeeCode})</option>)}
            </select>
          )}
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Expiry Date (Optional)</label>
            <input type="date" className="input-field" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} />
          </div>
          <input type="file" required onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-xs" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={uploadMutation.isPending} className="btn-primary">Upload</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
