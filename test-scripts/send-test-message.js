#!/usr/bin/env node

/**
 * End-to-End Test Script: Send Test WhatsApp Message
 * 
 * This script sends a real WhatsApp message using the Cloud API
 * to verify the outbound messaging integration.
 * 
 * Usage:
 *   node test-scripts/send-test-message.js [phone_number]
 * 
 * Environment variables required:
 *   - WHATSAPP_ACCESS_TOKEN
 *   - WHATSAPP_PHONE_NUMBER_ID
 *   - TEST_WHATSAPP_TO (optional, if phone_number not provided)
 * 
 * Example:
 *   node test-scripts/send-test-message.js 972501234567
 *   node test-scripts/send-test-message.js  # Uses TEST_WHATSAPP_TO from .env
 */

import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load environment variables
dotenv.config({ path: join(__dirname, '../.env') });

const GRAPH_API_VERSION = 'v21.0';
const GRAPH_API_BASE_URL = 'https://graph.facebook.com';

async function sendTestMessage() {
  console.log('📱 WhatsApp Test Message Sender\n');
  console.log('================================\n');
  
  // Get phone number from command line or environment
  const recipientPhone = process.argv[2] || process.env.TEST_WHATSAPP_TO;
  
  if (!recipientPhone) {
    console.error('❌ Error: No recipient phone number provided');
    console.error('   Usage: node test-scripts/send-test-message.js [phone_number]');
    console.error('   Or set TEST_WHATSAPP_TO in .env file');
    process.exit(1);
  }
  
  // Validate required environment variables
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  
  if (!accessToken) {
    console.error('❌ Error: WHATSAPP_ACCESS_TOKEN not set in environment');
    process.exit(1);
  }
  
  if (!phoneNumberId) {
    console.error('❌ Error: WHATSAPP_PHONE_NUMBER_ID not set in environment');
    process.exit(1);
  }
  
  console.log('✅ Configuration loaded');
  console.log(`   Recipient: ${recipientPhone}`);
  console.log(`   Phone Number ID: ${phoneNumberId.substring(0, 8)}...`);
  console.log(`   API Version: ${GRAPH_API_VERSION}\n`);
  
  // Construct API URL
  const url = `${GRAPH_API_BASE_URL}/${GRAPH_API_VERSION}/${phoneNumberId}/messages`;
  
  // Prepare message payload
  const payload = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: recipientPhone,
    type: 'text',
    text: {
      body: `🧪 Test Message from WhatsApp Integration\n\nTimestamp: ${new Date().toISOString()}\n\nThis is an automated test message to verify the WhatsApp Cloud API integration is working correctly.`
    }
  };
  
  console.log('📤 Sending test message...\n');
  console.log('Request Details:');
  console.log(`   Method: POST`);
  console.log(`   URL: ${url}`);
  console.log(`   Payload:`);
  console.log(JSON.stringify(payload, null, 2));
  console.log('');
  
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${accessToken}`
      },
      body: JSON.stringify(payload)
    });
    
    const responseData = await response.json();
    
    console.log('📨 Response received:\n');
    console.log(`   Status: ${response.status} ${response.statusText}`);
    console.log(`   Response:`);
    console.log(JSON.stringify(responseData, null, 2));
    console.log('');
    
    if (response.ok) {
      const messageId = responseData.messages?.[0]?.id;
      console.log('✅ SUCCESS: Message sent successfully!');
      console.log(`   Message ID: ${messageId}`);
      console.log(`   Recipient: ${recipientPhone}`);
      console.log('\n📱 Check your WhatsApp to verify the message was received.\n');
      process.exit(0);
    } else {
      console.error('❌ FAILURE: WhatsApp API returned an error');
      
      // Provide helpful error messages
      if (response.status === 401) {
        console.error('\n💡 Troubleshooting:');
        console.error('   - Check if WHATSAPP_ACCESS_TOKEN is valid');
        console.error('   - Access tokens may have expired');
        console.error('   - Generate a new token in Meta Business Suite\n');
      } else if (response.status === 400) {
        const errorCode = responseData.error?.error_subcode;
        console.error('\n💡 Troubleshooting:');
        if (errorCode === 33) {
          console.error('   - Error code 33: Parameter value is not valid');
          console.error('   - Check if the recipient phone number is correct');
          console.error('   - For dev/test mode, add the number in Meta Business Suite');
          console.error('   - Phone number format should be E.164 (e.g., 972501234567)\n');
        } else {
          console.error('   - Check the phone number format (E.164)');
          console.error('   - Verify WHATSAPP_PHONE_NUMBER_ID is correct');
          console.error('   - Check if the WhatsApp Business Account is active\n');
        }
      }
      
      process.exit(1);
    }
    
  } catch (error) {
    console.error('❌ FAILURE: Network or request error\n');
    console.error(`   Error: ${error.message}`);
    
    if (error.cause) {
      console.error(`   Cause: ${error.cause}`);
    }
    
    console.error('\n💡 Troubleshooting:');
    console.error('   - Check your internet connection');
    console.error('   - Verify the API endpoint is accessible');
    console.error('   - Check firewall/proxy settings\n');
    
    process.exit(1);
  }
}

// Run the test
sendTestMessage().catch(error => {
  console.error('❌ Unexpected error:', error);
  process.exit(1);
});

