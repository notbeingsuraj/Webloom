import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { config } from './config/env.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';

// Import route modules
import healthRoutes from './routes/health.js';
import businessRoutes from './routes/business.js';
import leadsRoutes from './routes/leads.js';
import brandStrategyRoutes from './routes/brandStrategy.js';
import digitalAuditRoutes from './routes/digitalAudit.js';
import contactRoutes from './routes/contact.js';
import agencyRoutes from './routes/agency.js';
import scrapingRoutes from './routes/scraping.js';
import intelligenceRoutes from './routes/intelligence.js';
import storageRoutes from './routes/storage.js';
import reportsRoutes from './routes/reports.js';

const app = express();

// Security middleware
app.use(helmet());

// CORS
app.use(
  cors({
    origin: (origin, callback) => {
      const isDevelopmentOrigin = config.nodeEnv === 'development'
        && (!origin || /^https?:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin));
      const isConfiguredOrigin = !origin || origin === config.frontendUrl;

      callback(null, isConfiguredOrigin || isDevelopmentOrigin);
    },
    credentials: true,
  })
);

// Rate limiting
const limiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.maxRequests,
  message: 'Too many requests from this IP, please try again later.',
});
app.use('/api/', limiter);

// Body parser
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Mount API routes
app.use('/health', healthRoutes);
app.use('/api/business', businessRoutes);
app.use('/api/leads', leadsRoutes);
app.use('/api/brand-strategy', brandStrategyRoutes);
app.use('/api/digital-audit', digitalAuditRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/agency', agencyRoutes);
app.use('/api/scraping', scrapingRoutes);
app.use('/api/intelligence', intelligenceRoutes);
app.use('/api/storage', storageRoutes);
app.use('/api/reports', reportsRoutes);

// API info endpoint
app.get('/api', (req, res) => {
  res.json({
    name: 'Webloom API',
    version: '1.0.0',
    description: 'Local-first business intelligence and market analytics API',
    endpoints: {
      health: '/health',
      business: '/api/business',
      leads: '/api/leads',
      brandStrategy: '/api/brand-strategy',
      digitalAudit: '/api/digital-audit',
      contact: '/api/contact',
      scraping: '/api/scraping',
      intelligence: '/api/intelligence',
      storage: '/api/storage',
    },
  });
});

// Error handlers
app.use(notFound);
app.use(errorHandler);

export default app;
