import { 
  Loader, Globe, CheckCircle2, AlertCircle, Square, 
  RotateCcw, Terminal, ExternalLink 
} from 'lucide-react';
import { GeneratedSite } from '../services/websiteService';
import Button from './ui/Button';

interface DeploymentStatusProps {
  site: GeneratedSite;
  onDeploy?: (slug: string) => void;
  onOpen?: (url: string) => void;
  onStartLocal?: (slug: string) => void;
  onStop?: (slug: string) => void;
  onRetry?: (slug: string) => void;
  polling?: boolean;
}

const statusConfig = {
  building: {
    label: 'Building…',
    icon: Loader,
    color: 'text-[#0A84FF] bg-[#D8E9FF]',
    action: null,
  },
  deploying: {
    label: 'Deploying…',
    icon: Loader,
    color: 'text-[#0A84FF] bg-[#D8E9FF]',
    action: null,
  },
  deployed: {
    label: 'Live',
    icon: CheckCircle2,
    color: 'text-[#0A8450] bg-[#E8F8EF]',
    action: 'open',
  },
  failed: {
    label: 'Failed',
    icon: AlertCircle,
    color: 'text-[#B42318] bg-[#FDECEC]',
    action: 'retry',
  },
  running_local: {
    label: 'Local Preview',
    icon: Globe,
    color: 'text-[#6E6E73] bg-[#F0F0F5]',
    action: 'open_local',
  },
  stopped: {
    label: 'Stopped',
    icon: Square,
    color: 'text-[#6E6E73] bg-[#F0F0F5]',
    action: 'start',
  },
} as const;

export function DeploymentStatus({ 
  site, 
  onDeploy, 
  onOpen, 
  onStartLocal, 
  onStop, 
  onRetry,
  polling = false 
}: DeploymentStatusProps) {
  const config = statusConfig[site.deploymentStatus] || statusConfig.stopped;
  const Icon = config.icon;
  const displayUrl = site.publicUrl || site.localUrl;
  const isActive = ['building', 'deploying'].includes(site.deploymentStatus);

  return (
    <div className="flex flex-col gap-3">
      {/* Status Badge */}
      <div className="flex items-center gap-2">
        <Icon className={`h-4 w-4 ${isActive ? 'animate-spin' : ''} ${config.color}`} />
        <span className={`text-sm font-medium ${config.color.replace('bg-', 'text-')}`}>
          {config.label}
          {polling && <Loader className="h-3.5 w-3.5 animate-spin ml-1" />}
        </span>
      </div>

      {/* URL Display */}
      {displayUrl && (
        <div className="flex items-center gap-2 text-sm">
          <span className="text-[#6E6E73] truncate flex-1">{displayUrl}</span>
          {config.action === 'open' && onOpen && (
            <Button size="sm" variant="secondary" leadingIcon={<ExternalLink className="h-3.5 w-3.5" />}
              onClick={() => onOpen(displayUrl)}>
              Open
            </Button>
          )}
          {config.action === 'open_local' && onOpen && (
            <Button size="sm" variant="secondary" leadingIcon={<ExternalLink className="h-3.5 w-3.5" />}
              onClick={() => onOpen(displayUrl)}>
              Open Local
            </Button>
          )}
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap gap-2">
        {site.deploymentStatus === 'stopped' && onStartLocal && (
          <Button size="sm" leadingIcon={<Loader className="h-3.5 w-3.5" />}
            onClick={() => onStartLocal(site.slug)}>
            Start Local
          </Button>
        )}
        {site.deploymentStatus === 'running_local' && onStop && (
          <Button size="sm" variant="secondary" leadingIcon={<Square className="h-3.5 w-3.5" />}
            onClick={() => onStop(site.slug)}>
            Stop
          </Button>
        )}
        {site.deploymentStatus === 'failed' && onRetry && (
          <Button size="sm" variant="secondary" leadingIcon={<RotateCcw className="h-3.5 w-3.5" />}
            onClick={() => onRetry(site.slug)}>
            Retry
          </Button>
        )}
        {site.deploymentStatus === 'deployed' && onDeploy && (
          <Button size="sm" variant="secondary" leadingIcon={<RotateCcw className="h-3.5 w-3.5" />}
            onClick={() => onDeploy(site.slug)}>
            Redeploy
          </Button>
        )}
        {/* Deploy button for non-deployed sites (stub) */}
        {['building', 'deploying', 'deployed', 'failed'].includes(site.deploymentStatus) === false && 
         site.deploymentStatus !== 'running_local' && onDeploy && (
          <Button size="sm" leadingIcon={<Globe className="h-3.5 w-3.5" />}
            onClick={() => onDeploy(site.slug)}>
            Deploy
          </Button>
        )}
      </div>

      {/* Build Logs (for failed status) */}
      {site.deploymentStatus === 'failed' && site.buildLogs && (
        <details className="group">
          <summary className="flex items-center gap-2 text-sm font-medium text-[#6E6E73] cursor-pointer">
            <Terminal className="h-4 w-4" />
            Show build logs
          </summary>
          <pre className="mt-2 p-3 rounded-[12px] bg-[#111111] text-[#E4E4E7] text-xs overflow-x-auto max-h-64">
            {site.buildLogs}
          </pre>
        </details>
      )}

      {/* Deployed timestamp */}
      {site.deployedAt && site.deploymentStatus === 'deployed' && (
        <p className="text-[11px] text-[#6E6E73]">
          Deployed {new Date(site.deployedAt).toLocaleString()}
        </p>
      )}
    </div>
  );
}

export default DeploymentStatus;