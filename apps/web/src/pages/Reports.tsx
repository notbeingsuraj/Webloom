import { FileText, Download, Plus, Search } from 'lucide-react';
import Button from '../components/ui/Button';

export default function Reports() {
  return (
    <div className="space-y-6">
      <div className="rounded-[30px] border border-[#E5E5EA] bg-white p-6 shadow-[0_18px_50px_rgba(17,17,17,0.03)]">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-[#6E6E73]">Reports</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-[-0.06em] text-[#111111]">Client Reports</h1>
            <p className="mt-2 text-sm text-[#6E6E73]">Generate, preview, and share professional PDF reports</p>
          </div>
          <div className="flex gap-3">
            <Button variant="secondary" size="sm" leadingIcon={<Search className="h-3.5 w-3.5" />}>
              Filter
            </Button>
            <Button variant="primary" leadingIcon={<Plus className="h-3.5 w-3.5" />}>
              Generate Report
            </Button>
          </div>
        </div>
      </div>

      <div className="rounded-[30px] border border-[#E5E5EA] bg-white p-6 shadow-[0_10px_30px_rgba(17,17,17,0.02)]">
        <div className="text-center py-12">
          <FileText className="mx-auto h-16 w-16 text-[#D2D2D7]" />
          <p className="mt-4 text-lg font-medium text-[#111111]">No reports yet</p>
          <p className="mt-2 text-sm text-[#6E6E73]">
            Generate your first report from a prospect detail page to see it here.
          </p>
          <div className="mt-6">
            <Button variant="primary" leadingIcon={<Plus className="h-4 w-4" />}>
              Analyse a Business
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}