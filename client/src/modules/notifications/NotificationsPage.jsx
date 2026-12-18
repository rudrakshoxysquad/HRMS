import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, Megaphone, Plus } from 'lucide-react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Modal, PageHeader, StatusBadge } from '../../components/ui/index.js';
import { formatDateTime } from '../../utils/formatters.js';

export function NotificationsPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canAnnounce = hasPermission('announcements.manage');

  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ title: '', content: '', priority: 'normal' });

  const { data: notifRes } = useQuery({
    queryKey: ['notifications-page'],
    queryFn: async () => (await api.get('/notifications?limit=50')).data,
  });

  const { data: announcements } = useQuery({
    queryKey: ['announcements'],
    queryFn: async () => (await api.get('/announcements')).data.data,
  });

  const { data: tickets } = useQuery({
    queryKey: ['helpdesk-all'],
    queryFn: async () => (await api.get('/helpdesk')).data.data,
  });

  const markReadMutation = useMutation({
    mutationFn: (id) => api.patch(`/notifications/${id}/read`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications-page'] });
      queryClient.invalidateQueries({ queryKey: ['notifications-header'] });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: () => api.patch('/notifications/read-all'),
    onSuccess: () => {
      toast.success('All notifications marked as read');
      queryClient.invalidateQueries({ queryKey: ['notifications-page'] });
      queryClient.invalidateQueries({ queryKey: ['notifications-header'] });
    },
  });

  const createAnnouncementMutation = useMutation({
    mutationFn: (payload) => api.post('/announcements', payload),
    onSuccess: () => {
      toast.success('Announcement published to organization');
      setModal(false);
      setForm({ title: '', content: '', priority: 'normal' });
      queryClient.invalidateQueries({ queryKey: ['announcements'] });
      queryClient.invalidateQueries({ queryKey: ['notifications-page'] });
    },
  });

  const resolveTicketMutation = useMutation({
    mutationFn: (id) => api.patch(`/helpdesk/${id}`, { status: 'resolved', comment: 'Resolved by HR/Admin' }),
    onSuccess: () => {
      toast.success('Ticket marked resolved');
      queryClient.invalidateQueries({ queryKey: ['helpdesk-all'] });
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications & Communication"
        subtitle="Manage alerts, organization-wide announcements, and employee helpdesk tickets"
        breadcrumbs={['Home', 'Notifications']}
        actions={
          <>
            <button type="button" onClick={() => markAllMutation.mutate()} className="btn-secondary">
              <CheckCheck className="h-4 w-4" /> Mark All Read
            </button>
            {canAnnounce && (
              <button type="button" onClick={() => setModal(true)} className="btn-primary">
                <Plus className="h-4 w-4" /> Publish Announcement
              </button>
            )}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card-surface p-5">
          <div className="mb-4 flex items-center gap-2">
            <Bell className="h-4 w-4 text-brand-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              My Notifications ({notifRes?.meta?.unreadCount ?? 0} unread)
            </h3>
          </div>
          <div className="space-y-2.5">
            {(notifRes?.data || []).length === 0 ? (
              <p className="text-xs text-slate-500">No notifications yet.</p>
            ) : (
              notifRes.data.map((n) => (
                <div
                  key={n._id}
                  className={`flex items-start justify-between gap-3 rounded-lg border p-3 text-xs ${
                    !n.isRead ? 'border-brand-200 bg-brand-50/40 dark:border-brand-900 dark:bg-brand-950/20' : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">{n.title}</p>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-300">{n.message}</p>
                    <p className="mt-1 text-[11px] text-slate-400">{formatDateTime(n.createdAt)}</p>
                  </div>
                  {!n.isRead && (
                    <button type="button" onClick={() => markReadMutation.mutate(n._id)} className="shrink-0 text-xs font-semibold text-brand-600 hover:underline">
                      Mark Read
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="space-y-6">
          <div className="card-surface p-5">
            <div className="mb-4 flex items-center gap-2">
              <Megaphone className="h-4 w-4 text-brand-600" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Announcements</h3>
            </div>
            <div className="space-y-3">
              {(announcements || []).map((a) => (
                <div key={a._id} className="rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-white">{a.title}</span>
                    <StatusBadge status={a.priority === 'urgent' ? 'rejected' : 'active'} label={a.priority} />
                  </div>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">{a.content}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="card-surface p-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">Helpdesk Queue</h3>
            <div className="space-y-2.5">
              {(tickets || []).map((t) => (
                <div key={t._id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">{t.subject}</p>
                    <p className="text-slate-500">{t.ticketNumber} • {t.employeeId?.fullName}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={t.status === 'resolved' ? 'completed' : 'pending'} label={t.status} />
                    {canAnnounce && t.status !== 'resolved' && (
                      <button type="button" onClick={() => resolveTicketMutation.mutate(t._id)} className="btn-secondary px-2 py-1 text-xs">
                        Resolve
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <Modal open={modal} onClose={() => setModal(false)} title="Publish Organization Announcement">
        <form onSubmit={(e) => { e.preventDefault(); createAnnouncementMutation.mutate(form); }} className="space-y-4">
          <input required placeholder="Title" className="input-field" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <select className="input-field" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
            <option value="normal">Normal</option>
            <option value="important">Important</option>
            <option value="urgent">Urgent</option>
          </select>
          <textarea required rows={4} placeholder="Announcement message..." className="input-field" value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Publish</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
