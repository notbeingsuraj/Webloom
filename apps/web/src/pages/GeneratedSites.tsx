import { useState, useEffect, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ExternalLink, Globe, Loader, MapPin, Play, Plus, RefreshCw, Square, Trash2,
  CheckCircle2, AlertCircle, Clock, Rocket, Server, X, ChevronLeft, Sparkles,
} from 'lucide-react';
import Button from '../components/ui/Button';
import StatusBadge from '../components/ui/StatusBadge';
import usePageMetadata from '../hooks/usePageMetadata';
import websiteService, { type GeneratedSite, type GeneratePayload, type DeploymentStatus, type AnalyzedBusiness } from '../services/websiteService';
import api from '../services/api';
import { cls, frac } from '../lib/cls';
import DeploymentStatus from '../components/DeploymentStatus';
import BusinessProfilePreview from '../components/BusinessProfilePreview';

interface AnalyzedBusiness {
  identity: { name: string | null; category?: string | null; description?: string | null };
  contact: { phone?: string | null; email?: string | null; website?: string | null };
  location: { address?: string | null; city?: string | null; state?: string | null; country?: string | null; coordinates?: { lat: number; lng: number } | null };
  openingHours?: Record<string, unknown> | null;
  rating?: number | null;
  reviewCount?: number | null;
  source?: { providers?: Record<string, string | null | boolean> };
}

type FlowStep = 'idle' | 'analyzing' | 'verifying' | 'generating' | 'generated';

const styles = {
  card: 'wl-card p-6',
  eyebrow: 'text-[11px] uppercase tracking-[0.18em] text-muted-foreground',
  field: 'flex h-11 w-full rounded-xl border border-input bg-background px-4 py-3 text-base text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-ring',
  label: 'mb-2 block text-sm font-medium text-foreground',
  stat: 'rounded-2xl border border-border bg-card p-4 shadow-sm',
  chip: 'inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-3 py-1.5 text-xs font-medium text-muted-foreground',
};

const generationSteps: Array<{ key: string; label: string; description: string }> = [
  { key: 'profile', label: 'Preparing verified profile…', description: 'Structuring business data for generation' },
  { key: 'structure', label: 'Generating website structure…', description: 'Creating pages, components, and layout' },
  { key: 'build', label: 'Building static assets…', description: 'Compiling HTML, CSS, and JavaScript' },
  { key: 'server', label: 'Starting preview server…', description: 'Launching local development server' },
];

function SiteActions({ 
  site, 
  startMutation, 
  stopMutation, 
  regenerateMutation, 
  removeMutation, 
  queryClient,
  busy,
  handleDeploy,
  handleRetry
}: { 
  site: GeneratedSite;
  startMutation: ReturnType<typeof useMutation>;
  stopMutation: ReturnType<typeof useMutation>;
  regenerateMutation: ReturnType<typeof useMutation>;
  removeMutation: ReturnType<typeof useMutation>;
  queryClient: ReturnType<typeof useQueryClient>;
  busy: boolean;
  handleDeploy: (slug: string) => void;
  handleRetry: (slug: string) => void;
}) {
  const openWebsite = (url?: string | null) => {
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <DeploymentStatus
        site={site}
        onDeploy={handleDeploy}
        onOpen={openWebsite}
        onStartLocal={(slug) => startMutation.mutate(slug)}
        onStop={(slug) => stopMutation.mutate(slug)}
        onRetry={handleRetry}
        polling={busy}
      />
    </div>
  );
}

export default function GeneratedSites() {
  usePageMetadata({
    title: 'Webloom | Generated Websites',
    description: 'Manage generated websites from business analyses.',
    noindex: true,
  });
  const queryClient = useQueryClient();
  const [mapsUrl, setMapsUrl] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [generated, setGenerated] = useState<{ slug: string; url?: string; port?: number; deploymentStatus?: DeploymentStatus } | null>(null);
  const [pollingSlugs, setPollingSlugs] = useState<Set<string>>(new Set());
  
  // New flow state
  const [flowStep, setFlowStep] = useState<FlowStep>('idle');
  const [analyzedBusiness, setAnalyzedBusiness] = useState<AnalyzedBusiness | null>(null);
  const [generationProgress, setGenerationProgress] = useState(0);

  const { data, isLoading } = useQuery({
    queryKey: ['generated-sites'],
    queryFn: websiteService.list,
  });

  // Polling for deployment status
  const pollDeployment = useCallback((slug: string) => {
    if (pollingSlugs.has(slug)) return;
    setPollingSlugs(prev => new Set(prev).add(slug));
    
    const poll = async () => {
      try {
        const { website } = await websiteService.getStatus(slug);
        queryClient.setQueryData(['generated-sites'], (old: { sites: GeneratedSite[] } | undefined) => 
          old ? { ...old, sites: old.sites.map(s => s.slug === slug ? website : s) } : old
        );
        
        if (['deployed', 'failed'].includes(website.deploymentStatus)) {
          setPollingSlugs(prev => { const n = new Set(prev); n.delete(slug); return n; });
          return;
        }
        if (pollingSlugs.has(slug)) {
          setTimeout(poll, 5000);
        }
      } catch {
        if (pollingSlugs.has(slug)) {
          setTimeout(poll, 5000);
        }
      }
    };
    poll();
  }, [pollingSlugs, queryClient]);

  // Handle deploy (stub)
  const handleDeploy = useCallback(async (slug: string) => {
    queryClient.setQueryData(['generated-sites'], (old: { sites: GeneratedSite[] } | undefined) => 
      old ? { ...old, sites: old.sites.map(s => s.slug === slug ? { ...s, deploymentStatus: 'deploying' } : s) } : old
    );
    
    try {
      console.log('Deploy triggered for', slug);
      pollDeployment(slug);
    } catch (error) {
      queryClient.invalidateQueries({ queryKey: ['generated-sites'] });
    }
  }, [queryClient, pollDeployment]);

  // Handle retry (regenerate)
  const handleRetry = useCallback((slug: string) => {
    regenerateMutation.mutate(slug);
  }, [regenerateMutation]);

  // Flow: Step 1 - Analyze
  const analyzeMutation = useMutation({
    mutationFn: async (googleMapsUrl: string) => {
      setStatusMessage('Finding business on Maps…');
      // Small delay to show progress
      await new Promise(r => setTimeout(r, 500));
      setStatusMessage('Extracting verified data…');
      await new Promise(r => setTimeout(r, 500));
      setStatusMessage('Building profile…');
      const result = await websiteService.analyze(googleMapsUrl);
      return result;
    },
    onSuccess: (result) => {
      if (result.success && result.business) {
        setAnalyzedBusiness(result.business);
        setFlowStep('verifying');
        setStatusMessage('');
      }
    },
    onError: (e: Error) => {
      setFlowStep('idle');
      setStatusMessage(`Analysis failed: ${e.message}`);
    },
  });

  // Flow: Step 3 - Generate
  const generateMutation = useMutation({
    mutationFn: async (business: AnalyzedBusiness) => {
      setGenerationProgress(0);
      setStatusMessage('Preparing verified profile…');
      // Simulate progress updates
      const progressInterval = setInterval(() => {
        setGenerationProgress(prev => Math.min(prev + 10, 30));
      }, 800);
      
      const res = await websiteService.generate({ business }, (m) => {
        if (m.includes('structure')) setGenerationProgress(40);
        else if (m.includes('Building') || m.includes('assets')) setGenerationProgress(70);
        else if (m.includes('Starting') || m.includes('server')) setGenerationProgress(90);
      });
      
      clearInterval(progressInterval);
      setGenerationProgress(100);
      return res;
    },
    onSuccess: (res) => {
      const w = res.website;
      if (w?.slug) {
        setGenerated({ 
          slug: w.slug, 
          url: w.localUrl ?? w.publicUrl ?? `http://localhost:${w.port}`, 
          port: w.port ?? undefined,
          deploymentStatus: w.deploymentStatus 
        });
        setFlowStep('generated');
      }
      setStatusMessage(`Website ready: ${w?.slug}.`);
      queryClient.invalidateQueries({ queryKey: ['generated-sites'] });
    },
    onError: (e: Error) => {
      setFlowStep('verifying');
      setStatusMessage(`Generation failed: ${e.message}`);
    },
  });

  const startMutation = useMutation({
    mutationFn: websiteService.start,
    onSuccess: (r) => {
      const w = r.website;
      setGenerated({ 
        slug: w.slug, 
        url: w.localUrl ?? w.publicUrl ?? `http://localhost:${w.port}`, 
        port: w.port ?? undefined,
        deploymentStatus: w.deploymentStatus 
      });
      queryClient.invalidateQueries({ queryKey: ['generated-sites'] });
    },
  });

  const stopMutation = useMutation({
    mutationFn: websiteService.stop,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['generated-sites'] }),
  });

  const regenerateMutation = useMutation({
    mutationFn: (slug: string) => websiteService.regenerate(slug),
    onSuccess: (r) => {
      const w = r.website;
      setGenerated({ 
        slug: w.slug, 
        url: w.localUrl ?? w.publicUrl ?? `http://localhost:${w.port}`, 
        port: w.port ?? undefined,
        deploymentStatus: w.deploymentStatus 
      });
      queryClient.invalidateQueries({ queryKey: ['generated-sites'] });
    },
  });

  const removeMutation = useMutation({
    mutationFn: websiteService.remove,
    onSuccess: () => {
      setGenerated(null);
      queryClient.invalidateQueries({ queryKey: ['generated-sites'] });
    },
  });

  const sites: GeneratedSite[] = data?.sites ?? [];
  const busy = analyzeMutation.isPending || generateMutation.isPending || startMutation.isPending || regenerateMutation.isPending;

  // Auto-start polling for sites that are building/deploying
  useEffect(() => {
    sites.forEach(site => {
      if (['building', 'deploying'].includes(site.deploymentStatus)) {
        pollDeployment(site.slug);
      }
    });
  }, [sites, pollDeployment]);

  // Reset flow when going back to idle
  const handleCancel = useCallback(() => {
    setFlowStep('idle');
    setAnalyzedBusiness(null);
    setStatusMessage('');
    setMapsUrl('');
  }, []);

  const handleVerifyConfirm = useCallback(() => {
    if (analyzedBusiness) {
      setFlowStep('generating');
      generateMutation.mutate(analyzedBusiness);
    }
  }, [analyzedBusiness, generateMutation]);

  const handleEditUrl = useCallback(() => {
    setFlowStep('idle');
    setAnalyzedBusiness(null);
  }, []);

  const handleGenerateNew = useCallback(() => {
    setGenerated(null);
    setFlowStep('idle');
  }, []);

  // Render functions for each flow step
  const renderIdle = () => (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!mapsUrl.trim()) return;
        analyzeMutation.mutate(mapsUrl.trim());
      }}
      className="space-y-4"
    >
      <div>
        <label className={styles.label} htmlFor="maps-url">Google Maps URL</label>
        <div className="relative">
          <MapPin className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
          <input
            id="maps-url"
            type="url"
            required
            className={`${styles.field} pl-12`}
            placeholder="https://maps.google.com/?cid=123456789"
            value={mapsUrl}
            onChange={(e) => setMapsUrl(e.target.value)}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy || !mapsUrl.trim()} leadingIcon={busy ? <Loader className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}>
          {busy ? 'Analyzing…' : 'Analyze Business'}
        </Button>
        {statusMessage && (
          <span className="text-sm text-muted-foreground">{statusMessage}</span>
        )}
      </div>
    </form>
  );

  const renderAnalyzing = () => (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Loader className="h-8 w-8 animate-spin text-primary" />
        <div>
          <p className="font-medium text-foreground">Analyzing business…</p>
          <p className="text-sm text-muted-foreground">{statusMessage}</p>
        </div>
      </div>
      <Button variant="secondary" onClick={() => { analyzeMutation.reset(); setFlowStep('idle'); }} leadingIcon={<X className="h-4 w-4" />}>
        Cancel
      </Button>
    </div>
  );

  const renderVerifying = () => (
    analyzedBusiness && (
      <BusinessProfilePreview
        business={analyzedBusiness}
        onConfirm={handleVerifyConfirm}
        onCancel={handleEditUrl}
      />
    )
  );

  const renderGenerating = () => (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Loader className="h-8 w-8 animate-spin text-primary" />
        <div>
          <p className="font-medium text-foreground">Generating website…</p>
          <p className="text-sm text-muted-foreground">{statusMessage}</p>
        </div>
      </div>
      <div className="space-y-3">
        {generationSteps.map((step, index) => {
          const isComplete = generationProgress > (index + 1) * 25;
          const isCurrent = generationProgress > index * 25 && generationProgress <= (index + 1) * 25;
          return (
            <div key={step.key} className="flex items-center gap-3 text-sm transition-colors">
              <div className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-medium ${isComplete ? 'bg-primary text-primary-foreground' : isCurrent ? 'bg-primary/10 text-primary animate-pulse' : 'bg-secondary text-muted-foreground'}`}>
                {isComplete ? <CheckCircle2 className="h-4 w-4" /> : index + 1}
              </div>
              <div className="flex-1">
                <p className={`font-medium ${isCurrent ? 'text-foreground' : 'text-muted-foreground'}`}>{step.label}</p>
                <p className="text-[11px] text-muted-foreground">{step.description}</p>
              </div>
            </div>
          );
        })}
      </div>
      <div className="h-2 bg-secondary rounded-full overflow-hidden">
        <div className="h-full bg-primary transition-all duration-500" style={{ width: `${generationProgress}%` }} />
      </div>
    </div>
  );

  const renderGenerated = () => (
    generated && generated.url && (
      <section className={cls(styles.card, 'flex flex-wrap items-center justify-between gap-4 border-emerald-200', frac('bg-verified', '10'))}>
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
            <Globe className="h-6 w-6" />
          </div>
          <div>
            <p className={styles.eyebrow}>Just generated</p>
            <p className="text-lg font-semibold tracking-[-0.04em] text-foreground">{generated.slug}</p>
            <DeploymentStatus
              site={{ ...generated, deploymentStatus: generated.deploymentStatus || 'running_local' } as GeneratedSite}
              onDeploy={handleDeploy}
              onOpen={(url) => { if (url) window.open(url, '_blank', 'noopener,noreferrer'); }}
              onStartLocal={(slug) => startMutation.mutate(slug)}
              onStop={(slug) => stopMutation.mutate(slug)}
              onRetry={handleRetry}
              polling={busy}
            />
          </div>
        </div>
        <Button size="sm" variant="secondary" leadingIcon={<Plus className="h-4 w-4" />} onClick={handleGenerateNew}>
          Generate Another
        </Button>
      </section>
    )
  );

  // Render the flow
  const renderFlow = () => {
    switch (flowStep) {
      case 'idle': return renderIdle();
      case 'analyzing': return renderAnalyzing();
      case 'verifying': return renderVerifying();
      case 'generating': return renderGenerating();
      case 'generated': return renderGenerated();
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className={styles.card}>
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className={styles.eyebrow}>Website generation</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-[-0.06em] text-foreground md:text-[2.7rem]">
              Local websites, generated from verified facts.
            </h1>
            <p className="mt-3 max-w-2xl text-base text-muted-foreground">
              Paste a Google Maps URL. Webloom analyzes the business, then renders a polished local website from the
              verified profile — no fabricated phone numbers, addresses, or reviews.
            </p>
          </div>
          <div className={styles.chip}>
            <Globe className="h-3.5 w-3.5 text-primary" />
            {import.meta.env.PROD ? 'Production deployment' : 'Local preview only'}
          </div>
        </div>
      </header>

      {/* Generation Flow */}
      <section className={styles.card}>
        <div className="mb-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {['analyzing', 'verifying', 'generating'].includes(flowStep) && (
              <Loader className="h-4 w-4 animate-spin text-primary" />
            )}
            <h2 className="text-xl font-bold tracking-[-0.04em] text-foreground">
              {flowStep === 'idle' && 'Analyze & Generate'}
              {flowStep === 'analyzing' && 'Analyzing Business'}
              {flowStep === 'verifying' && 'Verify Business Profile'}
              {flowStep === 'generating' && 'Generating Website'}
              {flowStep === 'generated' && 'Website Generated'}
            </h2>
          </div>
          {flowStep !== 'idle' && flowStep !== 'generated' && (
            <Button variant="ghost" size="sm" onClick={handleCancel} leadingIcon={<X className="h-4 w-4" />}>
              Cancel
            </Button>
          )}
        </div>
        {renderFlow()}
      </section>

      {/* Generated sites list */}
      <section className={styles.card}>
        <div className="mb-5 flex items-center justify-between gap-3">
          <h2 className="text-xl font-bold tracking-[-0.04em] text-foreground">Generated sites</h2>
          <span className="text-sm text-muted-foreground">{sites.length} total</span>
        </div>

        {isLoading ? (
          <div className="py-10 text-center text-sm text-muted-foreground" role="status">Loading sites…</div>
        ) : sites.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted-foreground">
            No generated sites yet. Paste a Google Maps URL above to create your first one.
          </div>
        ) : (
          <div className="space-y-3">
            {sites.map((site) => (
              <div key={site.slug} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-secondary p-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-background text-primary">
                    <Globe className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">{site.slug}</p>
                    <DeploymentStatus
                      site={site}
                      onDeploy={handleDeploy}
                      onOpen={(url) => { if (url) window.open(url, '_blank', 'noopener,noreferrer'); }}
                      onStartLocal={(slug) => startMutation.mutate(slug)}
                      onStop={(slug) => stopMutation.mutate(slug)}
                      onRetry={handleRetry}
                      polling={busy}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}