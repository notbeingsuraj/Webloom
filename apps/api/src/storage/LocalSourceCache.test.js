import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { LocalSourceCache } from './LocalSourceCache.js';

test('LocalSourceCache persists entries across instances', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'webloom-source-cache-'));
  try {
    const first = new LocalSourceCache({ dataRoot: root, ttlMs: 60000 });
    first.set('https://maps.example/place/1', { data: { name: 'Example' } }, { provider: 'web_extraction' });
    const second = new LocalSourceCache({ dataRoot: root, ttlMs: 60000 });
    const cached = second.get('https://maps.example/place/1', 'web_extraction');
    assert.equal(cached.result.data.name, 'Example');
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('LocalSourceCache expires entries', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'webloom-source-cache-'));
  try {
    const cache = new LocalSourceCache({ dataRoot: root, ttlMs: 1 });
    cache.set('https://maps.example/place/2', { data: { name: 'Expired' } }, { provider: 'web_extraction', ttlMs: 1 });
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(cache.get('https://maps.example/place/2', 'web_extraction'), null);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
