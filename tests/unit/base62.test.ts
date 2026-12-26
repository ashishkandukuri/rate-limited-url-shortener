import { describe, it, expect } from 'vitest';

import { encodeBase62, decodeBase62 } from '../../src/utils/base62.js';

const BASE62_PATTERN = /^[0-9a-zA-Z]+$/;

describe('Base62 utility', () => {
  describe('encodeBase62', () => {
    it('should encode zero correctly', () => {
      expect(encodeBase62(0n)).toBe('0');
    });

    it('should encode single-digit boundary values correctly', () => {
      expect(encodeBase62(9n)).toBe('9');
      expect(encodeBase62(10n)).toBe('a');
      expect(encodeBase62(15n)).toBe('f');
      expect(encodeBase62(35n)).toBe('z');
      expect(encodeBase62(36n)).toBe('A');
      expect(encodeBase62(61n)).toBe('Z');
    });

    it('should encode multi-character boundary values correctly', () => {
      expect(encodeBase62(62n)).toBe('10');
      expect(encodeBase62(3843n)).toBe('ZZ');
      expect(encodeBase62(3844n)).toBe('100');
    });

    it('should return only valid Base62 characters', () => {
      const ids = [0n, 1n, 61n, 62n, 999999n, 12345678901234567890n];

      for (const id of ids) {
        expect(encodeBase62(id)).toMatch(BASE62_PATTERN);
      }
    });

    it('should be deterministic for the same input', () => {
      expect(encodeBase62(12345n)).toBe(encodeBase62(12345n));
    });

    it('should generate unique codes for distinct IDs', () => {
      const ids = [0n, 1n, 2n, 10n, 61n, 62n, 100n, 1000n, 12345n, 999999n];
      const codes = ids.map((id) => encodeBase62(id));

      expect(new Set(codes).size).toBe(codes.length);
    });

    it('should handle very large BigInt values', () => {
      const large = 9223372036854775807n; // PostgreSQL BIGINT max
      const encoded = encodeBase62(large);

      expect(encoded.length).toBeGreaterThan(0);
      expect(encoded).toMatch(BASE62_PATTERN);
    });

    it('should throw for negative numbers', () => {
      expect(() => encodeBase62(-1n)).toThrow(
        'Base62 cannot encode negative numbers'
      );
      expect(() => encodeBase62(-123456n)).toThrow(
        'Base62 cannot encode negative numbers'
      );
    });
  });

  describe('decodeBase62', () => {
    it('should decode zero and boundary values correctly', () => {
      expect(decodeBase62('0')).toBe(0n);
      expect(decodeBase62('9')).toBe(9n);
      expect(decodeBase62('a')).toBe(10n);
      expect(decodeBase62('Z')).toBe(61n);
      expect(decodeBase62('10')).toBe(62n);
      expect(decodeBase62('ZZ')).toBe(3843n);
    });

    it('should round-trip encode and decode accurately', () => {
      const values = [
        0n,
        1n,
        15n,
        61n,
        62n,
        3843n,
        123456789n,
        9223372036854775807n,
        123456789012345678901234567890n,
      ];

      for (const value of values) {
        expect(decodeBase62(encodeBase62(value))).toBe(value);
      }
    });

    it('should throw for an empty string', () => {
      expect(() => decodeBase62('')).toThrow('Base62 input cannot be empty');
    });

    it('should throw for invalid characters', () => {
      expect(() => decodeBase62('abc-123')).toThrow(
        'Invalid Base62 character: -'
      );
      expect(() => decodeBase62('hello!')).toThrow(
        'Invalid Base62 character: !'
      );
      expect(() => decodeBase62('ab c')).toThrow('Invalid Base62 character:  ');
    });
  });
});
