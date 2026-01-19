/**
 * Tests for formatN8nResults utility
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { formatN8nResults, hasResults } from '../utils/formatN8nResults.js';

describe('formatN8nResults', () => {
  
  describe('empty results', () => {
    it('should return empty string for null', () => {
      assert.strictEqual(formatN8nResults(null, 'he'), '');
    });
    
    it('should return empty string for undefined', () => {
      assert.strictEqual(formatN8nResults(undefined, 'he'), '');
    });
    
    it('should return empty string for empty array', () => {
      assert.strictEqual(formatN8nResults([], 'he'), '');
    });
  });
  
  describe('single result Hebrew', () => {
    it('should format with title, price, and URL', () => {
      const results = [
        {
          title: 'Brake Pads Front Set',
          url: 'https://amazon.com/dp/B08ABC123',
          price: '$45.99',
          source: 'amazon',
          rank: 1
        }
      ];
      
      const formatted = formatN8nResults(results, 'he');
      
      assert.ok(formatted.includes('מצאתי כמה אפשרויות עבורך:'), 'Should have Hebrew header');
      assert.ok(formatted.includes('🔹 Brake Pads Front Set - $45.99'), 'Should have title and price');
      assert.ok(formatted.includes('https://amazon.com/dp/B08ABC123'), 'Should have URL');
    });
    
    it('should format without price if not provided', () => {
      const results = [
        {
          title: 'Brake Pads Front Set',
          url: 'https://amazon.com/dp/B08ABC123'
        }
      ];
      
      const formatted = formatN8nResults(results, 'he');
      
      assert.ok(formatted.includes('🔹 Brake Pads Front Set\n'), 'Should have title without price dash');
      assert.ok(!formatted.includes(' - '), 'Should not have price separator');
    });
  });
  
  describe('single result English', () => {
    it('should format with English header', () => {
      const results = [
        {
          title: 'Brake Pads Front Set',
          url: 'https://amazon.com/dp/B08ABC123',
          price: '$45.99'
        }
      ];
      
      const formatted = formatN8nResults(results, 'en');
      
      assert.ok(formatted.includes('I found a few options for you:'), 'Should have English header');
      assert.ok(formatted.includes('🔹 Brake Pads Front Set - $45.99'), 'Should have title and price');
    });
  });
  
  describe('multiple results', () => {
    it('should format 3 results with blank lines between them', () => {
      const results = [
        {
          title: 'Brake Pads Set 1',
          url: 'https://amazon.com/1',
          price: '$45.99',
          rank: 1
        },
        {
          title: 'Brake Pads Set 2',
          url: 'https://ebay.com/2',
          price: '$38.50',
          rank: 2
        },
        {
          title: 'Brake Pads Set 3',
          url: 'https://amazon.com/3',
          price: '$52.00',
          rank: 3
        }
      ];
      
      const formatted = formatN8nResults(results, 'he');
      
      // Count occurrences of bullet emoji
      const bulletCount = (formatted.match(/🔹/g) || []).length;
      assert.strictEqual(bulletCount, 3, 'Should have 3 bullet points');
      
      // Should have blank lines between items (two newlines)
      assert.ok(formatted.includes('\n\n'), 'Should have blank lines between items');
      
      // Verify all URLs are present
      assert.ok(formatted.includes('https://amazon.com/1'));
      assert.ok(formatted.includes('https://ebay.com/2'));
      assert.ok(formatted.includes('https://amazon.com/3'));
    });
    
    it('should limit to 3 results even if more provided', () => {
      const results = [
        { title: 'Item 1', url: 'https://a.com/1', price: '$10' },
        { title: 'Item 2', url: 'https://a.com/2', price: '$20' },
        { title: 'Item 3', url: 'https://a.com/3', price: '$30' },
        { title: 'Item 4', url: 'https://a.com/4', price: '$40' },
        { title: 'Item 5', url: 'https://a.com/5', price: '$50' }
      ];
      
      const formatted = formatN8nResults(results, 'he');
      
      const bulletCount = (formatted.match(/🔹/g) || []).length;
      assert.strictEqual(bulletCount, 3, 'Should have exactly 3 results');
      
      assert.ok(!formatted.includes('Item 4'), 'Should not include 4th item');
      assert.ok(!formatted.includes('Item 5'), 'Should not include 5th item');
    });
  });
  
  describe('URL formatting', () => {
    it('should clean tracking parameters from URLs', () => {
      const results = [
        {
          title: 'Test Product',
          url: 'https://amazon.com/dp/B08ABC123?utm_source=google&utm_campaign=test&campid=12345',
          price: '$99'
        }
      ];
      
      const formatted = formatN8nResults(results, 'he');
      
      // URL should be cleaned (no tracking params)
      assert.ok(formatted.includes('https://amazon.com/dp/B08ABC123'), 'Should have clean URL');
      assert.ok(!formatted.includes('utm_source'), 'Should not have utm_source');
      assert.ok(!formatted.includes('campid'), 'Should not have campid');
    });
  });
  
  describe('invalid items', () => {
    it('should skip items without title', () => {
      const results = [
        { url: 'https://amazon.com/1', price: '$10' }, // Missing title
        { title: 'Valid Item', url: 'https://amazon.com/2', price: '$20' }
      ];
      
      const formatted = formatN8nResults(results, 'he');
      
      const bulletCount = (formatted.match(/🔹/g) || []).length;
      assert.strictEqual(bulletCount, 1, 'Should only format valid item');
      assert.ok(formatted.includes('Valid Item'));
    });
    
    it('should skip items without URL', () => {
      const results = [
        { title: 'No URL Item', price: '$10' }, // Missing URL
        { title: 'Valid Item', url: 'https://amazon.com/2', price: '$20' }
      ];
      
      const formatted = formatN8nResults(results, 'he');
      
      const bulletCount = (formatted.match(/🔹/g) || []).length;
      assert.strictEqual(bulletCount, 1, 'Should only format valid item');
      assert.ok(formatted.includes('Valid Item'));
    });
    
    it('should return empty string if all items are invalid', () => {
      const results = [
        { price: '$10' }, // Missing title and URL
        { title: 'No URL' }, // Missing URL
        { url: 'https://amazon.com/1' } // Missing title
      ];
      
      const formatted = formatN8nResults(results, 'he');
      
      assert.strictEqual(formatted, '', 'Should return empty string');
    });
  });
  
});

describe('hasResults', () => {
  
  it('should return false for null', () => {
    assert.strictEqual(hasResults(null), false);
  });
  
  it('should return false for undefined', () => {
    assert.strictEqual(hasResults(undefined), false);
  });
  
  it('should return false for empty array', () => {
    assert.strictEqual(hasResults([]), false);
  });
  
  it('should return false for non-array', () => {
    assert.strictEqual(hasResults('not an array'), false);
    assert.strictEqual(hasResults(123), false);
    assert.strictEqual(hasResults({}), false);
  });
  
  it('should return true for array with items', () => {
    assert.strictEqual(hasResults([{ title: 'Item', url: 'url' }]), true);
    assert.strictEqual(hasResults([1, 2, 3]), true);
  });
  
});

