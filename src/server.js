import http from 'http';
import app from './app.js';
import config from './config/env.js';
import { connectToMongoDB } from './db/mongo.js';
import { initializeSocketIO } from './services/socket.service.js';

async function startServer() {
  console.log('🚀 Starting Chatbot Part Scanner Server...\n');

  await connectToMongoDB();

  // Create HTTP server (needed for Socket.IO)
  const httpServer = http.createServer(app);

  // Initialize Socket.IO for agent dashboard real-time updates
  const io = initializeSocketIO(httpServer);
  
  // Make io available to routes via app.set
  app.set('io', io);

  const server = httpServer.listen(config.port, () => {
    console.log('\n✅ Server started successfully!');
    console.log(`📡 Port: ${config.port}`);
    console.log(`🌍 Environment: ${config.nodeEnv}`);
    console.log(`🔗 Health check: http://localhost:${config.port}/health`);
    console.log(`🔌 Socket.IO ready for agent connections`);
    console.log('\n🤖 Chatbot Part Scanner is ready!\n');
  });

  const gracefulShutdown = (signal) => {
    console.log(`\n⚠️  Received ${signal}, starting graceful shutdown...`);
    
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

