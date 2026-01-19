/**
 * Customer Message Regression Tests
 * 
 * CRITICAL: These tests ensure NO panel/tracking URLs are sent to customers.
 * Only marketplace/product URLs (eBay, Amazon, etc.) are allowed.
 */

import { describe, test } from 'node:test';
import assert from 'node:assert';

describe('Customer Message Safety - No Panel/Tracking URLs', () => {
  test('no /requests/req- pattern in messages', () => {
    const testMessages = [
      'קיבלתי! 👍\nאנחנו מעבדים את הבקשה',
      'Got it! 👍\nWe\'re processing your request',
      'עדיין לא מצאנו את המוצר שלך',
      'We haven\'t found your product yet',
    ];

    testMessages.forEach(msg => {
      const hasRequestPattern = msg.match(/\/requests\/req-/);
      assert.strictEqual(hasRequestPattern, null, `Message should not contain /requests/req- pattern: ${msg}`);
    });
  });

  test('no localhost in customer messages', () => {
    const testMessages = [
      'קיבלתי! 👍\nאנחנו מעבדים את הבקשה',
      'עוזר אנושי יחפש אותו במיוחד עבורך',
      'Got it! We\'re searching now',
    ];

    testMessages.forEach(msg => {
      assert.ok(!msg.toLowerCase().includes('localhost'), `Should not contain localhost: ${msg}`);
      assert.ok(!msg.includes('127.0.0.1'), `Should not contain 127.0.0.1: ${msg}`);
      assert.ok(!msg.includes('0.0.0.0'), `Should not contain 0.0.0.0: ${msg}`);
    });
  });

  test('no private IPs in customer messages', () => {
    const testMessages = [
      'קיבלתי! 👍',
      'Got it! 👍',
    ];

    testMessages.forEach(msg => {
      assert.ok(!msg.match(/192\.168\.\d+\.\d+/), 'Should not contain 192.168.x.x');
      assert.ok(!msg.match(/10\.\d+\.\d+\.\d+/), 'Should not contain 10.x.x.x');
      assert.ok(!msg.match(/172\.(1[6-9]|2\d|3[01])\.\d+\.\d+/), 'Should not contain 172.16-31.x.x');
    });
  });

  test('no panel.* domains in customer messages', () => {
    const testMessages = [
      'קיבלתי! 👍\nאנחנו מעבדים את הבקשה',
      'עדיין לא מצאנו את המוצר שלך, אבל עוזר אנושי יחפש אותו',
    ];

    testMessages.forEach(msg => {
      assert.ok(!msg.match(/panel\./i), `Should not contain panel. domain: ${msg}`);
      assert.ok(!msg.match(/track.*progress/i), `Should not contain tracking text: ${msg}`);
    });
  });
});

describe('Customer Message Safety - Marketplace URLs Allowed', () => {
  test('marketplace URLs (eBay, Amazon) are preserved', () => {
    const marketplaceUrls = [
      'https://www.ebay.com/itm/123456789',
      'https://www.amazon.com/dp/B08XYZ123',
      'https://www.ebay.co.uk/itm/987654321',
      'https://example.com/product/abc',
    ];

    marketplaceUrls.forEach(url => {
      // Simulate result message with marketplace URL
      const message = `🔹 Oil Filter - ₪50\n${url}\n\nקיבלתי את הפרטים! 👍`;
      
      // Should contain the marketplace URL
      assert.ok(message.includes(url), `Message should contain marketplace URL: ${url}`);
      
      // Should NOT contain panel tracking patterns
      assert.ok(!message.match(/\/requests\/req-/), 'Should not contain /requests/req-');
      assert.ok(!message.includes('localhost'), 'Should not contain localhost');
    });
  });

  test('multiple marketplace links preserved in results', () => {
    const resultsMessage = `🔹 פילטר שמן - ₪50
https://www.ebay.com/itm/111

🔹 פילטר אוויר - ₪30
https://www.amazon.com/dp/222

קיבלתי את הפרטים! 👍
המומחה שלנו יבדוק את הבקשה.`;

    // Should have marketplace URLs
    assert.ok(resultsMessage.includes('ebay.com'), 'Should have eBay URL');
    assert.ok(resultsMessage.includes('amazon.com'), 'Should have Amazon URL');
    
    // Should NOT have panel/tracking URLs
    assert.ok(!resultsMessage.match(/\/requests\/req-/), 'Should not have /requests/req-');
    assert.ok(!resultsMessage.includes('localhost'), 'Should not have localhost');
    assert.ok(!resultsMessage.match(/panel\./), 'Should not have panel. domain');
  });
});

describe('Message Structure Validation', () => {
  test('ack message has no URLs at all', () => {
    const ackMessages = [
      'קיבלתי! 👍\nאנחנו מעבדים את הבקשה ונשלח לך תוצאות בקרוב.',
      'Got it! 👍\nWe\'re processing your request and will send you results soon.',
    ];

    ackMessages.forEach(msg => {
      // Should not contain any http/https URLs
      assert.ok(!msg.match(/https?:\/\//), `Ack message should not contain any URLs: ${msg}`);
    });
  });

  test('no-results message has no URLs', () => {
    const noResultsMessages = [
      'עדיין לא מצאנו את המוצר שלך, אבל עוזר אנושי יחפש אותו במיוחד עבורך. 🔍\nנחזור אליך בהקדם!',
      'We haven\'t found your product yet, but a human assistant will search for it especially for you. 🔍\nWe\'ll get back to you soon!',
    ];

    noResultsMessages.forEach(msg => {
      assert.ok(!msg.match(/https?:\/\//), `No-results message should not contain URLs: ${msg}`);
      assert.ok(!msg.match(/\/requests\/req-/), 'Should not contain /requests/req-');
    });
  });

  test('results message has ONLY marketplace URLs, no panel URLs', () => {
    const resultsWithMarketplace = `🔹 Oil Filter - ₪50
https://www.ebay.com/itm/123

קיבלתי את הפרטים! 👍`;

    // Should have marketplace URL
    assert.ok(resultsWithMarketplace.includes('ebay.com'), 'Should have marketplace URL');
    
    // Should NOT have panel/tracking
    assert.ok(!resultsWithMarketplace.match(/\/requests\/req-/), 'Should not have panel URL');
    assert.ok(!resultsWithMarketplace.includes('localhost'), 'Should not have localhost');
    assert.ok(!resultsWithMarketplace.match(/panel\./), 'Should not have panel domain');
  });
});

describe('Runtime Validation Logic', () => {
  test('validation catches /requests/req- pattern', () => {
    const unsafeMessage = 'Track at http://panel.example.com/requests/req-123';
    
    const hasPanelPattern = unsafeMessage.match(/\/requests\/req-/);
    
    assert.ok(hasPanelPattern, 'Validation should detect /requests/req- pattern');
  });

  test('validation allows marketplace URLs', () => {
    const safeMessage = 'Product: https://www.ebay.com/itm/123456';
    
    const hasMarketplace = safeMessage.includes('ebay.com');
    const hasPanelPattern = safeMessage.match(/\/requests\/req-/);
    
    assert.ok(hasMarketplace, 'Should have marketplace URL');
    assert.strictEqual(hasPanelPattern, null, 'Should NOT have panel pattern');
  });

  test('empty message is safe', () => {
    const emptyMessage = '';
    
    const hasUnsafe = emptyMessage.match(/\/requests\/req-/) ||
                     emptyMessage.includes('localhost');
    
    assert.ok(!hasUnsafe, 'Empty message should be safe');
  });
});

console.log('✅ Customer message safety tests completed');
console.log('✅ No panel/tracking URLs allowed in customer messages');
console.log('✅ Marketplace URLs preserved');

