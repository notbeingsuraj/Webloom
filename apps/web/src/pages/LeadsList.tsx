import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Search, Filter, ChevronDown } from 'lucide-react';
import { leadService, type LeadListItem } from '../services/leadService';
import StatusBadge from '../components/ui/StatusBadge';
import Button from '../components/ui/Button';

export default function LeadsList() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const limit = 20;

  const { data, isLoading } = useQuery({
    queryKey: ['leads', { page, limit, status: statusFilter !== 'all' ? statusFilter : undefined, search }],
    queryFn: () => leadService.getLeads({ page, limit, status: statusFilter !== 'all' ? statusFilter : undefined, search }),
  });

  const leads = data?.data || [];
  const pagination = data?.pagination;
  const statuses = ['all', 'new', 'qualified', 'contacted', 'won', 'lost'];

  if (isLoading && page === 1) {
    return (
      <div className="space-y-4">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="h-20 animate-pulse rounded-[20px] border border-[#E5E5EA] bg-white/80" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-[30px] border border-[#E5E5EA] bg-white p-6 shadow-[0_18px_50px_rgba(17,17,17,0.03)]">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-[#6E6E73]">Business portfolio</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-[-0.06em] text-[#111111]">All Businesses</h1>
            <p className="mt-2 text-sm text-[#6E6E73]">{pagination?.total || 0} businesses in your workspace</p>
          </div>
          <Link to="/leads/new">
            <Button variant="primary" leadingIcon={<Search className="h-4 w-4" />}>
              Analyse New Business
            </Button>
          </Link>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="rounded-[30px] border border-[#E5E5EA] bg-white p-4 shadow-[0_10px_30px_rgba(17,17,17,0.02)]">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E6E73]" />
              <input
                type="text"
                placeholder="Search by business name, category, location…"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                className="w-full rounded-[18px] border border-[#D2D2D7] bg-[#F7F7F8] pl-10 pr-4 py-2.5 text-sm text-[#111111] outline-none transition focus:border-[#0A84FF] focus:bg-white"
              />
            </div>
            <div className="relative">
              <Filter className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E6E73]" />
              <select
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                className="appearance-none rounded-[18px] border border-[#D2D2D7] bg-[#F7F7F8] pl-10 pr-32 py-2.5 text-sm text-[#111111] outline-none focus:border-[#0A84FF] focus:bg-white"
              >
                {statuses.map(s => <option key={s} value={s}>{s === 'all' ? 'All Status' : s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E6E73]" />
            </div>
          </div>
        </div>
      </div>

      {/* Leads Table */}
      <div className="rounded-[30px] border border-[#E5E5EA] bg-white shadow-[0_10px_30px_rgba(17,17,17,0.02)]">
        <div className="overflow-hidden rounded-[24px] border border-[#E5E5EA]">
          <div className="hidden grid-cols-[1.5fr_1fr_1fr_0.8fr_0.8fr_0.9fr_0.9fr] gap-3 bg-[#F7F7F8] px-4 py-3 text-[11px] font-medium uppercase tracking-[0.12em] text-[#6E6E73] md:grid">
            <span>Business</span>
            <span>Category</span>
            <span>Location</span>
            <span>Score</span>
            <span>Status</span>
            <span>Created</span>
            <span className="text-right">Action</span>
          </div>

          <div className="divide-y divide-[#E5E5EA] bg-white">
            {leads.length > 0 ? (
              leads.map((lead: LeadListItem) => (
                <Link key={lead._id} to={`/businesses/${lead._id}/audit`} className="grid gap-3 px-4 py-4 md:grid-cols-[1.5fr_1fr_1fr_0.8fr_0.8fr_0.9fr_0.9fr] md:items-center hover:bg-[#F7F7F8] transition-colors">
                  <div>
                    <p className="text-sm font-medium text-[#111111]">{lead.businessName}</p>
                  </div>
                  <div className="text-sm text-[#6E6E73]">{lead.businessCategory || 'N/A'}</div>
                  <div className="text-sm text-[#6E6E73]">{lead.location?.city || 'N/A'}</div>
                  <div className="text-sm font-medium text-[#111111]">{lead.opportunityScore?.total ?? '—'}</div>
                  <div><StatusBadge status={lead.status || 'new'} /></div>
                  <div className="text-sm text-[#6E6E73]">
                    {lead.createdAt ? new Date(lead.createdAt).toLocaleDateString() : '—'}
                  </div>
                  <div className="md:text-right">
                    <span className="inline-flex items-center justify-center rounded-full bg-[#111111] px-3 py-2 text-xs font-medium text-white">
                      View
                    </span>
                  </div>
                </Link>
              ))
            ) : (
              <div className="px-6 py-12 text-center">
                <p className="text-lg font-medium text-[#111111]">No businesses found.</p>
                <p className="mt-2 text-sm text-[#6E6E73]">
                  {search || statusFilter !== 'all' 
                    ? 'Try adjusting your search or filters.'
                    : 'Analyse your first business to start building your pipeline.'
                  }
                </p>
                {!search && statusFilter === 'all' && (
                  <div className="mt-5">
                    <Link to="/leads/new">
                      <Button variant="primary" size="sm">Analyse Business</Button>
                    </Link>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Pagination */}
        {pagination && pagination.totalPages > 1 && (
          <div className="border-t border-[#E5E5EA] px-4 py-3 flex items-center justify-between">
            <p className="text-sm text-[#6E6E73]">
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
            </p>
            <div className="flex gap-2">
              <Button 
                size="sm" 
                variant="secondary" 
                disabled={pagination.page === 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button 
                size="sm" 
                variant="secondary" 
                disabled={pagination.page === pagination.totalPages}
                onClick={() => setPage(p => Math.min(pagination.totalPages, p + 1))}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}