/**
 * Tests for n8n Client: Robust Response Parsing
 * 
 * Verifies:
 * - Leading `=` is stripped from response
 * - Non-JSON responses are handled gracefully
 * - Response metadata is logged for debugging
 */

import { searchParts } from '../integrations/n8n/client.js';
import config from '../config/runtimeEnv.js';

// Mock config
jest.mock('../config/runtimeEnv.js');

// Mock global fetch
global.fetch = jest.fn();

describe('n8n Client: Leading = Response Parsing', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    
    config.n8n = {
      webhookUrl: 'https://n8n.example.com/webhook',
      authToken: 'test-token',
      timeoutMs: 5000,
      retryCount: 0, // No retries for faster tests
      retryDelayMs: 1000,
    };
  });

  test('should strip leading = from response body', async () => {
    const mockResponse = {
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'application/json']]),
      text: jest.fn().mockResolvedValue('={"success":true,"urls":["https://example.com"],"count":1}'),
      json: jest.fn(),
    };

    global.fetch.mockResolvedValue(mockResponse);

    const result = await searchParts({ searchline: 'brake pads', car_type: 'Toyota Corolla 2020' }, 'req123');

    expect(result.success).toBe(true);
    expect(result.urls).toHaveLength(1);
    expect(result.urls[0]).toBe('https://example.com');
    expect(result.count).toBe(1);
  });

  test('should handle valid JSON without leading =', async () => {
    const mockResponse = {
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'application/json']]),
      text: jest.fn().mockResolvedValue('{"success":true,"urls":[],"count":0}'),
      json: jest.fn(),
    };

    global.fetch.mockResolvedValue(mockResponse);

    const result = await searchParts({ searchline: 'oil filter', car_type: 'KIA Sportage 2019' }, 'req456');

    expect(result.success).toBe(true);
    expect(result.urls).toEqual([]);
    expect(result.count).toBe(0);
  });

  test('should return INVALID_RESPONSE for non-JSON body', async () => {
    const mockResponse = {
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html']]),
      text: jest.fn().mockResolvedValue('<html><body>Error</body></html>'),
      json: jest.fn(),
    };

    global.fetch.mockResolvedValue(mockResponse);

    const result = await searchParts({ searchline: 'brake', car_type: 'MAZDA CX-5 2021' }, 'req789');

    expect(result.success).toBe(false);
    expect(result.errorCode).toBe('INVALID_RESPONSE');
    expect(result.errorMessage).toContain('Invalid JSON response');
  });

  test('should return INVALID_RESPONSE for malformed JSON after stripping =', async () => {
    const mockResponse = {
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'application/json']]),
      text: jest.fn().mockResolvedValue('={"success":true,"results":'), // Incomplete JSON
      json: jest.fn(),
    };

    global.fetch.mockResolvedValue(mockResponse);

    const result = await searchParts({ searchline: 'filter', car_type: 'HONDA Civic 2018' }, 'req999');

    expect(result.success).toBe(false);
    expect(result.errorCode).toBe('INVALID_RESPONSE');
  });

  test('should log response metadata for debugging', async () => {
    const consoleLogSpy = jest.spyOn(console, 'log').mockImplementation();

    const mockResponse = {
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'application/json; charset=utf-8']]),
      text: jest.fn().mockResolvedValue('{"success":true,"results":[]}'),
      json: jest.fn(),
    };

    global.fetch.mockResolvedValue(mockResponse);

    await searchParts({ searchline: 'tire', car_type: 'TOYOTA Yaris 2020' }, 'req111');

    expect(consoleLogSpy).toHaveBeenCalledWith(
      expect.stringContaining('[N8N] Response metadata:')
    );
    expect(consoleLogSpy).toHaveBeenCalledWith(
      expect.stringContaining('status=200')
    );
    expect(consoleLogSpy).toHaveBeenCalledWith(
      expect.stringContaining('content-type=')
    );

    consoleLogSpy.mockRestore();
  });

  test('should handle HTTP error status gracefully', async () => {
    const mockResponse = {
      ok: false,
      status: 500,
      statusText: 'Internal Server Error',
      headers: new Map([['content-type', 'text/plain']]),
      text: jest.fn().mockResolvedValue('Server error occurred'),
      json: jest.fn(),
    };

    global.fetch.mockResolvedValue(mockResponse);

    const result = await searchParts({ searchline: 'bumper', car_type: 'NISSAN Qashqai 2022' }, 'req222');

    expect(result.success).toBe(false);
    expect(result.errorCode).toBe('NETWORK');
    expect(result.errorMessage).toContain('HTTP 500');
  });

  test('should handle NEW contract with urls and count', async () => {
    const mockResponse = {
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'application/json']]),
      text: jest.fn().mockResolvedValue('{"success":true,"urls":["https://example.com/1","https://example.com/2","https://example.com/3"],"count":3}'),
      json: jest.fn(),
    };

    global.fetch.mockResolvedValue(mockResponse);

    const result = await searchParts({ searchline: 'brake pads', car_type: 'Honda Civic 2020' }, 'req333');

    expect(result.success).toBe(true);
    expect(result.urls).toHaveLength(3);
    expect(result.count).toBe(3);
    expect(result.urls[0]).toBe('https://example.com/1');
  });

  test('should handle success=false in NEW contract', async () => {
    const mockResponse = {
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'application/json']]),
      text: jest.fn().mockResolvedValue('{"success":false,"urls":[],"count":0}'),
      json: jest.fn(),
    };

    global.fetch.mockResolvedValue(mockResponse);

    const result = await searchParts({ searchline: 'filter', car_type: 'MAZDA CX-5 2021' }, 'req444');

    expect(result.success).toBe(false);
    expect(result.urls).toEqual([]);
    expect(result.count).toBe(0);
  });

  test('should handle LEGACY contract with results[] for backward compatibility', async () => {
    const mockResponse = {
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'application/json']]),
      text: jest.fn().mockResolvedValue('{"success":true,"results":[{"title":"Brake Pads","url":"https://example.com/brake"}]}'),
      json: jest.fn(),
    };

    global.fetch.mockResolvedValue(mockResponse);

    const result = await searchParts({ searchline: 'brakes', car_type: 'Toyota Yaris 2020' }, 'req555');

    expect(result.success).toBe(true);
    expect(result.results).toHaveLength(1);
    expect(result.urls).toHaveLength(1); // Derived from results
    expect(result.urls[0]).toBe('https://example.com/brake');
  });
});

