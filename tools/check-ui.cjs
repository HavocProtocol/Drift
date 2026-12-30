// Optional local checks for the shared desktop and mobile interface.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');
const ui = path.join(__dirname, '..', 'ui');
const types = {js:'application/javascript', css:'text/css', html:'text/html', mp3:'audio/mpeg', woff2:'font/woff2', png:'image/png'};
const server = http.createServer((req, res) => {
  const file = req.url.split('?')[0].slice(1);
  if (!/^[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(file) || !fs.existsSync(path.join(ui, file))) {
    res.writeHead(404).end();
    return;
  }
  res.setHeader('Content-Type', types[file.split('.').pop()] || 'application/octet-stream');
  fs.createReadStream(path.join(ui, file)).pipe(res);
});
(async () => {
  process.chdir(__dirname);
  let browser;
  try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(0,'127.0.0.1',resolve));
    const options = {headless:true, args:['--mute-audio','--autoplay-policy=no-user-gesture-required']};
    try {
      browser = await chromium.launch(options);
    } catch (err) {
      if (!err.message.includes("Executable doesn't exist")) throw err;
      browser = await chromium.launch({...options, channel:'msedge'});
    }
    console.log('UI browser', browser.version());
    if(process.argv.includes('--community')){
      await require('./check-community.cjs')(browser,'http://127.0.0.1:'+server.address().port+'/index.html');
      return;
    }
    if(process.argv.includes('--29')){
      await require('./check-29.cjs')(browser,'http://127.0.0.1:'+server.address().port+'/index.html');
      return;
    }
    if(process.argv.includes('--28')){
      await require('./check-28.cjs')(browser,'http://127.0.0.1:'+server.address().port+'/index.html');
      return;
    }
    if(process.argv.includes('--27')){
      await require('./check-27.cjs')(browser,'http://127.0.0.1:'+server.address().port+'/index.html');
      return;
    }
    if(process.argv.includes('--next')){
      await require('./check-next.cjs')(browser,'http://127.0.0.1:'+server.address().port+'/index.html');
      return;
    }
    if(process.argv.includes('--26')){
      await require('./check-26.cjs')(browser,'http://127.0.0.1:'+server.address().port+'/index.html');
      return;
    }
    if(process.argv.includes('--25')){
      await require('./check-25.cjs')(browser,'http://127.0.0.1:'+server.address().port+'/index.html');
      return;
    }
    if(process.argv.includes('--24')){
      await require('./check-24.cjs')(browser,'http://127.0.0.1:'+server.address().port+'/index.html',process.argv.at(-1));
      return;
    }
    if (process.argv.includes('--workspace')) {
      await require('./check-workspace.cjs')(browser,'http://127.0.0.1:'+server.address().port+'/index.html');
      return;
    }
    if (process.argv.includes('--updates')) {
      await require('./check-updates.cjs')(browser,'http://127.0.0.1:'+server.address().port+'/index.html');
      return;
    }
    if (process.argv.includes('--android')) {
      await require('./check-mobile.cjs')(browser,'http://127.0.0.1:'+server.address().port+'/index.html');
      return;
    }
    if (process.argv.includes('--discord')) {
      await require('./check-discord.cjs')(browser,'http://127.0.0.1:'+server.address().port+'/index.html');
      return;
    }
    const page = await browser.newPage({viewport:{width:1360,height:820}});
    page.on('pageerror', error => {console.error(error); process.exitCode=1});
    const url = 'http://127.0.0.1:'+server.address().port+'/index.html';
    await page.goto(url);
    await require('./qa2.cjs')(page);
    if (process.argv.includes('--features')) {
      await page.close();
      const studio = await browser.newPage({viewport:{width:1360,height:820}});
      studio.on('pageerror', error => {console.error(error); process.exitCode=1});
      await require('./check-studio.cjs')(studio, url);
      await studio.close();
      await require('./check-discord.cjs')(browser,url);
    }
  } finally {
    if (browser) await browser.close();
    server.close();
  }
})().catch(error => { console.error(error); process.exitCode=1 });
