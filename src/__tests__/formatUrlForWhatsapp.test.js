/**
 * Tests for formatUrlForWhatsapp utility
 * 
 * Phase 2 Patch: URL canonicalization for eBay and Amazon
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { formatUrlForWhatsapp, shortenUrl } from '../utils/formatUrlForWhatsapp.js';

describe('formatUrlForWhatsapp', () => {
  
  describe('eBay URLs', () => {
    it('should canonicalize eBay URL with /itm/<itemId>', () => {
      const url = 'https://www.ebay.com/itm/123456789';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://www.ebay.com/itm/123456789');
    });
    
    it('should canonicalize eBay URL with /itm/<slug>/<itemId>', () => {
      const url = 'https://www.ebay.com/itm/Brake-Pads-Front-Toyota/123456789?hash=abc';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://www.ebay.com/itm/123456789');
    });
    
    it('should canonicalize long eBay URL with tracking params but preserve affiliate params', () => {
      const url = 'https://www.ebay.com/itm/Brake-Pads-Set/123456789?_trkparms=ispr%3D1&hash=item2ec3cfd4a5&amdata=enc%3AAQAHAAAAoKp&mkcid=1&campid=5338273189&toolid=20008';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://www.ebay.com/itm/123456789?campid=5338273189&toolid=20008');
      assert.ok(result.includes('campid=5338273189'), 'Should preserve campid');
      assert.ok(result.includes('toolid=20008'), 'Should preserve toolid');
      assert.ok(!result.includes('mkcid'), 'Should remove mkcid tracking param');
    });
    
    it('should handle eBay URL with item query param', () => {
      const url = 'https://www.ebay.com/viewitem?item=987654321';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://www.ebay.com/itm/987654321');
    });
    
    it('should fallback to tracking cleanup if no itemId found', () => {
      const url = 'https://www.ebay.com/deals?utm_source=google';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://www.ebay.com/deals');
      assert.ok(!result.includes('utm_source'));
    });
    
    // Pre-Phase 3: Test international eBay domains
    it('should preserve ebay.co.uk hostname', () => {
      const url = 'https://www.ebay.co.uk/itm/Brake-Pads-Set/987654321?hash=abc&mkcid=1';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://www.ebay.co.uk/itm/987654321');
      assert.ok(result.includes('ebay.co.uk'), 'Should preserve .co.uk domain');
    });
    
    it('should preserve ebay.de hostname and affiliate params', () => {
      const url = 'https://www.ebay.de/itm/111222333?_trkparms=ispr%3D1&campid=5338273189';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://www.ebay.de/itm/111222333?campid=5338273189');
      assert.ok(result.includes('ebay.de'), 'Should preserve .de domain');
      assert.ok(result.includes('campid=5338273189'), 'Should preserve campid');
    });
    
    it('should preserve il.ebay.com hostname', () => {
      const url = 'https://il.ebay.com/itm/Car-Parts/555666777?hash=xyz';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://il.ebay.com/itm/555666777');
      assert.ok(result.includes('il.ebay.com'), 'Should preserve il subdomain');
    });
    
    // Affiliate parameter preservation tests
    it('should preserve all eBay affiliate params (campid, toolid, customid)', () => {
      const url = 'https://www.ebay.com/itm/123456789?campid=5339128789&toolid=10049&customid=carparts-searcher';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://www.ebay.com/itm/123456789?campid=5339128789&toolid=10049&customid=carparts-searcher');
      assert.ok(result.includes('campid=5339128789'), 'Should preserve campid');
      assert.ok(result.includes('toolid=10049'), 'Should preserve toolid');
      assert.ok(result.includes('customid=carparts-searcher'), 'Should preserve customid');
    });
    
    it('should preserve affiliate params while removing tracking params', () => {
      const url = 'https://www.ebay.com/itm/123456789?campid=5339128789&toolid=10049&customid=test&mkcid=1&mkevt=2&utm_source=google';
      const result = formatUrlForWhatsapp(url);
      assert.ok(result.includes('campid=5339128789'), 'Should preserve campid');
      assert.ok(result.includes('toolid=10049'), 'Should preserve toolid');
      assert.ok(result.includes('customid=test'), 'Should preserve customid');
      assert.ok(!result.includes('mkcid'), 'Should remove mkcid tracking param');
      assert.ok(!result.includes('mkevt'), 'Should remove mkevt tracking param');
      assert.ok(!result.includes('utm_source'), 'Should remove utm_source tracking param');
    });
    
    it('should handle eBay URL with only some affiliate params', () => {
      const url = 'https://www.ebay.com/itm/123456789?campid=5339128789';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://www.ebay.com/itm/123456789?campid=5339128789');
      assert.ok(result.includes('campid=5339128789'), 'Should preserve campid');
    });
  });
  
  describe('Amazon URLs', () => {
    it('should canonicalize Amazon URL with /dp/<ASIN>', () => {
      const url = 'https://www.amazon.com/dp/B08ABC1234';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://www.amazon.com/dp/B08ABC1234');
    });
    
    it('should canonicalize Amazon URL with product title slug', () => {
      const url = 'https://www.amazon.com/Brake-Pads-Front-Set-Toyota/dp/B08ABC1234/ref=sr_1_1';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://www.amazon.com/dp/B08ABC1234');
    });
    
    it('should canonicalize Amazon URL with /gp/product/<ASIN>', () => {
      const url = 'https://www.amazon.com/gp/product/B08XYZ5678?psc=1';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://www.amazon.com/dp/B08XYZ5678');
    });
    
    it('should canonicalize long Amazon URL with tracking params', () => {
      const url = 'https://www.amazon.com/dp/B08ABC1234?utm_source=google&utm_campaign=test&pd_rd_i=B08ABC1234&pd_rd_r=abc&pd_rd_w=xyz&ref_=pd_gw_unk';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://www.amazon.com/dp/B08ABC1234');
    });
    
    it('should handle Amazon URL with asin query param', () => {
      const url = 'https://www.amazon.com/product?asin=B09DEF7890';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://www.amazon.com/dp/B09DEF7890');
    });
    
    it('should fallback to tracking cleanup if no ASIN found', () => {
      const url = 'https://www.amazon.com/deals?utm_source=newsletter';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://www.amazon.com/deals');
      assert.ok(!result.includes('utm_source'));
    });
    
    // Pre-Phase 3: Test international Amazon domains
    it('should preserve amazon.de hostname', () => {
      const url = 'https://www.amazon.de/dp/B08ABC1234?utm_source=google';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://www.amazon.de/dp/B08ABC1234');
      assert.ok(result.includes('amazon.de'), 'Should preserve .de domain');
    });
    
    it('should preserve amazon.co.uk hostname', () => {
      const url = 'https://www.amazon.co.uk/Brake-Pads/dp/B08XYZ5678/ref=sr_1_1?utm_campaign=test';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://www.amazon.co.uk/dp/B08XYZ5678');
      assert.ok(result.includes('amazon.co.uk'), 'Should preserve .co.uk domain');
    });
    
    it('should preserve amazon.fr hostname', () => {
      const url = 'https://www.amazon.fr/gp/product/B09DEF7890?psc=1&ref_=nav_signin';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://www.amazon.fr/dp/B09DEF7890');
      assert.ok(result.includes('amazon.fr'), 'Should preserve .fr domain');
    });
    
    it('should preserve amazon.co.jp hostname', () => {
      const url = 'https://www.amazon.co.jp/dp/B07GHI3456?utm_source=google';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://www.amazon.co.jp/dp/B07GHI3456');
      assert.ok(result.includes('amazon.co.jp'), 'Should preserve .co.jp domain');
    });
    
    // Affiliate parameter preservation tests
    it('should preserve Amazon affiliate tag parameter', () => {
      const url = 'https://www.amazon.com/dp/B08ABC1234?tag=carparts02e-20';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://www.amazon.com/dp/B08ABC1234?tag=carparts02e-20');
      assert.ok(result.includes('tag=carparts02e-20'), 'Should preserve tag');
    });
    
    it('should preserve affiliate tag while removing tracking params', () => {
      const url = 'https://www.amazon.com/Brake-Pads/dp/B08ABC1234?tag=carparts02e-20&utm_source=google&ref=sr_1_1&pd_rd_i=B08ABC1234';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://www.amazon.com/dp/B08ABC1234?tag=carparts02e-20');
      assert.ok(result.includes('tag=carparts02e-20'), 'Should preserve tag');
      assert.ok(!result.includes('utm_source'), 'Should remove utm_source');
      assert.ok(!result.includes('ref'), 'Should remove ref');
      assert.ok(!result.includes('pd_rd_i'), 'Should remove pd_rd_i');
    });
    
    it('should handle Amazon URL without affiliate tag', () => {
      const url = 'https://www.amazon.com/dp/B08ABC1234?utm_source=google';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://www.amazon.com/dp/B08ABC1234');
      assert.ok(!result.includes('utm_source'), 'Should remove utm_source');
    });
    
    it('should preserve affiliate tag on international Amazon domains', () => {
      const url = 'https://www.amazon.de/dp/B08ABC1234?tag=carparts-de-21&utm_campaign=test';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://www.amazon.de/dp/B08ABC1234?tag=carparts-de-21');
      assert.ok(result.includes('tag=carparts-de-21'), 'Should preserve tag');
      assert.ok(!result.includes('utm_campaign'), 'Should remove utm_campaign');
    });
  });
  
  describe('Other URLs (fallback)', () => {
    it('should remove tracking params from unknown domains', () => {
      const url = 'https://example.com/product?id=123&utm_source=facebook&utm_campaign=spring';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://example.com/product?id=123');
    });
    
    it('should preserve non-tracking params', () => {
      const url = 'https://shop.example.com/items?category=auto&page=2&utm_medium=email';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://shop.example.com/items?category=auto&page=2');
    });
    
    it('should handle URLs without query params', () => {
      const url = 'https://store.com/brake-pads/front';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://store.com/brake-pads/front');
    });
    
    it('should remove all tracking params if no other params exist', () => {
      const url = 'https://store.com/product?utm_source=google&fbclid=abc123';
      const result = formatUrlForWhatsapp(url);
      assert.strictEqual(result, 'https://store.com/product');
    });
    
    it('should preserve affiliate params even on non-Amazon/eBay domains', () => {
      const url = 'https://example.com/product?id=123&tag=affiliate-20&campid=5339128789&utm_source=google';
      const result = formatUrlForWhatsapp(url);
      assert.ok(result.includes('tag=affiliate-20'), 'Should preserve tag');
      assert.ok(result.includes('campid=5339128789'), 'Should preserve campid');
      assert.ok(result.includes('id=123'), 'Should preserve regular params');
      assert.ok(!result.includes('utm_source'), 'Should remove utm_source');
    });
  });
  
  describe('Edge cases', () => {
    it('should handle null gracefully', () => {
      const result = formatUrlForWhatsapp(null);
      assert.strictEqual(result, null);
    });
    
    it('should handle undefined gracefully', () => {
      const result = formatUrlForWhatsapp(undefined);
      assert.strictEqual(result, undefined);
    });
    
    it('should handle empty string', () => {
      const result = formatUrlForWhatsapp('');
      assert.strictEqual(result, '');
    });
    
    it('should handle invalid URL gracefully', () => {
      const invalidUrl = 'not-a-valid-url';
      const result = formatUrlForWhatsapp(invalidUrl);
      assert.strictEqual(result, invalidUrl);
    });
    
    it('should handle malformed URL gracefully', () => {
      const malformed = 'http://';
      const result = formatUrlForWhatsapp(malformed);
      assert.strictEqual(result, malformed);
    });
  });
  
  describe('ASIN validation', () => {
    it('should only match valid 10-character ASINs', () => {
      // Valid ASIN
      const validUrl = 'https://www.amazon.com/dp/B08ABC1234';
      assert.strictEqual(formatUrlForWhatsapp(validUrl), 'https://www.amazon.com/dp/B08ABC1234');
      
      // Invalid ASIN (too short) - falls back to tracking cleanup
      const shortUrl = 'https://www.amazon.com/dp/B08ABC?utm_source=test';
      const shortResult = formatUrlForWhatsapp(shortUrl);
      assert.strictEqual(shortResult, 'https://www.amazon.com/dp/B08ABC');
      assert.ok(!shortResult.includes('utm_source'), 'Should remove tracking params in fallback');
      
      // URL with 12-char ASIN extracts first 10 chars (matches B08ABC1234)
      const longUrl = 'https://www.amazon.com/dp/B08ABC123456?utm_source=test';
      const longResult = formatUrlForWhatsapp(longUrl);
      assert.strictEqual(longResult, 'https://www.amazon.com/dp/B08ABC1234');
      assert.ok(!longResult.includes('utm_source'), 'Should remove tracking params');
    });
  });
  
  describe('itemId validation', () => {
    it('should only match numeric eBay item IDs', () => {
      // Valid numeric itemId
      const validUrl = 'https://www.ebay.com/itm/123456789';
      assert.strictEqual(formatUrlForWhatsapp(validUrl), 'https://www.ebay.com/itm/123456789');
      
      // Invalid non-numeric itemId - falls back to tracking cleanup
      const invalidUrl = 'https://www.ebay.com/itm/abc123xyz?utm_source=test';
      const result = formatUrlForWhatsapp(invalidUrl);
      // Should fallback to tracking cleanup (keeps path, removes tracking params)
      assert.strictEqual(result, 'https://www.ebay.com/itm/abc123xyz');
      assert.ok(!result.includes('utm_source'), 'Should remove tracking params in fallback');
    });
  });
  
});

describe('shortenUrl', () => {
  it('should be an alias for formatUrlForWhatsapp', () => {
    const url = 'https://www.amazon.com/dp/B08ABC1234?utm_source=test';
    const result = shortenUrl(url);
    assert.strictEqual(result, 'https://www.amazon.com/dp/B08ABC1234');
  });
});

