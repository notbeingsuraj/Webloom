import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { createHash, randomUUID } from 'node:crypto';
import { localStore } from '../storage/LocalFileStore.js';

const MAX_BYTES = 1500000;
const TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 4;
const fail = (message, statusCode, code) => Object.assign(new Error(message), { statusCode, code });

function privateV4(ip) {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a,b] = p;
  return a===0 || a===10 || a===127 || a>=224 || (a===100&&b>=64&&b<=127) || (a===169&&b===254)
    || (a===172&&b>=16&&b<=31) || (a===192&&b===168) || (a===192&&b===0)
    || (a===198&&(b===18||b===19||b===51)) || (a===192&&b===88&&p[2]===99) || (a===203&&b===0);
}
function privateV6(ip) {
  const v=ip.toLowerCase().split('%')[0];
  if(v==='::'||v==='::1'||/^(fc|fd|fe[89ab]|ff)/.test(v)||v.startsWith('2001:db8:')) return true;
  const first=parseInt(v.split(':')[0]||'0',16);
  if(!Number.isFinite(first)||first<0x2000||first>0x3fff) return true;
  if(v.startsWith('2001:')&&parseInt(v.split(':')[1]||'0',16)<0x0200) return true;
  const mapped=v.match(/::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  return mapped ? privateV4(mapped[1]) : false;
}
export function isPublicAddress(ip) {
  const family=net.isIP(ip);
  return family===4 ? !privateV4(ip) : family===6 ? !privateV6(ip) : false;
}
export async function validatePublicTarget(input,resolver=dns.lookup) {
  let url;
  try { url=new URL(input); } catch { throw fail('A valid website URL is required.',400,'INVALID_URL'); }
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||!url.hostname||(url.port&&url.port!==(url.protocol==='https:'?'443':'80')))
    throw fail('Only public HTTP or HTTPS URLs on standard ports are supported.',400,'UNSUPPORTED_URL');
  const hostname=url.hostname.toLowerCase().replace(/^\[|\]$/g,'');
  if(hostname==='localhost'||hostname.endsWith('.localhost')||hostname.endsWith('.local')||hostname.endsWith('.internal')||net.isIP(hostname))
    throw fail('Private, local and IP-literal targets are not allowed.',400,'UNSAFE_TARGET');
  let addresses;
  try { addresses=await resolver(hostname,{all:true,verbatim:true}); }
  catch { throw fail('The website hostname could not be resolved.',422,'DNS_LOOKUP_FAILED'); }
  if(!Array.isArray(addresses)||!addresses.length||addresses.some(x=>!isPublicAddress(x.address)))
    throw fail('The website resolves to a private or reserved address and cannot be audited.',400,'UNSAFE_TARGET');
  return {url,hostname,addresses};
}
function requestOnce(url,hostname,addresses) {
  return new Promise((resolve,reject)=>{
    const transport=url.protocol==='https:'?https:http;
    const selected=addresses[0];
    const lookup=(_host,_options,callback)=>callback(null,selected.address,net.isIP(selected.address));
    const request=transport.request(url,{method:'GET',headers:{'user-agent':'WebloomWebsiteAudit/1.0',accept:'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1','accept-encoding':'identity'},lookup,servername:hostname,timeout:TIMEOUT_MS},response=>{
      const chunks=[]; let size=0;
      response.on('data',chunk=>{size+=chunk.length;if(size>MAX_BYTES)request.destroy(fail('Website response exceeded the 1.5 MB limit.',422,'RESPONSE_TOO_LARGE'));else chunks.push(chunk);});
      response.on('end',()=>resolve({statusCode:response.statusCode||0,headers:response.headers,body:Buffer.concat(chunks).toString('utf8'),location:response.headers.location||null}));
      response.on('error',reject);
    });
    request.on('timeout',()=>request.destroy(fail('Website request timed out.',504,'WEBSITE_TIMEOUT')));
    request.on('error',reject); request.end();
  });
}
async function fetchPublicHtml(input, options = {}) {
  let current=input;
  for(let hop=0;hop<=MAX_REDIRECTS;hop++){
    const target=await validatePublicTarget(current);
    const response=await requestOnce(target.url,target.hostname,target.addresses);
    if([301,302,303,307,308].includes(response.statusCode)&&response.location){
      if(hop===MAX_REDIRECTS)throw fail('Website exceeded the redirect limit.',422,'TOO_MANY_REDIRECTS');
      const nextUrl=new URL(response.location,target.url);
      if(options.allowedOrigin && nextUrl.origin!==options.allowedOrigin) throw fail('Website redirect left the permitted site origin.',422,'CROSS_ORIGIN_REDIRECT');
      current=nextUrl.toString(); continue;
    }
    const type=String(response.headers['content-type']||'').toLowerCase();
    if(!type.includes('text/html')&&!type.includes('application/xhtml+xml'))throw fail('The target did not return an HTML page.',422,'NOT_HTML');
    return {...response,finalUrl:target.url.toString()};
  }
  throw fail('Website redirect limit reached.',422,'TOO_MANY_REDIRECTS');
}
const textContent=value=>String(value||'').replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/\s+/g,' ').trim();
function attr(tag,name) {
  const match=String(tag||'').match(new RegExp(name+'\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27|([^\\s>]+))','i'));
  return match?(match[1]??match[2]??match[3]??'').trim():'';
}
const finding=(id,title,severity,status,evidence,recommendation)=>({id,title,severity,status,evidence,recommendation});
export function analyzeWebsiteHtml(html,finalUrl,headers={}) {
  const source=String(html||'');
  const title=textContent(source.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]);
  const metas=source.match(/<meta\b[^>]*>/gi)||[];
  const description=attr(metas.find(t=>/^description$/i.test(attr(t,'name'))),'content');
  const viewport=metas.some(t=>/^viewport$/i.test(attr(t,'name')));
  const h1=(source.match(/<h1\b/gi)||[]).length;
  const images=source.match(/<img\b[^>]*>/gi)||[];
  const missingAlt=images.filter(t=>!(/\\balt(?:\\s*=|\\s|>)/i.test(t))).length;
  const links=source.match(/<a\b[^>]*>/gi)||[];
  const emptyLinks=links.filter(t=>!attr(t,'href')||/^javascript:/i.test(attr(t,'href'))).length;
  const canonicalTag=(source.match(/<link\b[^>]*>/gi)||[]).find(t=>/canonical/i.test(attr(t,'rel')));
  const canonical=attr(canonicalTag,'href');
  const jsonLd=/<script\b[^>]*type\s*=\s*["']application\/ld\+json["']/i.test(source);
  const lang=attr(source.match(/<html\b[^>]*>/i)?.[0],'lang');
  const robotsTag=metas.find(t=>/^robots$/i.test(attr(t,'name')));
  const robotsContent=attr(robotsTag,'content').toLowerCase();
  const xRobots=String(headers['x-robots-tag']||'').toLowerCase();
  const noindex=(robotsContent+','+xRobots).split(/[,\s]+/).includes('noindex');
  let canonicalExternal=false;
  if(canonical){try{canonicalExternal=new URL(canonical,finalUrl).origin!==new URL(finalUrl).origin;}catch{canonicalExternal=true;}}
  const mixed=finalUrl.startsWith('https:')&&/(?:src|href)\s*=\s*["']http:\/\//i.test(source);
  const readable=textContent(source).length;
  const controls=source.match(/<(?:input|select|textarea)\b[^>]*>/gi)||[];
  const labels=source.match(/<label\b[^>]*>/gi)||[];
  const labelledIds=new Set(labels.map(tag=>attr(tag,'for')).filter(Boolean));
  const formControls=controls.filter(tag=>!/^hidden$/i.test(attr(tag,'type'))&&!/^(submit|button|reset)$/i.test(attr(tag,'type')));
  const labelBlocks=source.match(/<label\\b[^>]*>[\\s\\S]*?<\\/label>/gi)||[];
  const unlabeledControls=formControls.filter(tag=>{
    const id=attr(tag,'id');
    const wrapped=labelBlocks.some(label=>label.includes(tag));
    return !attr(tag,'aria-label')&&!attr(tag,'aria-labelledby')&&!(id&&labelledIds.has(id))&&!wrapped;
  }).length;
  const buttons=source.match(/<button\b[^>]*>[\s\S]*?<\/button>/gi)||[];
  const unlabeledButtons=buttons.filter(tag=>{
    const opening=tag.match(/^<button\b[^>]*>/i)?.[0]||'';
    const inner=tag.replace(/^<button\b[^>]*>/i,'').replace(/<\/button>$/i,'');
    const imageNames=(inner.match(/<img\\b[^>]*>/gi)||[]).some(image=>attr(image,'alt'));
    const name=textContent(inner)||imageNames;
    return !name&&!attr(opening,'aria-label')&&!attr(opening,'aria-labelledby')&&!attr(opening,'title');
  }).length;
  const hasMain=/<main\b|role\s*=\s*["']main["']/i.test(source);
  const headingLevels=(source.match(/<h[1-6]\b/gi)||[]).map(tag=>Number(tag.match(/h([1-6])/i)[1]));
  const headingSkips=headingLevels.slice(1).filter((level,index)=>level-headingLevels[index]>1).length;
  const accessibilitySignals={
    scope:'static_html_heuristics',
    formControls:formControls.length,
    unlabeledFormControls:unlabeledControls,
    buttons:buttons.length,
    unlabeledButtons,
    hasMainLandmark:hasMain,
    headingLevelSkips:headingSkips,
    disclaimer:'These source-level heuristics are not a WCAG conformance audit. Keyboard behaviour, computed contrast, accessible-name computation and rendered states require a browser-based audit.'
  };
  const checks=[
    finding('https','HTTPS enabled','high',finalUrl.startsWith('https:')?'pass':'fail',finalUrl.startsWith('https:')?'Final page uses HTTPS.':'Final page uses HTTP.','Serve the site over HTTPS and redirect HTTP to HTTPS.'),
    finding('title','Page title','high',title.length>=10&&title.length<=60?'pass':title?'warning':'fail',title?'Title length: '+title.length+' characters.':'No title element found.','Add a unique, descriptive title of roughly 10–60 characters.'),
    finding('description','Meta description','medium',description.length>=50&&description.length<=160?'pass':description?'warning':'fail',description?'Description length: '+description.length+' characters.':'No meta description found.','Write a useful, page-specific meta description, ideally around 50–160 characters.'),
    finding('viewport','Mobile viewport','high',viewport?'pass':'fail',viewport?'Viewport meta tag is present.':'Viewport meta tag is missing.','Add a responsive viewport meta tag.'),
    finding('h1','Primary heading','medium',h1===1?'pass':h1===0?'fail':'warning',h1+' H1 elements found.','Use one clear primary H1 that describes the page.'),
    finding('images-alt','Image alternative text','medium',missingAlt===0?'pass':'warning',missingAlt+' of '+images.length+' images have no alt attribute or an empty alt value.','Add meaningful alt text to informative images; use empty alt only for decorative images.'),
    finding('canonical','Canonical URL','low',canonical?(canonicalExternal?'warning':'pass'):'warning',canonical?'Canonical URL is set to '+canonical+'.':'No canonical link was found.','Add a canonical URL when duplicate or parameterized page variants exist; keep it on the intended canonical host.'),
    finding('form-labels','Form control labels','medium',unlabeledControls===0?'pass':'warning',unlabeledControls+' of '+formControls.length+' form controls lack a detectable label association.','Associate every input, select and textarea with a visible label or accessible name.'),
    finding('button-names','Button accessible names','medium',unlabeledButtons===0?'pass':'warning',unlabeledButtons+' of '+buttons.length+' buttons lack a detectable accessible name.','Give each button a meaningful text label or aria-label.'),
    finding('main-landmark','Main landmark','low',hasMain?'pass':'warning',hasMain?'A main landmark was detected.':'No main landmark was detected.','Use one main landmark for the primary page content.'),
    finding('heading-order','Heading hierarchy','low',headingSkips===0?'pass':'warning',headingSkips+' heading level jumps were detected.','Keep heading levels in a logical hierarchy without skipping levels.'),
    finding('indexability','Search indexability','high',noindex?'fail':'pass',noindex?'A noindex directive was detected.':robotsContent||xRobots?'No noindex directive was detected in the available robots signals.':'No noindex directive was detected.','Remove noindex only if this page is intended to appear in search results.'),
    finding('structured-data','Structured data','medium',jsonLd?'pass':'warning',jsonLd?'JSON-LD structured data is present.':'No JSON-LD structured data was found.','Add accurate Schema.org JSON-LD appropriate to the business and page.'),
    finding('language','Document language','low',lang?'pass':'warning',lang?'Document language is "'+lang+'".':'The HTML element has no lang attribute.','Set the correct lang attribute on the HTML element.'),
    finding('mixed-content','Mixed content','high',mixed?'fail':'pass',mixed?'HTTP resources were referenced by an HTTPS page.':'No obvious HTTP subresources were detected.','Load all page assets over HTTPS.'),
    finding('empty-links','Link quality','low',emptyLinks===0?'pass':'warning',emptyLinks+' of '+links.length+' links have missing or javascript: href values.','Use descriptive, valid destinations and real buttons for actions.'),
    finding('content','Readable page content','medium',readable>=300?'pass':'warning',readable+' readable text characters detected.','Ensure the page communicates its purpose, services and next action in crawlable text.'),
    finding('csp','Content Security Policy','medium',headers['content-security-policy']?'pass':'warning',headers['content-security-policy']?'CSP response header is present.':'No Content-Security-Policy response header detected.','Deploy a restrictive Content-Security-Policy and test before enforcement.'),
    finding('hsts','HTTP Strict Transport Security','medium',headers['strict-transport-security']?'pass':'warning',headers['strict-transport-security']?'HSTS response header is present.':'No HSTS response header detected.','Enable HSTS after confirming HTTPS is configured across the site.'),
    finding('nosniff','MIME sniffing protection','low',String(headers['x-content-type-options']||'').toLowerCase()==='nosniff'?'pass':'warning',headers['x-content-type-options']||'X-Content-Type-Options header not detected.','Set X-Content-Type-Options: nosniff.'),
    finding('frame-protection','Clickjacking protection','low',headers['x-frame-options']||String(headers['content-security-policy']||'').includes('frame-ancestors')?'pass':'warning','Checked X-Frame-Options and CSP frame-ancestors.','Set an appropriate frame-ancestors CSP directive or X-Frame-Options header.')
  ];
  const weights={high:3,medium:2,low:1};
  const total=checks.reduce((s,x)=>s+weights[x.severity],0);
  const earned=checks.reduce((s,x)=>s+(x.status==='pass'?weights[x.severity]:x.status==='warning'?weights[x.severity]*0.5:0),0);
  return {
    url:finalUrl,statusCode:headers.statusCode||null,score:Math.round(earned/total*100),scoreMethod:'weighted-static-checks-v1',
    scoreDisclaimer:'A deterministic first-page technical snapshot, not a Google ranking score, full-site crawl, Core Web Vitals measurement or penetration test.',
    summary:{passed:checks.filter(x=>x.status==='pass').length,warnings:checks.filter(x=>x.status==='warning').length,failed:checks.filter(x=>x.status==='fail').length,total:checks.length},
    findings:checks,
    limitations:['Only the initial HTML response was inspected; linked pages and assets were not crawled.','JavaScript-rendered content may not be represented in the received HTML.','Performance, Core Web Vitals, accessibility conformance and search rankings were not measured.','Security header checks are configuration signals, not a penetration test.'],
    metadata:{auditedAt:new Date().toISOString(),version:'1.1.0',contentLength:Buffer.byteLength(source),title,descriptionPresent:Boolean(description),hasViewport:viewport,h1Count:h1,imageCount:images.length,imagesMissingAlt:missingAlt,linkCount:links.length,emptyLinkCount:emptyLinks,hasCanonical:Boolean(canonical),hasJsonLd:jsonLd,lang:lang||null,mixedContent:mixed,noindex,robotsMeta:robotsContent||null,xRobotsTag:xRobots||null,canonicalExternal,accessibility:accessibilitySignals}
  };
}
class WebsiteAuditService {
  async audit(url) {
    const response=await fetchPublicHtml(url);
    if(response.statusCode<200||response.statusCode>=400)throw fail('Website returned HTTP '+response.statusCode+'.',422,'UPSTREAM_HTTP_ERROR');
    return analyzeWebsiteHtml(response.body,response.finalUrl,{...response.headers,statusCode:response.statusCode});
  }
}
export {fetchPublicHtml};

function extractInternalLinks(html, baseUrl) {
  const links = [];
  const tags = String(html || '').match(/<a\b[^>]*>/gi) || [];
  const base = new URL(baseUrl);
  for (const tag of tags) {
    const href = attr(tag, 'href');
    if (!href || /^(mailto:|tel:|javascript:|data:)/i.test(href)) continue;
    try {
      const url = new URL(href, base);
      if (!['http:', 'https:'].includes(url.protocol) || url.origin !== base.origin) continue;
      url.hash = '';
      if (url.port || url.username || url.password) continue;
      if (url.pathname.toLowerCase().match(/\.(?:pdf|jpg|jpeg|png|gif|webp|svg|zip|mp4|mp3|css|js|woff2?)$/)) continue;
      links.push(url.toString());
    } catch {}
  }
  return [...new Set(links)];
}

function stableSiteKey(url) {
  return createHash('sha256').update(new URL(url).origin).digest('hex');
}

export async function crawlWebsite(input, options = {}) {
  const maxPages = Math.max(1, Math.min(25, Number(options.maxPages) || 10));
  const concurrency = Math.max(1, Math.min(3, Number(options.concurrency) || 2));
  const root = await validatePublicTarget(input, options.resolver || dns.lookup);
  const origin = root.url.origin;
  const fetcher = options.fetcher || ((url) => fetchPublicHtml(url, { allowedOrigin: origin }));
  const queue = [{ url: root.url.toString(), depth: 0, sourceUrl: null }];
  const queued = new Set([root.url.toString()]);
  const pages = [];
  const brokenLinks = [];
  const skipped = [];
  const workers = Array.from({ length: concurrency }, async () => {
    while (queue.length && pages.length < maxPages) {
      const item = queue.shift();
      if (!item) return;
      try {
        const response = await fetcher(item.url);
        const final = new URL(response.finalUrl);
        if (final.origin !== origin) {
          skipped.push({ url: item.url, reason: 'redirected_outside_site_origin' });
          continue;
        }
        const audit = analyzeWebsiteHtml(response.body, response.finalUrl, { ...response.headers, statusCode: response.statusCode });
        const page = { url: response.finalUrl, depth: item.depth, sourceUrl: item.sourceUrl, statusCode: response.statusCode, score: audit.score, summary: audit.summary, findings: audit.findings, metadata: audit.metadata };
        pages.push(page);
        if (response.statusCode < 200 || response.statusCode >= 300) {
          brokenLinks.push({ sourceUrl: item.sourceUrl, url: item.url, statusCode: response.statusCode, reason: 'non_success_http_status' });
        }
        if (item.depth < 2) {
          for (const link of extractInternalLinks(response.body, response.finalUrl)) {
            if (queued.has(link)) continue;
            queued.add(link);
            if (queued.size > maxPages) { skipped.push({ url: link, reason: 'page_limit_reached' }); continue; }
            queue.push({ url: link, depth: item.depth + 1, sourceUrl: response.finalUrl });
          }
        }
      } catch (error) {
        brokenLinks.push({ sourceUrl: item.sourceUrl, url: item.url, statusCode: error.statusCode || null, reason: error.code || 'fetch_failed' });
        pages.push({ url: item.url, depth: item.depth, sourceUrl: item.sourceUrl, status: 'fetch_failed', errorCode: error.code || 'FETCH_FAILED' });
      }
    }
  });
  await Promise.all(workers);
  const snapshot = {
    snapshotId: randomUUID(),
    siteOrigin: origin,
    auditedAt: new Date().toISOString(),
    crawlConfig: { maxPages, concurrency, maxDepth: 2 },
    summary: {
      pagesVisited: pages.length,
      pagesWithFetchErrors: pages.filter(p => p.status === 'fetch_failed').length,
      brokenLinks: brokenLinks.length,
      skippedUrls: skipped.length,
      averagePageScore: pages.filter(p => Number.isFinite(p.score)).length
        ? Math.round(pages.filter(p => Number.isFinite(p.score)).reduce((sum,p)=>sum+p.score,0) / pages.filter(p=>Number.isFinite(p.score)).length)
        : null,
      noindexPages: pages.filter(p => p.metadata?.noindex).length,
    },
    pages,
    brokenLinks,
    skipped,
    limitations: [
      'Crawls same-origin HTML links only, to depth 2, with a hard page cap.',
      'Does not crawl external links, images, scripts, stylesheets or downloadable documents.',
      'A successful HTTP response does not prove a page is useful or indexable; robots.txt and search-engine directives can change crawler behaviour.',
      'No browser rendering, Core Web Vitals, or WCAG conformance testing is performed.',
    ],
  };
  await localStore.initialize();
  const key = stableSiteKey(origin);
  const history = await localStore.listJSON('website-audits/' + key);
  const previous = history.sort((a,b)=>String(b.auditedAt).localeCompare(String(a.auditedAt)))[0] || null;
  if (previous) {
    const priorPages = new Map((previous.pages || []).map(page => [page.url, page]));
    const currentPages = new Map(pages.map(page => [page.url, page]));
    const pageChanges = [];
    const findingRegressions = [];
    for (const [url, page] of currentPages) {
      const prior = priorPages.get(url);
      if (!prior) { pageChanges.push({ url, change: 'added' }); continue; }
      if (Number.isFinite(page.score) && Number.isFinite(prior.score)) {
        const delta = page.score - prior.score;
        if (delta !== 0) pageChanges.push({ url, change: 'score_changed', previousScore: prior.score, currentScore: page.score, delta });
      }
      const oldFindings = new Map((prior.findings || []).map(item => [item.id, item.status]));
      for (const item of page.findings || []) {
        if (oldFindings.get(item.id) === 'pass' && item.status !== 'pass') {
          findingRegressions.push({ url, findingId: item.id, previousStatus: 'pass', currentStatus: item.status });
        }
      }
    }
    for (const url of priorPages.keys()) if (!currentPages.has(url)) pageChanges.push({ url, change: 'removed' });
    const priorBroken = new Set((previous.brokenLinks || []).map(item => item.url));
    const currentBroken = new Set(brokenLinks.map(item => item.url));
    snapshot.comparison = {
      previousSnapshotId: previous.snapshotId,
      previousAuditedAt: previous.auditedAt,
      pageChanges,
      findingRegressions,
      newBrokenLinks: [...currentBroken].filter(url => !priorBroken.has(url)),
      resolvedBrokenLinks: [...priorBroken].filter(url => !currentBroken.has(url)),
      scoreRegressions: pageChanges.filter(item => item.change === 'score_changed' && item.delta <= -10),
      disclaimer: 'Comparisons are between bounded crawl snapshots. Changes in site content, crawl coverage, transient responses or audit methodology can affect results.',
    };
  } else {
    snapshot.comparison = { previousSnapshotId: null, status: 'NO_PREVIOUS_SNAPSHOT' };
  }
  await localStore.writeJSON('website-audits/' + key + '/' + snapshot.snapshotId + '.json', snapshot);
  return snapshot;
}

export async function listWebsiteAuditHistory(input, limit = 20, resolver = dns.lookup) {
  const target = await validatePublicTarget(input, resolver);
  await localStore.initialize();
  const key = stableSiteKey(target.url.origin);
  const records = await localStore.listJSON('website-audits/' + key);
  return records.sort((a,b)=>String(b.auditedAt).localeCompare(String(a.auditedAt))).slice(0,Math.max(1,Math.min(50,Number(limit)||20)));
}
export default new WebsiteAuditService();
