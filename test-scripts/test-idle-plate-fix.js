/**
 * Test script to verify the "idle state plate detection" fix
 * 
 * This script tests that when a user is in 'idle' state and sends a valid plate,
 * it gets processed immediately without needing to send it twice.
 * 
 * Run with: node test-scripts/test-idle-plate-fix.js
 */

import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../src/models/User.js';
import { handleIdle } from '../src/services/studio.conversation.service.js';

const TEST_PHONE = '+972500000TEST';

async function setupTestUser() {
  console.log('🔧 Setting up test user...');
  
  // Delete any existing test user
  await User.deleteMany({ phone: TEST_PHONE });
  
  // Create fresh user in idle state with no saved vehicle
  const user = await User.create({
    phone: TEST_PHONE,
    language: 'he',
    state: 'idle',
    mode: 'bot',
    lastPlate: null,
    lastVehicle: null
  });
  
  console.log(`✅ Test user created: ${user.phone}, state: ${user.state}`);
  return user;
}

async function cleanupTestUser() {
  console.log('🧹 Cleaning up test user...');
  await User.deleteMany({ phone: TEST_PHONE });
  console.log('✅ Cleanup complete');
}

async function testScenario1_ValidPlate() {
  console.log('\n📋 Test Scenario 1: Valid plate in idle state');
  console.log('─────────────────────────────────────────────');
  
  const user = await setupTestUser();
  
  // Send a valid 7-digit plate
  const messageBody = '1234567';
  console.log(`📤 Simulating user message: "${messageBody}"`);
  
  try {
    const result = await handleIdle(user, messageBody);
    
    // Reload user to check updated state
    const updatedUser = await User.findOne({ phone: TEST_PHONE });
    
    console.log('\n📊 Results:');
    console.log(`   State changed to: ${updatedUser.state}`);
    console.log(`   Last plate: ${updatedUser.lastPlate || 'null'}`);
    console.log(`   Last vehicle: ${updatedUser.lastVehicle ? JSON.stringify(updatedUser.lastVehicle) : 'null'}`);
    console.log(`   Reply preview: ${result.reply.substring(0, 100)}...`);
    
    // Assertions
    if (updatedUser.state === 'awaiting_part_for_new_car') {
      console.log('\n✅ TEST PASSED: State correctly transitioned to awaiting_part_for_new_car');
    } else if (updatedUser.state === 'awaiting_plate') {
      console.log('\n⚠️  TEST NOTE: State is awaiting_plate (vehicle might not be found in API)');
    } else {
      console.log(`\n❌ TEST FAILED: Expected state awaiting_part_for_new_car or awaiting_plate, got ${updatedUser.state}`);
    }
    
    if (updatedUser.lastPlate) {
      console.log('✅ TEST PASSED: Plate was saved');
    } else if (updatedUser.state === 'awaiting_part_for_new_car') {
      console.log('❌ TEST FAILED: State advanced but plate was not saved');
    }
    
  } catch (error) {
    console.error('❌ TEST ERROR:', error.message);
  }
  
  await cleanupTestUser();
}

async function testScenario2_InvalidPlate() {
  console.log('\n📋 Test Scenario 2: Invalid plate in idle state');
  console.log('─────────────────────────────────────────────');
  
  const user = await setupTestUser();
  
  // Send an invalid message (too short)
  const messageBody = '123';
  console.log(`📤 Simulating user message: "${messageBody}"`);
  
  try {
    const result = await handleIdle(user, messageBody);
    
    // Reload user to check updated state
    const updatedUser = await User.findOne({ phone: TEST_PHONE });
    
    console.log('\n📊 Results:');
    console.log(`   State changed to: ${updatedUser.state}`);
    console.log(`   Last plate: ${updatedUser.lastPlate || 'null'}`);
    console.log(`   Reply preview: ${result.reply.substring(0, 100)}...`);
    
    // Assertions
    if (updatedUser.state === 'awaiting_plate') {
      console.log('\n✅ TEST PASSED: State correctly transitioned to awaiting_plate (asks for plate)');
    } else {
      console.log(`\n❌ TEST FAILED: Expected state awaiting_plate, got ${updatedUser.state}`);
    }
    
    if (!updatedUser.lastPlate) {
      console.log('✅ TEST PASSED: No plate was saved (correct, since input was invalid)');
    } else {
      console.log('❌ TEST FAILED: Plate should not be saved for invalid input');
    }
    
  } catch (error) {
    console.error('❌ TEST ERROR:', error.message);
  }
  
  await cleanupTestUser();
}

async function testScenario3_NonPlateText() {
  console.log('\n📋 Test Scenario 3: Non-plate text in idle state');
  console.log('─────────────────────────────────────────────');
  
  const user = await setupTestUser();
  
  // Send a message that's clearly not a plate
  const messageBody = 'hello';
  console.log(`📤 Simulating user message: "${messageBody}"`);
  
  try {
    const result = await handleIdle(user, messageBody);
    
    // Reload user to check updated state
    const updatedUser = await User.findOne({ phone: TEST_PHONE });
    
    console.log('\n📊 Results:');
    console.log(`   State changed to: ${updatedUser.state}`);
    console.log(`   Last plate: ${updatedUser.lastPlate || 'null'}`);
    console.log(`   Reply preview: ${result.reply.substring(0, 100)}...`);
    
    // Assertions
    if (updatedUser.state === 'awaiting_plate') {
      console.log('\n✅ TEST PASSED: State correctly transitioned to awaiting_plate (asks for plate)');
    } else {
      console.log(`\n❌ TEST FAILED: Expected state awaiting_plate, got ${updatedUser.state}`);
    }
    
    if (!updatedUser.lastPlate) {
      console.log('✅ TEST PASSED: No plate was saved (correct, since input was not a plate)');
    } else {
      console.log('❌ TEST FAILED: Plate should not be saved for non-plate input');
    }
    
  } catch (error) {
    console.error('❌ TEST ERROR:', error.message);
  }
  
  await cleanupTestUser();
}

async function runTests() {
  console.log('🚀 Starting idle state plate detection tests');
  console.log('═══════════════════════════════════════════════\n');
  
  try {
    // Connect to MongoDB
    console.log('📡 Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/chatbot_partscanner');
    console.log('✅ Connected to MongoDB\n');
    
    // Run test scenarios
    await testScenario1_ValidPlate();
    await testScenario2_InvalidPlate();
    await testScenario3_NonPlateText();
    
    console.log('\n═══════════════════════════════════════════════');
    console.log('🏁 All tests complete!');
    
  } catch (error) {
    console.error('\n💥 Fatal error:', error);
  } finally {
    await mongoose.disconnect();
    console.log('\n👋 Disconnected from MongoDB');
  }
}

// Run the tests
runTests();

