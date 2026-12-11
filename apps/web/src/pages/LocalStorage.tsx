import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Database, Download, HardDrive, RefreshCw, ShieldCheck } from 'lucide-react';
import api from '../services/api';
import Button from '../components/ui/Button';
import usePageMetadata from '../hooks/usePageMetadata';

export default function LocalStorage() {
  usePageMetadata({ title: 'Webloom | Local Storage', description: 'Manage local Webloom research files and backups.', noindex: true });
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: ['local-storage-status'], queryFn: () => api.get('/storage/status') as Promise<any> });
  const backup = useMutation({ mutationFn: () => api.post('/storage/backup'), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['local-storage-status'] }) });
  const data = status.data;
  const formatBytes = (bytes = 0) => bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

  return <div className="space-y-6">
    <header className="wl-card p-6"><p className="wl-eyebrow">Private local persistence</p><h1 className="mt-2 text-3xl font-semibold tracking-[-0.06em] text-foreground">Local storage</h1><p className="mt-2 text-sm text-muted-foreground">Research records, historical snapshots, predictions and backups stay on this computer. No database server is used.</p></header>
    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {[['Storage used', formatBytes(data?.bytes), HardDrive], ['Saved businesses', data?.savedBusinesses ?? 0, Database], ['Files', data?.files ?? 0, Download], ['Backups', data?.backups ?? 0, ShieldCheck]].map(([label, value, Icon]: any) => <div key={label} className="wl-card p-5"><div className="flex items-center justify-between"><p className="text-sm text-muted-foreground">{label}</p><Icon className="h-4 w-4 text-primary" /></div><p className="mt-4 text-2xl font-semibold tabular-nums text-foreground">{status.isLoading ? '—' : value}</p></div>)}
    </section>
    <section className="wl-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="wl-eyebrow">Storage location</p><p className="mt-1 break-all font-mono text-sm text-foreground">{data?.root || 'Loading local data directory…'}</p></div><Button variant="secondary" size="sm" onClick={() => status.refetch()} leadingIcon={<RefreshCw className="h-4 w-4" />}>Refresh</Button></div>
      <div className="mt-6 flex flex-wrap gap-3"><Button disabled={backup.isPending} onClick={() => backup.mutate()} leadingIcon={<ShieldCheck className="h-4 w-4" />}>{backup.isPending ? 'Creating backup…' : 'Create local backup'}</Button><Button variant="secondary" onClick={() => window.open('/api/storage/export', '_blank')} leadingIcon={<Download className="h-4 w-4" />}>Export all research</Button></div>
      {backup.isSuccess && <p className="mt-3 text-sm text-verified">Backup created: {backup.data?.name || 'saved locally'}.</p>}
      {backup.isError && <p className="mt-3 text-sm text-destructive">Backup failed. Check local storage permissions.</p>}
      <p className="mt-5 text-xs leading-5 text-muted-foreground">The data directory is excluded from Git. Backups are local copies, not cloud backups. Copy them to a separate drive if you need off-device protection.</p>
    </section>
  </div>;
}
