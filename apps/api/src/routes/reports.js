import express from 'express';
import { randomUUID } from 'node:crypto';
import { leadCache } from './leads.js';
import { localStore } from '../storage/LocalFileStore.js';
import { buildOverview, buildMarketAnalysis, detectTrends, scoreOpportunity, buildSentimentOverview, buildCompetitorComparisons } from '../services/IntelligenceAnalyticsService.js';
import { buildBusinessAudit } from '../services/BusinessAuditService.js';

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    await localStore.initialize();
    const reports = await localStore.listJSON('reports');
    res.json({ success: true, data: reports.sort((a, b) => String(b.generatedAt).localeCompare(String(a.generatedAt))) });
  } catch (error) { next(error); }
});

router.post('/', async (req, res, next) => {
  try {
    await localStore.initialize();
    const leads = Array.from(leadCache.values());
    const type = req.body?.type || 'overview';
    const title = typeof req.body?.title === 'string' && req.body.title.trim() ? req.body.title.trim() : `Webloom ${type} report`;
    let content;
    if (type === 'market') content = buildMarketAnalysis(leads, req.body?.scope || {});
    else if (type === 'opportunities') content = leads.map((lead) => ({ id: lead._id, businessName: lead.businessName, ...scoreOpportunity(lead) })).sort((a, b) => b.score - a.score);
    else if (type === 'trends') content = detectTrends(await localStore.listJSON('markets/snapshots'));
    else if (type === 'sentiment') content = buildSentimentOverview(leads);
    else if (type === 'competitors') content = buildCompetitorComparisons(leads, req.body?.scope?.businessId || null);
    else if (type === 'business-audits') content = leads.map((lead) => buildBusinessAudit(lead));
    else if (type === 'business-audit') {
      const selected = leads.find((lead) => lead._id === req.body?.scope?.businessId);
      if (!selected) return res.status(404).json({ success: false, error: 'Business not found', code: 'BUSINESS_NOT_FOUND' });
      content = buildBusinessAudit(selected);
    }
    else content = buildOverview(leads);
    const report = { reportId: randomUUID(), type, title, generatedAt: new Date().toISOString(), scope: req.body?.scope || null, content };
    await localStore.writeJSON(`reports/${report.reportId}.json`, report);
    res.status(201).json({ success: true, data: report });
  } catch (error) { next(error); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const report = await localStore.readJSON(`reports/${req.params.id}.json`);
    if (!report) return res.status(404).json({ success: false, error: 'Report not found' });
    res.json({ success: true, data: report });
  } catch (error) { next(error); }
});

router.get('/:id/export', async (req, res, next) => {
  try {
    const report = await localStore.readJSON(`reports/${req.params.id}.json`);
    if (!report) return res.status(404).json({ success: false, error: 'Report not found' });
    const format = req.query.format === 'csv' ? 'csv' : 'json';
    if (format === 'csv') {
      const rows = Array.isArray(report.content) ? report.content : [];
      const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
      const quote = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
      const csv = [columns.map(quote).join(','), ...rows.map((row) => columns.map((key) => quote(typeof row[key] === 'object' ? JSON.stringify(row[key]) : row[key])).join(','))].join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${report.reportId}.csv"`);
      return res.send(csv);
    }
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${report.reportId}.json"`);
    return res.send(JSON.stringify(report, null, 2));
  } catch (error) { next(error); }
});

router.delete('/:id', async (req, res, next) => {
  try {
    await localStore.delete(`reports/${req.params.id}.json`);
    res.json({ success: true, data: { deleted: true } });
  } catch (error) { next(error); }
});

export default router;
