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
