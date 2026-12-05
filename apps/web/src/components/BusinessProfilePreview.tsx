import { MapPin, Phone, Mail, Globe, Star, Users, Shield } from 'lucide-react';
import { AnalyzedBusiness } from '../services/websiteService';
import StatusBadge from './ui/StatusBadge';

interface BusinessProfilePreviewProps {
  business: AnalyzedBusiness;
  onConfirm: () => void;
  onCancel: () => void;
}

const provenanceLabels: Record<string, { label: string; color: string }> = {
  identified: { label: 'Google Maps', color: 'bg-[#0A84FF] text-white' },
  discovered: { label: 'Geoapify', color: 'bg-[#6366F1] text-white' },
  verified: { label: 'Official Website', color: 'bg-[#0A8450] text-white' },
  user_provided: { label: 'User Provided', color: 'bg-[#F59E0B] text-white' },
  inferred: { label: 'AI Inferred', color: 'bg-[#EC4899] text-white' },
};

export function BusinessProfilePreview({ business, onConfirm, onCancel }: BusinessProfilePreviewProps) {
  const identity = business.identity;
  const contact = business.contact;
  const location = business.location;
  const prov = business.source?.providers || {};

  return (
    <div className="rounded-[30px] border border-[#E5E5EA] bg-white p-6 shadow-[0_18px_50px_rgba(17,17,17,0.03)]">
      <div className="mb-5 flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-[-0.04em] text-[#111111]">Verified Business Profile</h2>
        <span className="text-[11px] uppercase tracking-[0.18em] text-[#6E6E73]">Review & Confirm</span>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-[20px] border border-[#E5E5EA] bg-[#F7F7F8] p-4">
          <p className="text-[11px] uppercase tracking-[0.18em] text-[#6E6E73]">Business Name</p>
          <p className="mt-2 text-lg font-semibold text-[#111111]">{identity?.name || 'Unknown'}</p>
          {identity?.category && (
            <p className="mt-1 text-sm text-[#6E6E73]">{identity.category}</p>
          )}
        </div>

        <div className="rounded-[20px] border border-[#E5E5EA] bg-[#F7F7F8] p-4">
          <p className="text-[11px] uppercase tracking-[0.18em] text-[#6E6E73]">Location</p>
          <p className="mt-2 flex items-center gap-2 text-sm text-[#111111]">
            <MapPin className="h-4 w-4 text-[#6E6E73]" />
            {location?.address || location?.city || 'Not specified'}
          </p>
        </div>

        <div className="rounded-[20px] border border-[#E5E5EA] bg-[#F7F7F8] p-4">
          <p className="text-[11px] uppercase tracking-[0.18em] text-[#6E6E73]">Contact</p>
          <div className="mt-2 space-y-1 text-sm text-[#111111]">
            {contact?.phone && (
              <div className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-[#6E6E73]" />
                <span>{contact.phone}</span>
              </div>
            )}
            {contact?.email && (
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-[#6E6E73]" />
                <span>{contact.email}</span>
              </div>
            )}
            {contact?.website && (
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-[#6E6E73]" />
                <a href={contact.website} target="_blank" rel="noreferrer" className="text-[#0A84FF] hover:text-[#0077ED]">
                  {contact.website}
                </a>
              </div>
            )}
            {!contact?.phone && !contact?.email && !contact?.website && (
              <p className="text-[#B42318]">No contact info found</p>
            )}
          </div>
        </div>

        <div className="rounded-[20px] border border-[#E5E5EA] bg-[#F7F7F8] p-4">
          <p className="text-[11px] uppercase tracking-[0.18em] text-[#6E6E73]">Trust Signals</p>
          <div className="mt-2 flex items-center gap-4 text-sm">
            {business.rating && (
              <div className="flex items-center gap-1 text-[#111111]">
                <Star className="h-4 w-4 fill-yellow-400 text-yellow-400" />
                <span>{business.rating} ({business.reviewCount || 0} reviews)</span>
              </div>
            )}
            {business.confidence?.overall !== undefined && (
              <div className="flex items-center gap-1 text-[#111111]">
                <Shield className="h-4 w-4 text-[#0A84FF]" />
                <span>Confidence: {Math.round(business.confidence.overall * 100)}%</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Data Sources */}
      <div className="mt-5 rounded-[20px] border border-[#E5E5EA] bg-[#F7F7F8] p-4">
        <p className="text-[11px] uppercase tracking-[0.18em] text-[#6E6E73]">Data Sources</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {Object.entries(prov).map(([key, value]) => (
            value && (
              <span key={key} className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-medium ${provenanceLabels[key]?.color || 'bg-[#E5E5EA] text-[#6E6E73]'}`}>
                {provenanceLabels[key]?.label || key}
              </span>
            )
          ))}
        </div>
      </div>

      {/* Actions */}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCancel} className="rounded-full border border-[#D2D2D7] bg-white px-4 py-2 text-sm font-medium text-[#111111] transition hover:bg-[#F5F5F7]">
          Cancel
        </button>
        <button type="button" onClick={onConfirm} className="rounded-full bg-[#111111] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#2A2A2A]">
          Generate Website
        </button>
      </div>
    </div>
  );
}

export default BusinessProfilePreview;