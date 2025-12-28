import http from 'http';
import app from './app.js';
import config, { logBootBanner } from './config/runtimeEnv.js';
import { connectToMongoDB } from './db/mongo.js';
import { initializeSocketIO } from './services/socket.service.js';
import { startNoAnswerJob, stopNoAnswerJob } from './jobs/noAnswerJob.js';
import { startDomainEventSubscriber, stopDomainEventSubscriber } from './infrastructure/events/subscriber.js';

async function startServer() {
  console.log('🚀 Starting Chatbot Part Scanner Server...\n');

  // Log boot banner with environment info (no secrets)
  logBootBanner();

  await connectToMongoDB();

  // Create HTTP server (needed for Socket.IO)
  const httpServer = http.createServer(app);

  // Initialize Socket.IO for agent dashboard real-time updates
  const io = initializeSocketIO(httpServer);

  // Make io available to routes via app.set
  app.set('io', io);

  // Start domain event subscriber (Phase 3: Worker → Dashboard communication)
  await startDomainEventSubscriber({ io });

  // Start background jobs
  startNoAnswerJob();

  const server = httpServer.listen(config.port, () => {
    console.log('\n✅ Server started successfully!');
    console.log(`📡 Port: ${config.port}`);
    console.log(`🌍 AppEnv: ${config.appEnv}`);
    console.log(`🔧 NodeEnv: ${config.nodeEnv}`);
    console.log(`🔗 Health check: http://localhost:${config.port}/health`);
    if (config.isDev) {
      console.log(`🔍 Env summary: http://localhost:${config.port}/health/env`);
    }
    console.log(`🔌 Socket.IO ready for agent connections`);
    console.log(`⏰ No-answer job running (every ${config.workflow.noAnswerCheckIntervalMinutes} min)`);
    console.log('\n🤖 Chatbot Part Scanner is ready!\n');
  });

  const gracefulShutdown = (signal) => {
    console.log(`\n⚠️  Received ${signal}, starting graceful shutdown...`);

    // Stop background jobs
    stopNoAnswerJob();

    // Stop domain event subscriber
    stopDomainEventSubscriber()
      .then(() => console.log('✅ Domain event subscriber stopped'))
      .catch(err => console.error('❌ Error stopping domain event subscriber:', err.message));

    server.close(() => {
      console.log('🔌 HTTP server closed');
      process.exit(0);
    });

    setTimeout(() => {
      console.error('❌ Forced shutdown after timeout');
      process.exit(1);
    }, 10000);
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));

  process.on('unhandledRejection', (reason, promise) => {
    console.error('❌ Unhandled Rejection at:', promise, 'reason:', reason);
  });

  process.on('uncaughtException', (error) => {
    console.error('❌ Uncaught Exception:', error);
    process.exit(1);
  });
}

startServer().catch((error) => {
  console.error('❌ Failed to start server:', error);
  process.exit(1);
});
