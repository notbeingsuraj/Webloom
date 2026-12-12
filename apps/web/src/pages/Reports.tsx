import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileText, Plus, Trash2 } from 'lucide-react';
import api from '../services/api';
import Button from '../components/ui/Button';
import usePageMetadata from '../hooks/usePageMetadata';

const REPORT_TYPES = [
  { type: 'overview', label: 'Intelligence overview' },
  { type: 'market', label: 'Market' },
  { type: 'trends', label: 'Trends' },
  { type: 'opportunities', label: 'Growth opportunities' },
  { type: 'sentiment', label: 'Sentiment' },
  { type: 'competitors', label: 'Competitors' },
  { type: 'business-audits', label: 'Business Audits' }
];

export default function Reports() {
  usePageMetadata({ title: 'Webloom | Reports', description: 'Generate and export locally stored business intelligence reports.', noindex: true });
  const queryClient = useQueryClient();
  const reports = useQuery({ queryKey: ['local-reports'], queryFn: () => api.get('/reports') as Promise<any[]> });
  const create = useMutation({
    mutationFn: (type: string) => api.post('/reports', { type }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['local-reports'] })
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/reports/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['local-reports'] })
  });

  return <div className="space-y-6">
    <header className="wl-card flex flex-col gap-4 p-6 md:flex-row md:items-end md:justify-between">
      <div><p className="wl-eyebrow">Saved locally</p><h1 className="mt-2 text-3xl font-semibold tracking-[-0.06em] text-foreground">Intelligence reports</h1><p className="mt-2 text-sm text-muted-foreground">Generate evidence-based business, market, customer and risk reports from your saved research. Exports are stored on this computer.</p></div>
      <div className="flex flex-wrap gap-2">{REPORT_TYPES.map((item) => <Button key={item.type} size="sm" variant="secondary" disabled={create.isPending} onClick={() => create.mutate(item.type)} leadingIcon={<Plus className="h-3.5 w-3.5" />}>{item.label}</Button>)}</div>
    </header>
    <section className="wl-card overflow-hidden">
      <div className="flex items-center justify-between border-b border-border px-5 py-4"><div><p className="wl-eyebrow">Report library</p><h2 className="mt-1 text-lg font-semibold text-foreground">{reports.data?.length || 0} saved reports</h2></div><FileText className="h-5 w-5 text-muted-foreground" /></div>
      {reports.isLoading ? <p className="p-8 text-center text-sm text-muted-foreground">Loading local reports…</p> : (reports.data || []).length ? <div className="divide-y divide-border">
        {(reports.data || []).map((report: any) => <div key={report.reportId} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="min-w-0"><p className="truncate text-sm font-semibold text-foreground">{report.title}</p><p className="mt-1 text-xs text-muted-foreground">{report.type} · {new Date(report.generatedAt).toLocaleString()}</p></div>
          <div className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => window.open(`/api/reports/${report.reportId}/export?format=json`, '_blank')} leadingIcon={<Download className="h-3.5 w-3.5" />}>Export JSON</Button><Button size="sm" variant="ghost" onClick={() => remove.mutate(report.reportId)} disabled={remove.isPending} leadingIcon={<Trash2 className="h-3.5 w-3.5" />}>Delete</Button></div>
        </div>)}
      </div> : <div className="p-12 text-center"><FileText className="mx-auto h-12 w-12 text-muted-foreground/50" /><p className="mt-4 font-medium text-foreground">No reports saved yet</p><p className="mt-1 text-sm text-muted-foreground">Choose a report type above to generate one from your current local research.</p></div>}
    </section>
    {create.isError && <p className="text-sm text-destructive">Report generation failed. Check the API and local storage permissions.</p>}
  </div>;
}
