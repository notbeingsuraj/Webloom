import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Building2, Search } from 'lucide-react';
import { leadService, type LeadListItem } from '../services/leadService';
import Button from '../components/ui/Button';

export default function LeadsList() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const limit = 20;
  const { data, isLoading } = useQuery({
    queryKey: ['business-portfolio', { page, limit, search }],
    queryFn: () => leadService.getLeads({ page, limit, search }),
  });
  const businesses = data?.data || [];
  const pagination = data?.pagination;

  if (isLoading && page === 1) return <div className="space-y-4">{[...Array(5)].map((_, i) => <div key={i} className="h-20 animate-pulse rounded-[20px] border border-border bg-card" />)}</div>;

  return <div className="space-y-6">
    <header className="wl-card p-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div><p className="wl-eyebrow">Research workspace</p><h1 className="mt-2 text-3xl font-semibold tracking-[-0.06em]">Business portfolio</h1><p className="mt-2 text-sm text-muted-foreground">{pagination?.total || 0} researched business profiles</p></div>
        <Link to="/leads/new"><Button variant="primary" leadingIcon={<Building2 className="h-4 w-4" />}>Run new audit</Button></Link>
      </div>
    </header>

    <section className="wl-card p-4">
      <div className="relative max-w-xl"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><input type="search" placeholder="Search business, category or location…" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} className="wl-input w-full pl-10" /></div>
    </section>

    <section className="wl-card overflow-hidden">
      <div className="hidden grid-cols-[1.5fr_1fr_1fr_0.7fr_0.8fr_0.8fr] gap-3 border-b border-border bg-secondary/50 px-5 py-3 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground md:grid"><span>Business</span><span>Category</span><span>Location</span><span>Rating</span><span>Reviews</span><span className="text-right">Researched</span></div>
      <div className="divide-y divide-border">
        {businesses.length ? businesses.map((business: LeadListItem) => <Link key={business._id} to={`/businesses/${business._id}/audit`} className="grid gap-3 px-5 py-4 transition-colors hover:bg-secondary/40 md:grid-cols-[1.5fr_1fr_1fr_0.7fr_0.8fr_0.8fr] md:items-center">
          <div className="flex min-w-0 items-center gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary"><Building2 className="h-4 w-4" /></span><span className="truncate text-sm font-semibold">{business.businessName || 'Unnamed business'}</span></div>
          <span className="text-sm text-muted-foreground">{business.businessCategory || 'Not classified'}</span>
          <span className="text-sm text-muted-foreground">{business.location?.city || business.location?.address || 'Unknown'}</span>
          <span className="text-sm tabular-nums">{business.businessData?.rating ?? '—'}<span className="text-xs text-muted-foreground"> / 5</span></span>
          <span className="text-sm tabular-nums">{business.businessData?.reviewCount ?? '—'}</span>
          <span className="flex items-center justify-between text-xs text-muted-foreground md:justify-end">{business.createdAt ? new Date(business.createdAt).toLocaleDateString() : '—'}<ArrowUpRight className="h-4 w-4" /></span>
        </Link>) : <div className="px-6 py-14 text-center"><p className="text-base font-semibold">No businesses found</p><p className="mt-2 text-sm text-muted-foreground">{search ? 'Try a different search term.' : 'Run your first business audit to begin building an intelligence portfolio.'}</p>{!search && <Link to="/leads/new" className="mt-5 inline-flex"><Button size="sm">Run first audit</Button></Link>}</div>}
      </div>
      {pagination && pagination.totalPages > 1 && <div className="flex items-center justify-between border-t border-border px-5 py-3"><p className="text-xs text-muted-foreground">Page {pagination.page} of {pagination.totalPages} · {pagination.total} businesses</p><div className="flex gap-2"><Button size="sm" variant="secondary" disabled={pagination.page === 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</Button><Button size="sm" variant="secondary" disabled={pagination.page === pagination.totalPages} onClick={() => setPage((value) => Math.min(pagination.totalPages, value + 1))}>Next</Button></div></div>}
    </section>
  </div>;
}
