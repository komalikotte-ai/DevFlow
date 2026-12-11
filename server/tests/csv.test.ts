import { describe, expect, it } from 'vitest';
import { csvEscape, toCsv } from '../src/services/csv';

describe('CSV serialization', () => {
  it('quotes commas, quotes, and line breaks and doubles embedded quotes', () => {
    expect(csvEscape('a,"b"\nc')).toBe('"a,""b""\nc"');
  });
  it('writes stable headers and CRLF-delimited records', () => {
    expect(toCsv(['name','count'], [['DevFlow', 3]])).toBe('name,count\r\nDevFlow,3\r\n');
  });
});
