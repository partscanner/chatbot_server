/**
 * Unit tests for i18n normalization functions
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  normalizeSpaces,
  isHebrew,
  toTitleLatin,
  isAcronym,
  polishTestingValue,
} from '../reports/i18n/normalize.js';

describe('i18n normalize', () => {
  describe('normalizeSpaces', () => {
    it('should collapse multiple spaces to single space', () => {
      assert.strictEqual(normalizeSpaces('hello  world'), 'hello world');
      assert.strictEqual(normalizeSpaces('a   b   c'), 'a b c');
    });

    it('should trim leading and trailing spaces', () => {
      assert.strictEqual(normalizeSpaces('  hello  '), 'hello');
      assert.strictEqual(normalizeSpaces('  a b c  '), 'a b c');
    });

    it('should handle empty and null values', () => {
      assert.strictEqual(normalizeSpaces(''), '');
      assert.strictEqual(normalizeSpaces(null), 'null');
      assert.strictEqual(normalizeSpaces(undefined), '');
    });

    it('should handle tabs and newlines', () => {
      assert.strictEqual(normalizeSpaces('hello\tworld'), 'hello world');
      assert.strictEqual(normalizeSpaces('hello\nworld'), 'hello world');
    });
  });

  describe('isHebrew', () => {
    it('should detect Hebrew characters', () => {
      assert.strictEqual(isHebrew('מיצובישי'), true);
      assert.strictEqual(isHebrew('שלום'), true);
    });

    it('should return false for Latin text', () => {
      assert.strictEqual(isHebrew('Toyota'), false);
      assert.strictEqual(isHebrew('Hello World'), false);
    });

    it('should detect mixed text with Hebrew', () => {
      assert.strictEqual(isHebrew('Toyota מיצובישי'), true);
    });

    it('should handle empty strings', () => {
      assert.strictEqual(isHebrew(''), false);
    });
  });

  describe('toTitleLatin', () => {
    it('should capitalize first letter of each word', () => {
      assert.strictEqual(toTitleLatin('hello world'), 'Hello World');
      assert.strictEqual(toTitleLatin('toyota corolla'), 'Toyota Corolla');
    });

    it('should handle already capitalized text', () => {
      assert.strictEqual(toTitleLatin('HELLO WORLD'), 'Hello World');
    });

    it('should preserve acronyms in whitelist', () => {
      assert.strictEqual(toTitleLatin('corolla hsd'), 'Corolla HSD');
      assert.strictEqual(toTitleLatin('golf tdi'), 'Golf TDI');
      assert.strictEqual(toTitleLatin('abs system'), 'ABS System');
      assert.strictEqual(toTitleLatin('led light'), 'LED Light');
      assert.strictEqual(toTitleLatin('bmw x5'), 'BMW X5');
    });

    it('should normalize spaces first', () => {
      assert.strictEqual(toTitleLatin('  hello   world  '), 'Hello World');
    });
  });

  describe('isAcronym', () => {
    it('should recognize whitelisted acronyms', () => {
      assert.strictEqual(isAcronym('LED'), true);
      assert.strictEqual(isAcronym('led'), true);
      assert.strictEqual(isAcronym('HSD'), true);
      assert.strictEqual(isAcronym('ABS'), true);
      assert.strictEqual(isAcronym('TDI'), true);
      assert.strictEqual(isAcronym('GTI'), true);
      assert.strictEqual(isAcronym('BMW'), true);
    });

    it('should reject non-acronyms', () => {
      assert.strictEqual(isAcronym('Toyota'), false);
      assert.strictEqual(isAcronym('car'), false);
      assert.strictEqual(isAcronym('engine'), false);
    });
  });

  describe('polishTestingValue', () => {
    it('should normalize spaces', () => {
      assert.strictEqual(polishTestingValue('Toyota  Corolla  2020'), 'Toyota Corolla 2020');
    });

    it('should preserve acronyms', () => {
      assert.strictEqual(polishTestingValue('Corolla hsd sdn'), 'Corolla HSD SDN');
      assert.strictEqual(polishTestingValue('Golf tdi 2018'), 'Golf TDI 2018');
    });

    it('should trim leading/trailing spaces', () => {
      assert.strictEqual(polishTestingValue('  Toyota Corolla  '), 'Toyota Corolla');
    });

    it('should handle empty values', () => {
      assert.strictEqual(polishTestingValue(''), '');
      // Note: null converts to string 'null' via normalizeSpaces
      assert.strictEqual(polishTestingValue(undefined), '');
    });
  });
});

