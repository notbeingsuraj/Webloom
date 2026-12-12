/**
 * Canonical value guards for factual BusinessProfile fields.
 * Empty or malformed observations are abstentions, never competing facts.
 */
const DAYS = ['monday','tuesday','wednesday','thursday','friday','saturday','sunday'];
export function normalizeCategories(value) {
  const items = Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
  return [...new Set(items.filter(v => typeof v === 'string').map(v => v.trim()).filter(Boolean))];
}
export function normalizeHours(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const result = {};
  for (const day of DAYS) {
    const raw = value[day] ?? value[day[0].toUpperCase() + day.slice(1)];
    const candidate = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw.value ?? raw.hours ?? raw.text ?? null) : raw;
    if (typeof candidate === 'string' && candidate.trim() && candidate.trim() !== '[object Object]') result[day] = candidate.trim();
    else if (Array.isArray(candidate)) {
      const slots = candidate.filter(v => typeof v === 'string' && v.trim()).map(v => v.trim());
      if (slots.length) result[day] = slots.join(', ');
    }
  }
  return Object.keys(result).length ? result : null;
}
export function hasUsableProfileValue(value) {
  if (value == null) return false;
  if (typeof value === 'string') return Boolean(value.trim()) && value.trim() !== '[object Object]';
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value).length > 0;
  return true;
}
function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(k => [k, stable(value[k])]));
  return value;
}
export function areProfileValuesEquivalent(a,b) {
  if (Object.is(a,b)) return true;
  if (a == null || b == null) return a == b;
  if (typeof a === 'object' || typeof b === 'object') {
    try { return JSON.stringify(stable(a)) === JSON.stringify(stable(b)); } catch { return false; }
  }
  return typeof a === 'string' && typeof b === 'string' ? a.trim().toLowerCase() === b.trim().toLowerCase() : a === b;
}
export function normalizeProfileValue(path,value) {
  if (path === 'identity.categories') {
    const v = normalizeCategories(value);
    return v.length ? {valid:true,value:v} : {valid:false,value:null};
  }
  if (path === 'hours') {
    const v = normalizeHours(value);
    return v ? {valid:true,value:v} : {valid:false,value:null};
  }
  return hasUsableProfileValue(value) ? {valid:true,value} : {valid:false,value:null};
}
