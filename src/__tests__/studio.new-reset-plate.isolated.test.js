/**
 * Isolated Test: "New → plate must be sent twice" Bug Prevention
 * 
 * Fast, deterministic test with NO external dependencies:
 * - No MongoDB required
 * - No network calls
 * - No Docker/testcontainers
 * - All dependencies mocked
 * 
 * This test verifies that after sending "New" to reset state to idle,
 * a valid plate sent immediately afterward is processed in one go.
 * 
 * Run with: npm test -- src/__tests__/studio.new-reset-plate.isolated.test.js
 */

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import { handleStudioMessage, handleIdle } from '../services/studio.conversation.service.js';

describe('Studio "New" → Immediate Plate Processing (Isolated)', () => {
  const TEST_PHONE = '+972501234567';
  
  // Mock User model with in-memory storage
  let mockUserStorage = new Map();
  let userIdCounter = 1;
  
  const createMockUserModel = () => {
    return {
      findOne: async ({ phone }) => {
        return mockUserStorage.get(phone) || null;
      },
      
      create: async (userData) => {
        const user = {
          _id: `user_${userIdCounter++}`,
          phone: userData.phone,
          language: userData.language || 'he',
          state: userData.state || 'idle',
          mode: userData.mode || 'bot',
          lastPlate: userData.lastPlate || null,
          lastVehicle: userData.lastVehicle || null,
          
          save: async function() {
            mockUserStorage.set(this.phone, this);
            return this;
          },
          
          upsertVehicle: function(vehicleData) {
            // Mock implementation - just mark it as called
            this._upsertVehicleCalled = true;
            this._upsertVehicleData = vehicleData;
          }
        };
        
        mockUserStorage.set(user.phone, user);
        return user;
      }
    };
  };
  
  // Mock vehicle service - returns stable { found, vehicle } shape
  let vehicleLookupCallCount = 0;
  const createMockVehicleService = () => {
    return async (plate) => {
      vehicleLookupCallCount++;
      
      // Mock successful lookup for "1234567"
      if (plate === '1234567') {
        return {
          found: true,
          vehicle: {
            licenseNumber: '1234567',
            make: 'TOYOTA',
            model: 'Corolla',
            year: 2020,
            color: 'White',
            vin: 'ABC123',
            engine: 'XYZ'
          }
        };
      }
      
      // Mock not found - returns found: false with DTO containing null fields
      return {
        found: false,
        vehicle: {
          licenseNumber: plate,
          make: null,
          model: null,
          year: null,
          color: null,
          vin: null,
          engine: null
        }
      };
    };
  };
  
  beforeEach(() => {
    // Reset state before each test
    mockUserStorage.clear();
    userIdCounter = 1;
    vehicleLookupCallCount = 0;
  });
  
  describe('Critical Bug Scenario: "New" → valid plate', () => {
    
    it('should process plate immediately after "New" reset (single round-trip)', async () => {
      console.log('\n🧪 Test: New → immediate plate processing (isolated)');
      
      const mockUserModel = createMockUserModel();
      const mockVehicleService = createMockVehicleService();
      
      // STEP 1: Create user with existing state (simulating user who was mid-conversation)
      const user = await mockUserModel.create({
        phone: TEST_PHONE,
        language: 'he',
        state: 'awaiting_part_for_saved_car',
        mode: 'bot',
        lastPlate: '9999999',
        lastVehicle: {
          plate: '9999999',
          make: 'HONDA',
          model: 'Civic',
          year: 2018,
          color: 'Blue'
        }
      });
      
      console.log(`   ✓ Step 1: User created (state: ${user.state}, lastPlate: ${user.lastPlate})`);
      
      // STEP 2: User sends "New" to reset
      const resetResult = await handleStudioMessage(
        TEST_PHONE,
        'New',
        'test-req-1',
        { vehicleService: mockVehicleService, userModel: mockUserModel }
      );
      
      // Get user after reset
      const userAfterReset = await mockUserModel.findOne({ phone: TEST_PHONE });
      
      console.log(`   ✓ Step 2: "New" sent (state: ${userAfterReset.state})`);
      
      // Verify reset behavior
      assert.strictEqual(userAfterReset.state, 'idle', 
        'After "New", state should be idle');
      assert.strictEqual(userAfterReset.mode, 'bot', 
        'After "New", mode should be bot');
      assert.strictEqual(userAfterReset.lastPlate, null, 
        'After "New", lastPlate should be cleared');
      assert.strictEqual(userAfterReset.lastVehicle, null, 
        'After "New", lastVehicle should be cleared');
      assert.strictEqual(resetResult.handoff, false, 
        'Reset should not trigger handoff');
      assert.ok(resetResult.reply.length > 0, 
        'Reset should return welcome message');
      
      console.log(`   ✓ Step 2 verified: Reset behavior correct`);
      
      // Reset vehicle lookup counter
      vehicleLookupCallCount = 0;
      
      // STEP 3: User immediately sends valid plate "1234567"
      console.log(`   → Step 3: User sends "1234567"`);
      
      const plateResult = await handleStudioMessage(
        TEST_PHONE,
        '1234567',
        'test-req-2',
        { vehicleService: mockVehicleService, userModel: mockUserModel }
      );
      
      // Get user after plate
      const userAfterPlate = await mockUserModel.findOne({ phone: TEST_PHONE });
      
      console.log(`   ✓ Step 3: Plate processed (state: ${userAfterPlate.state})`);
      
      // 🎯 CRITICAL ASSERTIONS - Validate the bug fix
      
      // Assert 1: State should transition from idle to awaiting_part_for_new_car
      assert.strictEqual(
        userAfterPlate.state,
        'awaiting_part_for_new_car',
        '❌ BUG: State should be awaiting_part_for_new_car (plate processed immediately)'
      );
      
      // Assert 2: Plate should be saved
      assert.strictEqual(
        userAfterPlate.lastPlate,
        '1234567',
        '❌ BUG: Plate should be saved'
      );
      
      // Assert 3: Vehicle should be saved
      assert.ok(
        userAfterPlate.lastVehicle,
        '❌ BUG: Vehicle should be saved'
      );
      assert.strictEqual(
        userAfterPlate.lastVehicle.make,
        'TOYOTA',
        'Vehicle make should match'
      );
      assert.strictEqual(
        userAfterPlate.lastVehicle.model,
        'Corolla',
        'Vehicle model should match'
      );
      
      // Assert 4: Vehicle lookup called exactly once
      assert.strictEqual(
        vehicleLookupCallCount,
        1,
        'Vehicle lookup should be called exactly once'
      );
      
      // Assert 5: Reply contains vehicle info (not generic "send plate" prompt)
      const hasVehicleInfo = plateResult.reply.includes('רכב') || 
                             plateResult.reply.includes('TOYOTA') ||
                             plateResult.reply.includes('Corolla');
      assert.ok(
        hasVehicleInfo,
        '❌ BUG: Reply should contain vehicle info, not generic prompt'
      );
      
      // Assert 6: No handoff
      assert.strictEqual(
        plateResult.handoff,
        false,
        'Normal plate processing should not trigger handoff'
      );
      
      console.log('   ✅ All assertions passed: Plate processed in one round-trip!');
    });
    
    it('should handle invalid plate after "New" reset', async () => {
      console.log('\n🧪 Test: New → invalid plate (isolated)');
      
      const mockUserModel = createMockUserModel();
      const mockVehicleService = createMockVehicleService();
      
      // Create user in idle state
      await mockUserModel.create({
        phone: TEST_PHONE,
        language: 'he',
        state: 'idle',
        mode: 'bot'
      });
      
      // Reset counter
      vehicleLookupCallCount = 0;
      
      // Send invalid plate (too short)
      await handleStudioMessage(
        TEST_PHONE,
        '123',
        'test-req-3',
        { vehicleService: mockVehicleService, userModel: mockUserModel }
      );
      
      const user = await mockUserModel.findOne({ phone: TEST_PHONE });
      
      // Should transition to awaiting_plate (to ask for plate)
      assert.strictEqual(
        user.state,
        'awaiting_plate',
        'Invalid plate should transition to awaiting_plate'
      );
      
      // Should not save plate
      assert.strictEqual(
        user.lastPlate,
        null,
        'Invalid plate should not be saved'
      );
      
      // Vehicle lookup should not be called
      assert.strictEqual(
        vehicleLookupCallCount,
        0,
        'Vehicle lookup should not be called for invalid plate'
      );
      
      console.log('   ✅ Invalid plate handled correctly');
    });
    
    it('should handle non-plate text after "New" reset', async () => {
      console.log('\n🧪 Test: New → non-plate text (isolated)');
      
      const mockUserModel = createMockUserModel();
      const mockVehicleService = createMockVehicleService();
      
      // Create user in idle state
      await mockUserModel.create({
        phone: TEST_PHONE,
        language: 'he',
        state: 'idle',
        mode: 'bot'
      });
      
      // Reset counter
      vehicleLookupCallCount = 0;
      
      // Send non-plate text
      await handleStudioMessage(
        TEST_PHONE,
        'hello',
        'test-req-4',
        { vehicleService: mockVehicleService, userModel: mockUserModel }
      );
      
      const user = await mockUserModel.findOne({ phone: TEST_PHONE });
      
      // Should transition to awaiting_plate
      assert.strictEqual(
        user.state,
        'awaiting_plate',
        'Non-plate text should transition to awaiting_plate'
      );
      
      // Should not save anything
      assert.strictEqual(
        user.lastPlate,
        null,
        'Non-plate text should not save plate'
      );
      
      // Vehicle lookup should not be called
      assert.strictEqual(
        vehicleLookupCallCount,
        0,
        'Vehicle lookup should not be called for non-plate text'
      );
      
      console.log('   ✅ Non-plate text handled correctly');
    });
    
    it('should handle plate not found in database', async () => {
      console.log('\n🧪 Test: New → plate not found (isolated)');
      
      const mockUserModel = createMockUserModel();
      const mockVehicleService = createMockVehicleService();
      
      // Create user in idle state
      await mockUserModel.create({
        phone: TEST_PHONE,
        language: 'he',
        state: 'idle',
        mode: 'bot'
      });
      
      // Reset counter
      vehicleLookupCallCount = 0;
      
      // Send valid format but not found plate
      await handleStudioMessage(
        TEST_PHONE,
        '8888888',
        'test-req-5',
        { vehicleService: mockVehicleService, userModel: mockUserModel }
      );
      
      const user = await mockUserModel.findOne({ phone: TEST_PHONE });
      
      // Should transition to awaiting_plate (to retry)
      assert.strictEqual(
        user.state,
        'awaiting_plate',
        'Plate not found should transition to awaiting_plate for retry'
      );
      
      // Should not save plate
      assert.strictEqual(
        user.lastPlate,
        null,
        'Plate should not be saved when not found'
      );
      
      // Vehicle lookup should have been called once
      assert.strictEqual(
        vehicleLookupCallCount,
        1,
        'Vehicle lookup should be attempted once'
      );
      
      console.log('   ✅ Plate not found handled correctly');
    });
  });
  
  describe('handleIdle direct unit tests (isolated)', () => {
    
    it('should process valid plate directly in handleIdle', async () => {
      console.log('\n🧪 Test: handleIdle with valid plate (isolated)');
      
      const mockVehicleService = createMockVehicleService();
      
      // Create mock user
      const user = {
        phone: TEST_PHONE,
        language: 'he',
        state: 'idle',
        mode: 'bot',
        lastPlate: null,
        lastVehicle: null,
        
        save: async function() {
          return this;
        },
        
        upsertVehicle: function(vehicleData) {
          this._upsertVehicleCalled = true;
          this._upsertVehicleData = vehicleData;
        }
      };
      
      // Reset counter
      vehicleLookupCallCount = 0;
      
      // Call handleIdle with valid plate
      const result = await handleIdle(user, '1234567', mockVehicleService);
      
      // Verify state changed
      assert.strictEqual(
        user.state,
        'awaiting_part_for_new_car',
        'State should advance to awaiting_part_for_new_car'
      );
      
      // Verify plate saved
      assert.strictEqual(
        user.lastPlate,
        '1234567',
        'Plate should be saved'
      );
      
      // Verify vehicle saved
      assert.ok(user.lastVehicle, 'Vehicle should be saved');
      assert.strictEqual(user.lastVehicle.make, 'TOYOTA', 'Vehicle make should be saved');
      
      // Verify upsertVehicle called
      assert.ok(user._upsertVehicleCalled, 'upsertVehicle should be called');
      
      // Verify vehicle lookup called
      assert.strictEqual(vehicleLookupCallCount, 1, 'Vehicle lookup should be called once');
      
      // Verify reply contains vehicle info
      const hasVehicleInfo = result.reply.includes('רכב') || 
                             result.reply.includes('TOYOTA');
      assert.ok(hasVehicleInfo, 'Reply should contain vehicle info');
      
      console.log('   ✅ handleIdle processes plate correctly');
    });
    
    it('should ask for plate when message is not a plate', async () => {
      console.log('\n🧪 Test: handleIdle with non-plate (isolated)');
      
      const mockVehicleService = createMockVehicleService();
      
      const user = {
        phone: TEST_PHONE,
        language: 'he',
        state: 'idle',
        mode: 'bot',
        lastPlate: null,
        lastVehicle: null,
        
        save: async function() {
          return this;
        },
        
        upsertVehicle: function() {}
      };
      
      // Reset counter
      vehicleLookupCallCount = 0;
      
      // Call handleIdle with non-plate
      await handleIdle(user, 'hello', mockVehicleService);
      
      // Should transition to awaiting_plate
      assert.strictEqual(
        user.state,
        'awaiting_plate',
        'Should transition to awaiting_plate'
      );
      
      // Should not save plate
      assert.strictEqual(user.lastPlate, null, 'Should not save plate');
      
      // Vehicle lookup should not be called
      assert.strictEqual(
        vehicleLookupCallCount,
        0,
        'Vehicle lookup should not be called'
      );
      
      console.log('   ✅ handleIdle asks for plate correctly');
    });
  });
  
  describe('Regression prevention (isolated)', () => {
    
    it('should maintain all "New" reset behavior', async () => {
      console.log('\n🧪 Test: "New" reset behavior (isolated)');
      
      const mockUserModel = createMockUserModel();
      const mockVehicleService = createMockVehicleService();
      
      // Create user with full state
      await mockUserModel.create({
        phone: TEST_PHONE,
        language: 'he',
        state: 'awaiting_part_for_new_car',
        mode: 'bot',
        lastPlate: '7777777',
        lastVehicle: {
          plate: '7777777',
          make: 'MAZDA',
          model: 'CX-5',
          year: 2021,
          color: 'Red'
        }
      });
      
      // Send "New"
      const result = await handleStudioMessage(
        TEST_PHONE,
        'New',
        'test-req-6',
        { vehicleService: mockVehicleService, userModel: mockUserModel }
      );
      
      const userAfterReset = await mockUserModel.findOne({ phone: TEST_PHONE });
      
      // Verify all fields reset
      assert.strictEqual(userAfterReset.state, 'idle', 'State should reset to idle');
      assert.strictEqual(userAfterReset.mode, 'bot', 'Mode should reset to bot');
      assert.strictEqual(userAfterReset.lastPlate, null, 'lastPlate should be cleared');
      assert.strictEqual(userAfterReset.lastVehicle, null, 'lastVehicle should be cleared');
      assert.strictEqual(result.handoff, false, 'Should not handoff');
      assert.ok(result.reply.length > 0, 'Should return welcome message');
      
      console.log('   ✅ "New" reset behavior fully preserved');
    });
  });
});

