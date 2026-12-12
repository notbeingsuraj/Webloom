import test from 'node:test';
import assert from 'node:assert/strict';
import LocalGoogleMapsScraperAdapter from './LocalGoogleMapsScraperAdapter.js';

test('healthCheck reports executable availability without spawning a process', async () => {
  const adapter = new LocalGoogleMapsScraperAdapter({ binaryPath: process.execPath });
  adapter._run = async () => {
    throw new Error('healthCheck must not spawn the scraper');
  };

  const result = await adapter.healthCheck();

  assert.equal(result.healthy, true);
  assert.equal(result.usable, true);
  assert.equal(result.status, 'ok');
});

test('single-pass scraper arguments support fast mode without extended review crawling', () => {
  const adapter = new LocalGoogleMapsScraperAdapter({ binaryPath: process.execPath });
  const args = adapter._buildArgs('/tmp/input.txt', '/tmp/output.jsonl', {
    fastMode: true,
    extraReviews: false,
    exitOnInactivity: '30s',
  });

  assert.ok(args.includes('-fast-mode'));
  assert.ok(args.includes('30s'));
  assert.ok(!args.includes('-extra-reviews'));
});


test('fast mode receives the required geographic anchor', () => {
  const adapter = new LocalGoogleMapsScraperAdapter({ binaryPath: process.execPath });
  const args = adapter._buildArgs('/tmp/input.txt', '/tmp/output.jsonl', {
    fastMode: true,
    geo: '30.742218,76.7899795',
    zoom: 15,
    radius: 5000,
  });

  assert.ok(args.includes('-fast-mode'));
  assert.ok(args.includes('-geo'));
  assert.ok(args.includes('30.742218,76.7899795'));
  assert.ok(args.includes('-zoom'));
  assert.ok(args.includes('15'));
  assert.ok(args.includes('-radius'));
  assert.ok(args.includes('5000'));
});

test('normal detail mode does not require a geographic anchor', () => {
  const adapter = new LocalGoogleMapsScraperAdapter({ binaryPath: process.execPath });
  const args = adapter._buildArgs('/tmp/input.txt', '/tmp/output.jsonl', {
    fastMode: false,
  });

  assert.ok(!args.includes('-fast-mode'));
  assert.ok(!args.includes('-geo'));
});
