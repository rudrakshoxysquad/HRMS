import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Printer } from 'lucide-react';
import api from '../../services/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { LoadingState, PageHeader } from '../../components/ui/index.js';

const REPORT_TYPES = [
  { key: 'hr', label: 'HR Workforce' },
  { key: 'attendance', label: 'Attendance' },
  { key: 'leave', label: 'Leave Utilization' },
  { key: 'payroll', label: 'Payroll Register' },
  { key: 'recruitment', label: 'Recruitment Pipeline' },
];

export function ReportsPage() {
  const toast = useToast();
  const now = new Date();
  const [type, setType] = useState('hr');
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());

  const { data: report, isLoading } = useQuery({
    queryKey: ['report-data', type, month, year],
    queryFn: async () => (await api.get(`/reports/${type}`, { params: { month, year } })).data.data,
  });

  const exportFile = async (format) => {
    try {
      const res = await api.get(`/reports/${type}/export`, {
        params: { month, year, format },
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${type}-report.${format}`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      toast.error(`Failed to export ${format.toUpperCase()}`);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Analytics"
        subtitle="Generate live database-backed HR, attendance, leave, payroll, and recruitment exports"
        breadcrumbs={['Home', 'Reports']}
        actions={
          <>
            <button type="button" onClick={() => exportFile('csv')} className="btn-secondary">
              <Download className="h-4 w-4" /> CSV
            </button>
            <button type="button" onClick={() => exportFile('xlsx')} className="btn-secondary">
              <Download className="h-4 w-4" /> Excel
            </button>
            <button type="button" onClick={() => exportFile('pdf')} className="btn-primary">
              <Download className="h-4 w-4" /> PDF
            </button>
            <button type="button" onClick={() => window.print()} className="btn-secondary">
              <Printer className="h-4 w-4" /> Print
            </button>
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3 card-surface p-4">
        <div className="flex flex-wrap gap-2">
          {REPORT_TYPES.map((rt) => (
            <button
              key={rt.key}
              type="button"
              onClick={() => setType(rt.key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                type === rt.key
                  ? 'bg-brand-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {rt.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <input type="number" min={1} max={12} value={month} onChange={(e) => setMonth(Number(e.target.value))} className="input-field w-20 text-xs" />
          <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} className="input-field w-24 text-xs" />
        </div>
      </div>

      <div className="card-surface overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{report?.title || 'Report'}</h3>
        </div>
        {isLoading ? (
          <LoadingState />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-slate-800">
              <thead className="bg-slate-50 dark:bg-slate-800/60">
                <tr>
                  {(report?.columns || []).map((col) => (
                    <th key={col} className="px-4 py-3 font-semibold uppercase tracking-wider text-slate-500">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(report?.rows || []).length === 0 ? (
                  <tr>
                    <td colSpan={(report?.columns || []).length || 1} className="px-4 py-8 text-center text-slate-500">
                      No records for selected criteria
                    </td>
                  </tr>
                ) : (
                  report.rows.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="whitespace-nowrap px-4 py-3 text-slate-700 dark:text-slate-300">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
