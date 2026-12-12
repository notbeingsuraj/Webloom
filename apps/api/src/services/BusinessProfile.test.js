import test from 'node:test';
import assert from 'node:assert/strict';
import BusinessProfile from './BusinessProfile.js';

test('identical structured opening hours do not create false conflicts', () => {
  const profile = new BusinessProfile();
  const first = {
    monday: '09:00-18:00',
    tuesday: '09:00-18:00',
    sunday: 'closed',
  };
  const second = {
    sunday: 'closed',
    tuesday: '09:00-18:00',
    monday: '09:00-18:00',
  };

  profile.set('hours', first, 'discovered', 0.8, { provider: 'google_maps' });
  profile.set('hours', second, 'discovered', 0.8, { provider: 'web_extraction' });

  assert.deepEqual(profile.get('hours'), first);
  assert.equal(profile.getConflicts('hours', { onlyUnresolved: true }).length, 0);
});

test('category values are normalized to arrays and blank placeholders do not conflict', () => {
  const profile = new BusinessProfile();
  profile.set('identity.categories', '', 'discovered', 0.5);
  profile.set('identity.categories', 'Confectionery store', 'discovered', 0.8);

  assert.deepEqual(profile.get('identity.categories'), ['Confectionery store']);
  assert.equal(profile.getConflicts('identity.categories', { onlyUnresolved: true }).length, 0);
});

test('different structured hours remain a real, inspectable conflict', () => {
  const profile = new BusinessProfile();
  profile.set('hours', { monday: '09:00-17:00' }, 'discovered', 0.7, { provider: 'google_maps' });
  profile.set('hours', { monday: '10:00-18:00' }, 'discovered', 0.7, { provider: 'official_website' });

  assert.equal(profile.getConflicts('hours', { onlyUnresolved: true }).length, 1);
});

test('blank high-provenance placeholders do not block later populated evidence', () => {
  const profile = new BusinessProfile();
  profile.set('identity.categories', '', 'verified', 1);
  profile.set('identity.categories', 'Confectionery store', 'ai_generated', 0.5);

  assert.deepEqual(profile.get('identity.categories'), ['Confectionery store']);
});
