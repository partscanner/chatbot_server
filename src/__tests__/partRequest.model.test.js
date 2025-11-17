import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import mongoose from 'mongoose';
import PartRequest from '../models/PartRequest.js';

/**
 * Unit Tests for PartRequest Model
 * 
 * Tests the PartRequest model schema, validation, and basic operations.
 */

describe('PartRequest Model', () => {
  
  // Mock ObjectIds for user and session
  const mockUserId = new mongoose.Types.ObjectId();
  const mockSessionId = new mongoose.Types.ObjectId();
  
  before(() => {
    console.log('📝 Starting PartRequest model tests...\n');
  });
  
  after(() => {
    console.log('\n✅ PartRequest model tests complete');
  });
  
  it('should create a valid PartRequest with all required fields', () => {
    const validPartRequest = new PartRequest({
      user: mockUserId,
      session: mockSessionId,
      vehicle: {
        plate: '1234567',
        make: 'Toyota',
        model: 'Corolla',
        year: '2018',
        color: 'White',
        isActiveData: true
      },
      partDescription: 'Front brake pads',
      origin: 'whatsapp',
      status: 'pending'
    });
    
    const error = validPartRequest.validateSync();
    
    assert.strictEqual(error, undefined, 'Should not have validation errors');
    assert.strictEqual(validPartRequest.user.toString(), mockUserId.toString(), 'User ID should match');
    assert.strictEqual(validPartRequest.session.toString(), mockSessionId.toString(), 'Session ID should match');
    assert.strictEqual(validPartRequest.vehicle.plate, '1234567', 'Plate should match');
    assert.strictEqual(validPartRequest.partDescription, 'Front brake pads', 'Part description should match');
    assert.strictEqual(validPartRequest.status, 'pending', 'Status should be pending');
    assert.strictEqual(validPartRequest.origin, 'whatsapp', 'Origin should be whatsapp');
  });
  
  it('should have default values for timestamps', () => {
    const partRequest = new PartRequest({
      user: mockUserId,
      session: mockSessionId,
      vehicle: {
        plate: '1234567'
      },
      partDescription: 'Oil filter'
    });
    
    assert.ok(partRequest.createdAt instanceof Date, 'createdAt should be a Date');
    assert.ok(partRequest.updatedAt instanceof Date, 'updatedAt should be a Date');
  });
  
  it('should have default status "pending"', () => {
    const partRequest = new PartRequest({
      user: mockUserId,
      session: mockSessionId,
      vehicle: {
        plate: '1234567'
      },
      partDescription: 'Spark plugs'
    });
    
    assert.strictEqual(partRequest.status, 'pending', 'Default status should be pending');
  });
  
  it('should have default origin "whatsapp"', () => {
    const partRequest = new PartRequest({
      user: mockUserId,
      session: mockSessionId,
      vehicle: {
        plate: '1234567'
      },
      partDescription: 'Air filter'
    });
    
    assert.strictEqual(partRequest.origin, 'whatsapp', 'Default origin should be whatsapp');
  });
  
  it('should fail validation without required user field', () => {
    const invalidPartRequest = new PartRequest({
      session: mockSessionId,
      vehicle: {
        plate: '1234567'
      },
      partDescription: 'Windshield wipers'
    });
    
    const error = invalidPartRequest.validateSync();
    
    assert.ok(error, 'Should have validation error');
    assert.ok(error.errors.user, 'Should have error for user field');
  });
  
  it('should fail validation without required session field', () => {
    const invalidPartRequest = new PartRequest({
      user: mockUserId,
      vehicle: {
        plate: '1234567'
      },
      partDescription: 'Headlight bulbs'
    });
    
    const error = invalidPartRequest.validateSync();
    
    assert.ok(error, 'Should have validation error');
    assert.ok(error.errors.session, 'Should have error for session field');
  });
  
  it('should fail validation without required partDescription field', () => {
    const invalidPartRequest = new PartRequest({
      user: mockUserId,
      session: mockSessionId,
      vehicle: {
        plate: '1234567'
      }
    });
    
    const error = invalidPartRequest.validateSync();
    
    assert.ok(error, 'Should have validation error');
    assert.ok(error.errors.partDescription, 'Should have error for partDescription field');
  });
  
  it('should fail validation without required vehicle.plate field', () => {
    const invalidPartRequest = new PartRequest({
      user: mockUserId,
      session: mockSessionId,
      vehicle: {
        make: 'Honda'
      },
      partDescription: 'Transmission fluid'
    });
    
    const error = invalidPartRequest.validateSync();
    
    assert.ok(error, 'Should have validation error');
    assert.ok(error.errors['vehicle.plate'], 'Should have error for vehicle.plate field');
  });
  
  it('should accept valid status values', () => {
    const validStatuses = ['pending', 'in_progress', 'completed', 'cancelled'];
    
    validStatuses.forEach(status => {
      const partRequest = new PartRequest({
        user: mockUserId,
        session: mockSessionId,
        vehicle: {
          plate: '1234567'
        },
        partDescription: 'Test part',
        status
      });
      
      const error = partRequest.validateSync();
      assert.strictEqual(error, undefined, `Should accept status: ${status}`);
    });
  });
  
  it('should reject invalid status values', () => {
    const partRequest = new PartRequest({
      user: mockUserId,
      session: mockSessionId,
      vehicle: {
        plate: '1234567'
      },
      partDescription: 'Test part',
      status: 'invalid_status'
    });
    
    const error = partRequest.validateSync();
    
    assert.ok(error, 'Should have validation error');
    assert.ok(error.errors.status, 'Should have error for invalid status');
  });
  
  it('should allow optional vehicle fields to be null', () => {
    const partRequest = new PartRequest({
      user: mockUserId,
      session: mockSessionId,
      vehicle: {
        plate: '1234567',
        make: null,
        model: null,
        year: null,
        color: null
      },
      partDescription: 'Battery'
    });
    
    const error = partRequest.validateSync();
    
    assert.strictEqual(error, undefined, 'Should not have validation errors');
    assert.strictEqual(partRequest.vehicle.make, null, 'Make can be null');
    assert.strictEqual(partRequest.vehicle.model, null, 'Model can be null');
    assert.strictEqual(partRequest.vehicle.year, null, 'Year can be null');
    assert.strictEqual(partRequest.vehicle.color, null, 'Color can be null');
  });
  
  it('should have default value true for vehicle.isActiveData', () => {
    const partRequest = new PartRequest({
      user: mockUserId,
      session: mockSessionId,
      vehicle: {
        plate: '1234567'
      },
      partDescription: 'Coolant'
    });
    
    assert.strictEqual(partRequest.vehicle.isActiveData, true, 'isActiveData should default to true');
  });
  
  it('should allow internalNotes to be null', () => {
    const partRequest = new PartRequest({
      user: mockUserId,
      session: mockSessionId,
      vehicle: {
        plate: '1234567'
      },
      partDescription: 'Radiator'
    });
    
    assert.strictEqual(partRequest.internalNotes, null, 'internalNotes should default to null');
  });
  
  // Phase 5: Support tracking fields tests
  
  it('should have default null for followUpAt', () => {
    const partRequest = new PartRequest({
      user: mockUserId,
      session: mockSessionId,
      vehicle: { plate: '1234567' },
      partDescription: 'Test part'
    });
    
    assert.strictEqual(partRequest.followUpAt, null, 'followUpAt should default to null');
  });
  
  it('should have default null for lastBotInteractionAt', () => {
    const partRequest = new PartRequest({
      user: mockUserId,
      session: mockSessionId,
      vehicle: { plate: '1234567' },
      partDescription: 'Test part'
    });
    
    assert.strictEqual(partRequest.lastBotInteractionAt, null, 'lastBotInteractionAt should default to null');
  });
  
  it('should have default null for lastUserMessageAt', () => {
    const partRequest = new PartRequest({
      user: mockUserId,
      session: mockSessionId,
      vehicle: { plate: '1234567' },
      partDescription: 'Test part'
    });
    
    assert.strictEqual(partRequest.lastUserMessageAt, null, 'lastUserMessageAt should default to null');
  });
  
  it('should have default null for lastSupportMessageAt', () => {
    const partRequest = new PartRequest({
      user: mockUserId,
      session: mockSessionId,
      vehicle: { plate: '1234567' },
      partDescription: 'Test part'
    });
    
    assert.strictEqual(partRequest.lastSupportMessageAt, null, 'lastSupportMessageAt should default to null');
  });
  
  it('should have default false for hasUnreadAfterBot', () => {
    const partRequest = new PartRequest({
      user: mockUserId,
      session: mockSessionId,
      vehicle: { plate: '1234567' },
      partDescription: 'Test part'
    });
    
    assert.strictEqual(partRequest.hasUnreadAfterBot, false, 'hasUnreadAfterBot should default to false');
  });
  
  it('should have default null for assignedTo', () => {
    const partRequest = new PartRequest({
      user: mockUserId,
      session: mockSessionId,
      vehicle: { plate: '1234567' },
      partDescription: 'Test part'
    });
    
    assert.strictEqual(partRequest.assignedTo, null, 'assignedTo should default to null');
  });
  
  it('should allow setting support tracking fields', () => {
    const now = new Date();
    const partRequest = new PartRequest({
      user: mockUserId,
      session: mockSessionId,
      vehicle: { plate: '1234567' },
      partDescription: 'Test part',
      followUpAt: now,
      lastBotInteractionAt: now,
      lastUserMessageAt: now,
      lastSupportMessageAt: now,
      hasUnreadAfterBot: true,
      assignedTo: 'support@example.com'
    });
    
    const error = partRequest.validateSync();
    
    assert.strictEqual(error, undefined, 'Should not have validation errors');
    assert.ok(partRequest.followUpAt instanceof Date, 'followUpAt should be a Date');
    assert.ok(partRequest.lastBotInteractionAt instanceof Date, 'lastBotInteractionAt should be a Date');
    assert.ok(partRequest.lastUserMessageAt instanceof Date, 'lastUserMessageAt should be a Date');
    assert.ok(partRequest.lastSupportMessageAt instanceof Date, 'lastSupportMessageAt should be a Date');
    assert.strictEqual(partRequest.hasUnreadAfterBot, true, 'hasUnreadAfterBot should be true');
    assert.strictEqual(partRequest.assignedTo, 'support@example.com', 'assignedTo should match');
  });
});

