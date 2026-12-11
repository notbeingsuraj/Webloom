import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { LocalFileStore } from './LocalFileStore.js';

test('LocalFileStore writes and reads JSON records atomically', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'webloom-store-'));
  const store = new LocalFileStore(root);
  try {
    await store.initialize();
    await store.writeJSON('leads/example.json', { id: 'example', value: 42 });
    assert.deepEqual(await store.readJSON('leads/example.json'), { id: 'example', value: 42 });
    await store.delete('leads/example.json');
    assert.equal(await store.readJSON('leads/example.json'), null);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('LocalFileStore serializes concurrent writes to the same record', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'webloom-store-'));
  const store = new LocalFileStore(root);
  try {
    await store.initialize();
    await Promise.all(Array.from({ length: 20 }, (_, value) => store.writeJSON('leads/concurrent.json', { value })));
    const result = await store.readJSON('leads/concurrent.json');
    assert.ok(Number.isInteger(result.value));
    assert.ok(result.value >= 0 && result.value < 20);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('LocalFileStore creates a backup without recursively copying backups', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'webloom-store-'));
  const store = new LocalFileStore(root);
  try {
    await store.initialize();
    await store.writeJSON('leads/example.json', { id: 'example' });
    const backup = await store.createBackup();
    const restored = await fs.readFile(path.join(backup.path, 'leads', 'example.json'), 'utf8');
    assert.deepEqual(JSON.parse(restored), { id: 'example' });
    await assert.rejects(() => fs.readdir(path.join(backup.path, 'backups')), { code: 'ENOENT' });
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('LocalFileStore rejects path traversal', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'webloom-store-'));
  const store = new LocalFileStore(root);
  try {
    await assert.rejects(() => store.writeJSON('../escape.json', {}), /Unsafe storage path/);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
