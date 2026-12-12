import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeWebsiteHtml,isPublicAddress,validatePublicTarget} from './WebsiteAuditService.js';

test('blocks loopback, private and reserved IPv4 ranges',()=>{
 for(const ip of ['127.0.0.1','10.0.0.8','172.16.0.1','192.168.1.1','169.254.169.254','100.64.0.1','224.0.0.1'])assert.equal(isPublicAddress(ip),false,ip);
 assert.equal(isPublicAddress('8.8.8.8'),true);
});
test('blocks private IPv6 and accepts public IPv6',()=>{
 for(const ip of ['::1','fc00::1','fd12::1','fe80::1','::ffff:127.0.0.1'])assert.equal(isPublicAddress(ip),false,ip);
 assert.equal(isPublicAddress('2606:4700:4700::1111'),true);
});
test('rejects local hosts, IP literals, credentials and non-standard ports',async()=>{
 for(const url of ['http://localhost','http://127.0.0.1','http://10.0.0.1','http://user:pass@example.com','http://example.com:3000'])await assert.rejects(()=>validatePublicTarget(url));
});
test('rejects DNS answers containing any private address',async()=>{
 const resolver=async()=>[{address:'93.184.216.34',family:4},{address:'10.0.0.2',family:4}];
 await assert.rejects(()=>validatePublicTarget('https://example.com',resolver),{code:'UNSAFE_TARGET'});
});
test('analyzes SEO, mobile, content and security signals deterministically',()=>{
 const html='<!doctype html><html lang="en"><head><title>Example Business Services</title><meta name="description" content="A useful description for customers looking for services in their local area."><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="canonical" href="https://example.com/"><script type="application/ld+json">{}</script></head><body><h1>Example services</h1><p>'+'Useful page content. '.repeat(30)+'</p><img src="/hero.jpg" alt="Team at work"><a href="/contact">Contact</a></body></html>';
 const result=analyzeWebsiteHtml(html,'https://example.com/',{'content-security-policy':"default-src 'self'",'strict-transport-security':'max-age=31536000','x-content-type-options':'nosniff','x-frame-options':'DENY'});
 assert.equal(result.scoreMethod,'weighted-static-checks-v1');assert.equal(result.summary.failed,0);assert.equal(result.metadata.hasJsonLd,true);assert.equal(result.metadata.imagesMissingAlt,0);assert.equal(result.findings.find(x=>x.id==='viewport').status,'pass');assert.ok(result.score>80);assert.ok(result.limitations.length>=3);
});
test('does not claim performance or ranking measurements',()=>{
 const result=analyzeWebsiteHtml('<html><body>Small</body></html>','http://example.com/',{});
 assert.match(result.scoreDisclaimer,/not a Google ranking score/);assert.ok(result.limitations.some(x=>x.includes('Core Web Vitals')));
});
