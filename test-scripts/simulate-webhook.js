#!/usr/bin/env node

/**
 * End-to-End Test Script: Simulate Webhook Call
 * 
 * This script simulates an incoming webhook event from WhatsApp
 * to test the inbound message handling.
 * 
 * Usage:
 *   node test-scripts/simulate-webhook.js [type]
 * 
 * Types:
 *   text      - Simulate text message (default)
 *   button    - Simulate button reply
 *   image     - Simulate image message
 *   status    - Simulate status update
 * 
 * The server must be running on http://localhost:3000
 * 
 * Example:
 *   node test-scripts/simulate-webhook.js text
 *   node test-scripts/simulate-webhook.js button
 */

const SERVER_URL = 'http://localhost:3000';
const WEBHOOK_PATH = '/whatsapp/webhook';

const messageTemplates = {
  text: {
    object: 'whatsapp_business_account',
    entry: [{
      id: 'entry_id_123',
      changes: [{
        value: {
          messaging_product: 'whatsapp',
          metadata: {
            display_phone_number: '1234567890',
            phone_number_id: 'phone_id_123'
          },
          messages: [{
            from: '972501234567',
            id: 'wamid.test_' + Date.now(),
            timestamp: Math.floor(Date.now() / 1000).toString(),
            type: 'text',
            text: {
              body: '1234567'
            }
          }]
        },
        field: 'messages'
      }]
    }]
  },
  
  button: {
    object: 'whatsapp_business_account',
    entry: [{
      id: 'entry_id_123',
      changes: [{
        value: {
          messaging_product: 'whatsapp',
          metadata: {
            display_phone_number: '1234567890',
            phone_number_id: 'phone_id_123'
          },
          messages: [{
            from: '972501234567',
            id: 'wamid.test_button_' + Date.now(),
            timestamp: Math.floor(Date.now() / 1000).toString(),
            type: 'interactive',
            interactive: {
              type: 'button_reply',
              button_reply: {
                id: 'vehicle_reuse',
                title: 'Search parts for this car'
              }
            }
          }]
        },
        field: 'messages'
      }]
    }]
  },
  
  image: {
    object: 'whatsapp_business_account',
    entry: [{
      id: 'entry_id_123',
      changes: [{
        value: {
          messaging_product: 'whatsapp',
          metadata: {
            display_phone_number: '1234567890',
            phone_number_id: 'phone_id_123'
          },
          messages: [{
            from: '972501234567',
            id: 'wamid.test_image_' + Date.now(),
            timestamp: Math.floor(Date.now() / 1000).toString(),
            type: 'image',
            image: {
              id: 'image_id_123',
              mime_type: 'image/jpeg',
              sha256: 'fake_sha256_hash',
              caption: 'Test part photo'
            }
          }]
        },
        field: 'messages'
      }]
    }]
  },
  
  status: {
    object: 'whatsapp_business_account',
    entry: [{
      id: 'entry_id_123',
      changes: [{
        value: {
          messaging_product: 'whatsapp',
          metadata: {
            display_phone_number: '1234567890',
            phone_number_id: 'phone_id_123'
          },
          statuses: [{
            id: 'wamid.test_status_' + Date.now(),
            status: 'delivered',
            timestamp: Math.floor(Date.now() / 1000).toString(),
            recipient_id: '972501234567'
          }]
        },
        field: 'messages'
      }]
    }]
  }
};

async function simulateWebhook() {
  console.log('🔔 WhatsApp Webhook Simulator\n');
  console.log('==============================\n');
  
  // Get message type from command line
  const messageType = process.argv[2] || 'text';
  
  if (!messageTemplates[messageType]) {
    console.error('❌ Error: Invalid message type');
    console.error('   Valid types: text, button, image, status');
    console.error('   Usage: node test-scripts/simulate-webhook.js [type]\n');
    process.exit(1);
  }
  
  const payload = messageTemplates[messageType];
  const webhookUrl = `${SERVER_URL}${WEBHOOK_PATH}`;
  
  console.log(`✅ Configuration`);
  console.log(`   Server: ${SERVER_URL}`);
  console.log(`   Webhook: ${WEBHOOK_PATH}`);
  console.log(`   Message Type: ${messageType}\n`);
  
  console.log('📤 Sending webhook event...\n');
  console.log('Payload:');
  console.log(JSON.stringify(payload, null, 2));
  console.log('');
  
  try {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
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
      console.log('✅ SUCCESS: Webhook processed successfully!');
      console.log(`   Status: ${responseData.status}`);
      console.log('\n📋 Check server logs for detailed processing information.\n');
      process.exit(0);
    } else {
      console.error('❌ FAILURE: Server returned an error');
      console.error('\n💡 Troubleshooting:');
      console.error('   - Check if the server is running on http://localhost:3000');
      console.error('   - Verify the webhook route is registered');
      console.error('   - Check server logs for detailed error messages\n');
      process.exit(1);
    }
    
  } catch (error) {
    console.error('❌ FAILURE: Cannot reach server\n');
    console.error(`   Error: ${error.message}`);
    
    if (error.cause) {
      console.error(`   Cause: ${error.cause}`);
    }
    
    console.error('\n💡 Troubleshooting:');
    console.error('   - Make sure the server is running: npm start');
    console.error('   - Check if port 3000 is available');
    console.error('   - Verify firewall settings\n');
    
    process.exit(1);
  }
}

// Run the test
simulateWebhook().catch(error => {
  console.error('❌ Unexpected error:', error);
  process.exit(1);
});

