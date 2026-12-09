import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { usePerfumeSearch } from '../machinelearning_Huggingface/usePerfumeSearch';

jest.mock('../machinelearning_Huggingface/modelBundle', () => ({ __esModule: true, default: null }));
test('model tidak terpasang dilaporkan unavailable tetapi pencarian kerja tetap tersedia', async () => {
  let value;
  function Probe() {
    value = usePerfumeSearch({ query: 'parfum buat meeting sama klien', accord: null, active: true });
    return null;
  }
  let renderer;
  await act(async () => { renderer = ReactTestRenderer.create(<Probe />); });
  expect(value.status).toBe('unavailable');
  expect(value.searching).toBe(false);
  expect(value.results.length).toBeGreaterThan(0);
  await act(async () => renderer.unmount());
});
