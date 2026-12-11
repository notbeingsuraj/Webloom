import express from 'express';
import fs from 'node:fs/promises';
import { localStore } from '../storage/LocalFileStore.js';
import { leadCache } from './leads.js';

const router = express.Router();

router.get('/status', async (req, res, next) => {
  try {
    await localStore.initialize();
    const stats = await localStore.stats();
    const backups = await fs.readdir(localStore.resolve('backups')).catch(() => []);
    res.json({ success: true, data: {
      mode: 'local_filesystem', root: stats.root, files: stats.files, bytes: stats.bytes,
      savedBusinesses: leadCache.size, backups: backups.filter((name) => name.startsWith('backup-')).length,
      byDirectory: stats.byDirectory
    }});
  } catch (error) { next(error); }
});

router.post('/backup', async (req, res, next) => {
  try {
    const backup = await localStore.createBackup();
    res.status(201).json({ success: true, data: { name: backup.name, createdAt: backup.createdAt } });
  } catch (error) { next(error); }
});

router.get('/export', async (req, res, next) => {
  try {
    await localStore.initialize();
    const leads = currentLeadRecords();
    const businesses = [];
    for (const lead of leads) {
      if (!lead?._id) continue;
      businesses.push({
        profile: await localStore.readJSON(`businesses/${lead._id}/profile.json`),
        history: await localStore.listJSON(`businesses/${lead._id}/history`)
      });
    }
    const data = {
      exportedAt: new Date().toISOString(),
      formatVersion: 1,
      leads,
      businesses,
      marketSnapshots: await localStore.listJSON('markets/snapshots'),
      predictions: await localStore.listJSON('predictions'),
      trends: await localStore.listJSON('trends'),
      reports: await localStore.listJSON('reports')
    };
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="webloom-local-export.json"');
    res.send(JSON.stringify(data, null, 2));
  } catch (error) { next(error); }
});

function currentLeadRecords() {
  return Array.from(leadCache.values());
}

export default router;
