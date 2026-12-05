import { User, Shield, Bell, Palette, CreditCard, LogOut } from 'lucide-react';
import Button from '../components/ui/Button';

const settingsSections = [
  { title: 'Profile', icon: User, items: ['Account details', 'Notification preferences', 'Appearance'] },
  { title: 'Team', icon: Shield, items: ['Members', 'Roles & permissions', 'API keys'] },
  { title: 'Billing', icon: CreditCard, items: ['Plan & usage', 'Payment method', 'Invoices'] },
  { title: 'Integrations', icon: Palette, items: ['CRM connections', 'Webhooks', 'Export settings'] },
];

export default function Settings() {
  return (
    <div className="space-y-6">
      <div className="rounded-[30px] border border-[#E5E5EA] bg-white p-6 shadow-[0_18px_50px_rgba(17,17,17,0.03)]">
        <p className="text-[11px] uppercase tracking-[0.18em] text-[#6E6E73]">Settings</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-[-0.06em] text-[#111111]">Manage your account</h1>
      </div>

      {settingsSections.map((section) => (
        <div key={section.title} className="rounded-[30px] border border-[#E5E5EA] bg-white p-6 shadow-[0_10px_30px_rgba(17,17,17,0.02)]">
          <div className="flex items-center gap-3 mb-4">
            <section.icon className="h-6 w-6 text-[#0A84FF]" />
            <h2 className="text-xl font-semibold tracking-[-0.04em] text-[#111111]">{section.title}</h2>
          </div>
          <div className="space-y-3">
            {section.items.map((item) => (
              <div key={item} className="flex items-center justify-between py-3 border-b border-[#E5E5EA] last:border-0">
                <span className="text-sm text-[#111111]">{item}</span>
                <Button variant="secondary" size="sm">Configure</Button>
              </div>
            ))}
          </div>
        </div>
      ))}

      <div className="rounded-[30px] border border-[#F0C5C2] bg-[#FDECEC] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <LogOut className="h-5 w-5 text-[#B42318]" />
            <div>
              <p className="font-medium text-[#B42318]">Danger Zone</p>
              <p className="text-sm text-[#B42318]">Irreversible actions</p>
            </div>
          </div>
          <Button variant="destructive" size="sm">Delete Account</Button>
        </div>
      </div>
    </div>
  );
}