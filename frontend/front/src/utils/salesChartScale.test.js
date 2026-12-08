import { buildSalesYAxis } from './salesChartScale';

test('uses a square-root scale when valid sales span a wide range', () => {
  expect(buildSalesYAxis([
    { actual: 32000000, forecast: null },
    { actual: 69000, forecast: null },
    { actual: 0, forecast: 12000000 },
  ], ['actual', 'forecast'])).toEqual({ scale: 'sqrt', domain: [0, 33600000] });
});

test('keeps ordinary ranges linear and zero anchored', () => {
  expect(buildSalesYAxis([
    { agent_1: 415000, agent_2: 160000 },
    { agent_1: 300000, agent_2: 0 },
  ], ['agent_1', 'agent_2']).scale).toBe('linear');
  expect(buildSalesYAxis([{ actual: 0 }], ['actual']))
    .toEqual({ scale: 'linear', domain: [0, 1] });
});

test('ignores missing and invalid values without converting them to zero', () => {
  expect(buildSalesYAxis([
    { actual: null, forecast: 'invalid' },
    { actual: 100, forecast: 5000 },
  ], ['actual', 'forecast']).scale).toBe('sqrt');
});
