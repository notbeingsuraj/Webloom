import test from 'node:test';
import assert from 'node:assert/strict';
import { NVIDIAProvider } from '../ai/providers/NVIDIAProvider.js';

test('NVIDIA provider selects configured model per operation', () => {
  const provider = new NVIDIAProvider({
    apiKey: 'test-key',
    model: 'nvidia/nemotron-3-ultra-550b-a55b',
    operationModels: {
      brand: 'nvidia/nemotron-3.5-lightning-30b-a3b',
      audit: 'nvidia/nemotron-3.5-lightning-30b-a3b',
      extraction: 'nvidia/nemotron-3.5-bolt-e4b',
    },
  });

  assert.equal(provider.getModel('brand'), 'nvidia/nemotron-3.5-lightning-30b-a3b');
  assert.equal(provider.getModel('audit'), 'nvidia/nemotron-3.5-lightning-30b-a3b');
  assert.equal(provider.getModel('extraction'), 'nvidia/nemotron-3.5-bolt-e4b');
  assert.equal(provider.getModel('default'), 'nvidia/nemotron-3-ultra-550b-a55b');
});

test('NVIDIA provider keeps the configured default when no operation override exists', () => {
  const provider = new NVIDIAProvider({
    apiKey: 'test-key',
    model: 'nvidia/nemotron-3-ultra-550b-a55b',
  });

  assert.equal(provider.getModel('brand'), 'nvidia/nemotron-3-ultra-550b-a55b');
});
