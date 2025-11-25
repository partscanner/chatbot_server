/**
 * Agent Seed Script
 * 
 * Creates the first agent account for the dashboard.
 * Run this script once to set up the initial agent.
 * 
 * Usage:
 *   node scripts/seed-agent.js
 * 
 * Environment variables (optional):
 *   AGENT_EMAIL - Agent email (default: admin@partscanner.co.il)
 *   AGENT_PASSWORD - Agent password (default: changeme123)
 *   AGENT_NAME - Agent name (default: Admin Agent)
 *   AGENT_ROLE - Agent role (default: admin)
 */

import { connectToMongoDB } from '../src/db/mongo.js';
import Agent from '../src/models/Agent.js';

async function seedAgent() {
  try {
    console.log('🌱 Starting agent seed script...\n');

    // Connect to MongoDB
    await connectToMongoDB();

    // Get agent details from environment or use defaults
    const email = process.env.AGENT_EMAIL || 'admin@partscanner.co.il';
    const password = process.env.AGENT_PASSWORD || 'changeme123';
    const name = process.env.AGENT_NAME || 'Admin Agent';
    const role = process.env.AGENT_ROLE || 'admin';

    // Check if agent already exists
    const existingAgent = await Agent.findOne({ email });
    
    if (existingAgent) {
      console.log(`⚠️  Agent with email ${email} already exists!`);
      console.log(`   Agent ID: ${existingAgent._id}`);
      console.log(`   Name: ${existingAgent.name}`);
      console.log(`   Role: ${existingAgent.role}`);
      console.log(`   Active: ${existingAgent.isActive}`);
      console.log('\n✅ No changes made. Use a different email to create a new agent.\n');
      process.exit(0);
    }

    // Create new agent
    console.log('Creating new agent...');
    console.log(`   Email: ${email}`);
    console.log(`   Name: ${name}`);
    console.log(`   Role: ${role}`);
    console.log(`   Password: ${password.replace(/./g, '*')}`);

    const agent = await Agent.create({
      email,
      name,
      passwordHash: password, // Will be hashed by pre-save middleware
      role,
      isActive: true
    });

    console.log('\n✅ Agent created successfully!');
    console.log(`   Agent ID: ${agent._id}`);
    console.log(`   Email: ${agent.email}`);
    console.log(`   Name: ${agent.name}`);
    console.log(`   Role: ${agent.role}`);

    console.log('\n🔐 Login credentials:');
    console.log(`   Email: ${email}`);
    console.log(`   Password: ${password}`);

    console.log('\n⚠️  IMPORTANT: Change the default password after first login!\n');

    process.exit(0);

  } catch (error) {
    console.error('❌ Error seeding agent:', error);
    process.exit(1);
  }
}

seedAgent();

