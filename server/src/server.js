import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import { connectDatabase } from './config/db.js';
import serviceRoutes from './routes/service.routes.js';
import leadRoutes from './routes/lead.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import subscriptionRoutes from './routes/subscription.routes.js';
import webhookRoutes from './routes/webhook.routes.js';
import testToolsRoutes from './routes/testTools.routes.js';
import { errorHandler } from './middleware/errorHandler.js';

const app = express();
app.use(cors({
  origin: process.env.CLIENT_URL ? process.env.CLIENT_URL.split(',').map((value) => value.trim()) : 'http://localhost:5173',
  methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Webhook-Signature']
}));

// The webhook route must receive the exact raw bytes for HMAC signature verification.
app.use('/api/webhook', express.raw({ type: 'application/json', limit: '100kb' }), webhookRoutes);
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (req, res) => {
  res.json({ success: true, status: 'ok', database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected' });
});
app.use('/api/services', serviceRoutes);
app.use('/api/leads', leadRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/subscribe', subscriptionRoutes);
app.use('/api/test-tools', testToolsRoutes);
app.use((req, res) => res.status(404).json({ success: false, message: 'Route not found.' }));
app.use(errorHandler);

const port = Number(process.env.PORT || 5000);

connectDatabase()
  .then(async () => {
    // Ensure unique indexes exist before accepting concurrent traffic.
    await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));
    app.listen(port, () => console.log(`Prowider API listening on http://localhost:${port}`));
  })
  .catch((error) => {
    console.error('Unable to start API:', error);
    process.exit(1);
  });

process.on('SIGTERM', async () => {
  await mongoose.connection.close();
  process.exit(0);
});
