import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {analyzeWebsiteHtml,isPublicAddress,validatePublicTarget,crawlWebsite,listWebsiteAuditHistory} from './WebsiteAuditService.js';

test('blocks loopback, private and reserved IPv4 ranges',()=>{for(const ip of ['127.0.0.1','10.0.0.8','172.16.0.1','192.168.1.1','169.254.169.254','100.64.0.1','224.0.0.1'])assert.equal(isPublicAddress(ip),false,ip);assert.equal(isPublicAddress('8.8.8.8'),true);});
test('blocks private IPv6 and accepts public IPv6',()=>{for(const ip of ['::1','fc00::1','fd12::1','fe80::1','::ffff:127.0.0.1'])assert.equal(isPublicAddress(ip),false,ip);assert.equal(isPublicAddress('2606:4700:4700::1111'),true);});
test('rejects local hosts, IP literals, credentials and non-standard ports',async()=>{for(const url of ['http://localhost','http://127.0.0.1','http://10.0.0.1','http://user:pass@example.com','http://example.com:3000'])await assert.rejects(()=>validatePublicTarget(url));});
test('rejects DNS answers containing any private address',async()=>{const resolver=async()=>[{address:'93.184.216.34',family:4},{address:'10.0.0.2',family:4}];await assert.rejects(()=>validatePublicTarget('https://example.com',resolver),{code:'UNSAFE_TARGET'});});
test('analyzes SEO, mobile, content and security signals deterministically',()=>{const html='<!doctype html><html lang="en"><head><title>Example Business Services</title><meta name="description" content="A useful description for customers looking for services in their local area."><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="canonical" href="https://example.com/"><script type="application/ld+json">{}</script></head><body><h1>Example services</h1><p>'+'Useful page content. '.repeat(30)+'</p><img src="/hero.jpg" alt="Team at work"><a href="/contact">Contact</a></body></html>';const result=analyzeWebsiteHtml(html,'https://example.com/',{'content-security-policy':"default-src 'self'",'strict-transport-security':'max-age=31536000','x-content-type-options':'nosniff','x-frame-options':'DENY'});assert.equal(result.scoreMethod,'weighted-static-checks-v1');assert.equal(result.summary.failed,0);assert.equal(result.metadata.hasJsonLd,true);assert.equal(result.metadata.imagesMissingAlt,0);assert.equal(result.findings.find(x=>x.id==='viewport').status,'pass');assert.ok(result.score>80);assert.ok(result.limitations.length>=3);});
test('detects noindex directives',()=>{const result=analyzeWebsiteHtml('<html><head><meta name="robots" content="noindex,follow"></head></html>','https://example.com/',{});assert.equal(result.metadata.noindex,true);assert.equal(result.findings.find(x=>x.id==='indexability').status,'fail');});
test('reports static accessibility signals without claiming WCAG conformance',()=>{const html='<html lang="en"><body><main><h1>Page</h1><h3>Skipped</h3><form><input id="email"><button></button></form></main></body></html>';const result=analyzeWebsiteHtml(html,'https://example.com/',{});assert.equal(result.metadata.accessibility.scope,'static_html_heuristics');assert.equal(result.metadata.accessibility.unlabeledFormControls,1);assert.equal(result.metadata.accessibility.unlabeledButtons,1);assert.equal(result.metadata.accessibility.headingLevelSkips,1);assert.ok(result.metadata.accessibility.disclaimer.includes('not a WCAG'));});
test('does not claim performance or ranking measurements',()=>{const result=analyzeWebsiteHtml('<html><body>Small</body></html>','http://example.com/',{});assert.match(result.scoreDisclaimer,/not a Google ranking score/);assert.ok(result.limitations.some(x=>x.includes('Core Web Vitals')));});
test('bounded crawler follows only same-origin HTML links and persists snapshots',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'webloom-crawl-'));
 const original=process.env.WEBLOOM_DATA_DIR; process.env.WEBLOOM_DATA_DIR=root;
 // LocalFileStore singleton resolves its root at import time; inject test storage root by replacing its root.
 const {localStore}=await import('../storage/LocalFileStore.js'); localStore.root=root;
 const htmls={
  'https://example.com/':'<html><head><title>Home Page Title</title><meta name="viewport" content="width=device-width"></head><body><a href="/about">About</a><a href="https://outside.test/">External</a></body></html>',
  'https://example.com/about':'<html><head><title>About Page Title</title><meta name="robots" content="noindex"></head><body>About</body></html>'
 };
 try {
  const resolver=async()=>[{address:'93.184.216.34',family:4}];
  const snapshot=await crawlWebsite('https://example.com/',{maxPages:5,resolver,fetcher:async(url)=>{if(!htmls[url])throw Object.assign(new Error('missing'),{code:'NOT_FOUND',statusCode:404});return {finalUrl:url,statusCode:200,headers:{'content-type':'text/html'},body:htmls[url]};}});
  assert.equal(snapshot.summary.pagesVisited,2);assert.equal(snapshot.summary.noindexPages,1);assert.equal(snapshot.pages.length,2);
  const history=await listWebsiteAuditHistory('https://example.com/',20,resolver);
  assert.equal(history[0].snapshotId,snapshot.snapshotId);
  const second=await crawlWebsite('https://example.com/',{maxPages:5,resolver,fetcher:async(url)=>({finalUrl:url,statusCode:200,headers:{'content-type':'text/html'},body:'<html><head><title></title><meta name="robots" content="noindex"></head><body><a href="/about">About</a></body></html>'})});
  assert.equal(second.comparison.previousSnapshotId,snapshot.snapshotId);
  assert.ok(second.comparison.findingRegressions.some(item=>item.findingId==='title'));
  assert.ok(second.comparison.findingRegressions.some(item=>item.findingId==='indexability'));
 } finally { localStore.root=original?path.resolve(original):path.resolve(process.cwd(),'data'); await fs.rm(root,{recursive:true,force:true}); }
});
test('crawler never follows a redirect outside the original site origin',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'webloom-crawl-'));const {localStore}=await import('../storage/LocalFileStore.js');const previous=localStore.root;localStore.root=root;
 try {
  const resolver=async()=>[{address:'93.184.216.34',family:4}];
  const snapshot=await crawlWebsite('https://example.com/',{maxPages:3,resolver,fetcher:async()=>({finalUrl:'https://attacker.test/redirected',statusCode:200,headers:{'content-type':'text/html'},body:'<html></html>'})});
  assert.equal(snapshot.summary.pagesVisited,0);assert.equal(snapshot.skipped[0].reason,'redirected_outside_site_origin');
 } finally {localStore.root=previous;await fs.rm(root,{recursive:true,force:true});}
});
