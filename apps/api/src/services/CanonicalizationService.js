/**
 * Pure canonical field normalization and evidence-priority helpers.
 *
 * The previous implementation also wrote canonical fields, conflicts, and
 * provider identities to SQLite. Persistence now belongs to the local JSON
 * repositories; this module intentionally contains no storage dependency.
 */
import { normalizePhone, normalizeWebsite } from './EntityResolution.js';

const FIELD_CLASSIFICATION = {
  // Identity-sensitive fields: require stronger evidence before replacement
  IDENTITY_SENSITIVE: [
    'identity.name',
    'contact.phone',
    'contact.website',
    'location.full_address',
    'location.coordinates'
  ],
  
  // Descriptive/volatile fields: can tolerate provider disagreement
  DESCRIPTIVE: [
    'identity.category',
    'identity.categories',
    'identity.description',
    'identity.business_type',
    'contact.email',
    'location.street',
    'location.city',
    'location.state',
    'location.country',
    'location.postal_code',
    'ratings.rating',
    'ratings.review_count',
    'hours',
    'identity.services',
    'identity.categories',
    'identity.products',
    'identity.amenities'
  ]
};

/**
 * Provenance priority (higher = more reliable)
 */
const PROVENANCE_PRIORITY = {
  verified: 4,
  discovered: 3,
  user_provided: 3,
  identified: 2,
  inferred: 1,
  ai_generated: 0.5
};

/**
 * Provider authority defaults
 */
const PROVIDER_AUTHORITY = {
  geoapify: 0.85,
  web_extraction: 0.75,
  google_maps: 0.8,
  official_website: 0.95,
  user_provided: 0.9
};

/**
 * Normalize field value for comparison.
 *
 * List fields (identity.categories, identity.services) may arrive as a real
 * array, a JSON-stringified array ("[\"catering\",...]"), or a legacy
 * comma-joined string ("catering,catering.cafe"). All three are normalized to
 * a canonical sorted array of trimmed strings so comparisons are reliable
 * regardless of the transport shape.
 */
function normalizeFieldValue(fieldPath, value) {
  if (value == null || value === '') return null;

  const isListField =
    fieldPath === 'identity.categories' || fieldPath === 'identity.services';

  if (isListField) {
    let items = null;
    if (Array.isArray(value)) {
      items = value.map((v) => String(v).trim()).filter(Boolean);
    } else if (typeof value === 'string') {
      // JSON-stringified array OR comma-joined legacy string.
      let parsed = null;
      try {
        parsed = JSON.parse(value);
      } catch {
        parsed = null;
      }
      if (Array.isArray(parsed)) {
        items = parsed.map((v) => String(v).trim()).filter(Boolean);
      } else {
        items = value.split(',').map((v) => v.trim()).filter(Boolean);
      }
    }
    if (!items || items.length === 0) return null;
    return [...new Set(items)].sort().join('\u0000');
  }

  switch (fieldPath) {
    case 'contact.phone':
      return normalizePhone(value);
    case 'contact.website':
      return normalizeWebsite(value);
    case 'identity.name':
      return value.trim().toLowerCase();
    case 'location.full_address':
      return value.trim().toLowerCase();
    case 'identity.category':
      return value.trim().toLowerCase();
    default:
      if (typeof value === 'string') {
        return value.trim();
      }
      return value;
  }
}

/**
 * Compare two phone values for equivalence.
 *
 * normalizePhone() returns null for ambiguous local numbers that lack a
 * country hint (e.g. a bare US 10-digit number). If we compared normalized
 * values directly, two DIFFERENT local numbers would both collapse to null
 * (false equivalence) while an identical number in local vs E.164 form would
 * compare null vs "+1415..." (false conflict). Instead, compare a digit-only
 * key that drops the NANP country code when the number is a US-style
 * 11-digit form, so local 10-digit and E.164 representations align.
 */
function phoneEquivalenceKey(value) {
  let digits = String(value).replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 11 && digits.startsWith('1')) {
    digits = digits.slice(1);
  }
  return digits;
}

/**
 * Check if two normalized values are equivalent
 */
function areValuesEquivalent(fieldPath, value1, value2) {
  if (value1 === value2) return true;
  if (value1 == null || value2 == null) return false;

  if (fieldPath === 'contact.phone') {
    const key1 = phoneEquivalenceKey(value1);
    const key2 = phoneEquivalenceKey(value2);
    if (key1 && key2) return key1 === key2;
  }

  const norm1 = normalizeFieldValue(fieldPath, value1);
  const norm2 = normalizeFieldValue(fieldPath, value2);
  return norm1 === norm2;
}

/**
 * Calculate evidence strength for a claim
 */
function calculateEvidenceStrength(observation) {
  const provenancePriority = PROVENANCE_PRIORITY[observation.provenance] || 1;
  const providerAuthority = PROVIDER_AUTHORITY[observation.provider] || 0.5;
  const confidence = observation.confidence || 0.5;
  
  // Weighted combination
  return (provenancePriority * 0.4) + (providerAuthority * 0.3) + (confidence * 0.3);
}

/**
 * Determine if an observation should update canonical field
 */
function shouldUpdateCanonical(existingCanonical, newObservation, isIdentitySensitive) {
  if (!existingCanonical) return true;
  
  const existingPriority = PROVENANCE_PRIORITY[existingCanonical.provenance] || 0;
  const newPriority = PROVENANCE_PRIORITY[newObservation.provenance] || 0;
  const existingStrength = calculateEvidenceStrength(existingCanonical);
  const newStrength = calculateEvidenceStrength(newObservation);
  
  // For identity-sensitive fields, be more conservative
  if (isIdentitySensitive) {
    // Require significantly stronger evidence to replace identity fields
    return newPriority > existingPriority || 
           (newPriority === existingPriority && newStrength > existingStrength + 0.15);
  }
  
  // For descriptive fields, normal precedence
  return newPriority > existingPriority || 
         (newPriority === existingPriority && newStrength > existingStrength);
}


const CanonicalizationService = {
  FIELD_CLASSIFICATION,
  PROVENANCE_PRIORITY,
  PROVIDER_AUTHORITY,
  normalizeFieldValue,
  areValuesEquivalent,
  calculateEvidenceStrength,
  shouldUpdateCanonical
};

export {
  FIELD_CLASSIFICATION,
  PROVENANCE_PRIORITY,
  PROVIDER_AUTHORITY,
  normalizeFieldValue,
  areValuesEquivalent,
  calculateEvidenceStrength,
  shouldUpdateCanonical
};
export default CanonicalizationService;
