/**
 * Tests for Clean English Normalization in Pre-Handoff Service
 * 
 * Verifies:
 * - car_type contains ONLY English (no Hebrew)
 * - searchline is properly translated
 * - i18n messages are language-specific
 */

import { executePreHandoff } from '../services/preHandoff.service.js';
import * as n8nClient from '../integrations/n8n/client.js';
import config from '../config/runtimeEnv.js';
import { getMessage } from '../i18n/index.js';

// Mock dependencies
jest.mock('../integrations/n8n/client.js');
jest.mock('../config/runtimeEnv.js');
jest.mock('../i18n/index.js');
jest.mock('../reports/i18n/translator.js', () => ({
  translateMake: jest.fn((text) => {
    // Simulate Hebrew -> English translation
    // Handle both full text and first-word-only retries
    const makeMap = {
      'קיה': 'KIA',
      'קיה סלובקיה': 'קיה סלובקיה', // Pass through with location suffix (triggers retry)
      'טויוטה': 'TOYOTA',
      'מאזדה': 'MAZDA',
    };
    return Promise.resolve(makeMap[text] || text);
  }),
  translatePart: jest.fn((text) => {
    // Simulate Hebrew -> English translation
    const partMap = {
      'בלמים': 'brakes',
      'פילטר שמן': 'oil filter',
    };
    return Promise.resolve(partMap[text] || text);
  }),
  normalizeModel: jest.fn((text) => Promise.resolve(text)),
}));
jest.mock('../reports/i18n/normalize.js', () => ({
  normalizeSpaces: jest.fn((text) => text?.trim() || ''),
}));
jest.mock('../utils/requestId.js', () => ({
  shortId: jest.fn(() => 'test1234'),
}));

describe('Pre-Handoff Service: Clean English Normalization', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    
    // Default: n8n enabled
    config.n8n = {
      webhookUrl: 'https://n8n.example.com/webhook',
      authToken: 'test-token',
      timeoutMs: 15000,
      retryCount: 1,
      retryDelayMs: 2000,
    };
    config.isDev = true;
    
    // Default: getMessage returns test strings
    getMessage.mockImplementation((lang, key) => {
      if (key === 'noResultsHumanFollowup') {
        return lang === 'he' 
          ? 'לא מצאתי את החלק...' 
          : 'We didn\'t find the part...';
      }
      return 'test message';
    });
  });

  describe('car_type English Normalization', () => {
    test('should strip Hebrew make and return English', async () => {
      const user = {
        phone: '972501234567',
        language: 'he',
        lastVehicle: {
          make: 'קיה סלובקיה', // Hebrew "KIA Slovakia"
          model: 'Sportage',
          year: 2017,
        },
      };

      n8nClient.searchParts.mockResolvedValue({
        success: true,
        urls: [],
        count: 0,
        results: [],
        meta: { durationMs: 100, attempts: 1 },
      });

      const result = await executePreHandoff(user, 'בלמים', 'req123');

      // Verify car_type contains NO Hebrew
      expect(result.normalized.car_type).not.toMatch(/[\u0590-\u05FF]/);
      expect(result.normalized.car_type).toContain('KIA');
      expect(result.normalized.car_type).toContain('Sportage');
      expect(result.normalized.car_type).toContain('2017');
    });

    test('should use makeEn/modelEn if available', async () => {
      const user = {
        phone: '972501234567',
        language: 'he',
        lastVehicle: {
          make: 'קיה', // Hebrew
          makeEn: 'KIA', // English from GOV API
          model: 'Sportage',
          modelEn: 'Sportage',
          year: 2020,
        },
      };

      n8nClient.searchParts.mockResolvedValue({
        success: true,
        urls: ['https://example.com/1'],
        count: 1,
        results: [{ title: 'Brake Pads', url: 'https://example.com/1', price: '$50' }],
        meta: { durationMs: 100, attempts: 1 },
      });

      const result = await executePreHandoff(user, 'brake pads', 'req123');

      expect(result.normalized.car_type).toBe('KIA Sportage 2020');
      expect(result.normalized.car_type).not.toMatch(/[\u0590-\u05FF]/);
    });

    test('should fallback to UNKNOWN if Hebrew cannot be removed', async () => {
      const user = {
        phone: '972501234567',
        language: 'he',
        lastVehicle: {
          make: 'עברית', // Unknown Hebrew make (not in dict)
          model: 'Model',
          year: 2018,
        },
      };

      n8nClient.searchParts.mockResolvedValue({
        success: true,
        urls: [],
        count: 0,
        results: [],
        meta: { durationMs: 100, attempts: 1 },
      });

      const result = await executePreHandoff(user, 'part', 'req123');

      // Should not contain Hebrew
      expect(result.normalized.car_type).not.toMatch(/[\u0590-\u05FF]/);
    });
  });

  describe('i18n Message Selection', () => {
    test('should use Hebrew message for Hebrew user when NO_RESULTS', async () => {
      const user = {
        phone: '972501234567',
        language: 'he',
        lastVehicle: {
          make: 'TOYOTA',
          model: 'Corolla',
          year: 2019,
        },
      };

      n8nClient.searchParts.mockResolvedValue({
        success: true,
        results: [], // No results
        meta: { durationMs: 100, attempts: 1 },
      });

      const result = await executePreHandoff(user, 'oil filter', 'req123');

      expect(result.status).toBe('no_results');
      expect(result.customerNotified).toBe(true);
      expect(result.customerMessageKey).toBe('noResultsHumanFollowup');
      expect(getMessage).toHaveBeenCalledWith('he', 'noResultsHumanFollowup', {});
      expect(result.customerMessageText).toBe('לא מצאתי את החלק...');
    });

    test('should use English message for English user when NO_RESULTS', async () => {
      const user = {
        phone: '972501234567',
        language: 'en',
        lastVehicle: {
          make: 'MAZDA',
          model: 'CX-5',
          year: 2021,
        },
      };

      n8nClient.searchParts.mockResolvedValue({
        success: true,
        results: [], // No results
        meta: { durationMs: 100, attempts: 1 },
      });

      const result = await executePreHandoff(user, 'air filter', 'req123');

      expect(result.status).toBe('no_results');
      expect(getMessage).toHaveBeenCalledWith('en', 'noResultsHumanFollowup', {});
      expect(result.customerMessageText).toBe('We didn\'t find the part...');
    });

    test('should default to Hebrew if user.language is missing', async () => {
      const user = {
        phone: '972501234567',
        language: null, // Missing language
        lastVehicle: {
          make: 'KIA',
          model: 'Sportage',
          year: 2018,
        },
      };

      n8nClient.searchParts.mockResolvedValue({
        success: false,
        errorCode: 'TIMEOUT',
        meta: { durationMs: 15000, attempts: 1 },
      });

      const result = await executePreHandoff(user, 'brakes', 'req123');

      expect(result.status).toBe('failed');
      expect(getMessage).toHaveBeenCalledWith('he', 'noResultsHumanFollowup', {});
    });

    test('should NEVER send Spanish message', async () => {
      const user = {
        phone: '972501234567',
        language: 'he',
        lastVehicle: { make: 'TOYOTA', model: 'Yaris', year: 2020 },
      };

      n8nClient.searchParts.mockResolvedValue({
        success: true,
        urls: [],
        count: 0,
        results: [],
        meta: { durationMs: 100, attempts: 1 },
      });

      const result = await executePreHandoff(user, 'filter', 'req123');

      // Should NOT contain Spanish text
      expect(result.customerMessageText).not.toContain('No hemos encontrado');
      expect(result.customerMessageText).not.toContain('articulo deseado');
    });
  });

  describe('Forced NO_RESULTS Testing', () => {
    test('should simulate NO_RESULTS when N8N_FORCE_NO_RESULTS_DEV=true', async () => {
      process.env.N8N_FORCE_NO_RESULTS_DEV = 'true';

      const user = {
        phone: '972501234567',
        language: 'he',
        lastVehicle: { make: 'HYUNDAI', model: 'Tucson', year: 2022 },
      };

      const result = await executePreHandoff(user, 'windshield', 'req123');

      expect(result.status).toBe('no_results');
      expect(result.resultsCount).toBe(0);
      expect(result.customerNotified).toBe(true);
      expect(result.meta.forced).toBe(true);
      expect(result.meta.durationMs).toBe(0);
      
      // Should NOT call n8n
      expect(n8nClient.searchParts).not.toHaveBeenCalled();

      delete process.env.N8N_FORCE_NO_RESULTS_DEV;
    });

    test('should work normally when N8N_FORCE_NO_RESULTS_DEV is not set', async () => {
      delete process.env.N8N_FORCE_NO_RESULTS_DEV;

      const user = {
        phone: '972501234567',
        language: 'he',
        lastVehicle: { make: 'NISSAN', model: 'Qashqai', year: 2021 },
      };

      n8nClient.searchParts.mockResolvedValue({
        success: true,
        urls: ['https://example.com/1'],
        count: 1,
        results: [{ title: 'Filter', url: 'https://example.com/1' }],
        meta: { durationMs: 200, attempts: 1 },
      });

      const result = await executePreHandoff(user, 'filter', 'req123');

      expect(result.status).toBe('success_with_results');
      expect(n8nClient.searchParts).toHaveBeenCalled();
      expect(result.meta.forced).toBeUndefined();
    });
  });
});

