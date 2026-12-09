const { chromium } = require('playwright');
const assert = require('node:assert/strict');
(async () => {
 const browser = await chromium.launch({channel:'chrome'});
 const context = await browser.newContext({viewport:{width:320,height:800}});
 await context.route('**/api/v1/account', r => r.fulfill({json:{account:null}}));
 await context.route('**/api/v1/health/ready', r => r.fulfill({json:{status:'ok'}}));
 await context.route('**/api/v1/dashboards/shared/**', r => r.fulfill({status:404,json:{error:{code:'NOT_FOUND',message:'Link not found',request_id:'fixture'}}}));
 const page = await context.newPage();
 const root = 'http://127.0.0.1:3302';
 const widths=[320,375,390,430,768,820,1024,1280,1440,1920];
 const errors=[];
 page.on('pageerror', e => errors.push(e.message.split('\n')[0]));
 const failures=[];
 for (const route of ['workspace','data-upload','dashboard-library','reports','analyst-tools','workspaces','settings','shared/test']) {
  const res=await page.goto(root+'/'+route,{timeout:60000});
  console.log(route, res.status(), (await page.locator('h1').allTextContents()).join(', '));
  if (res.status()!==200) failures.push(route+' HTTP '+res.status());
  for (const width of widths) {
   await page.setViewportSize({width,height:820});
   const overflow=await page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth);
   if (overflow) failures.push(route+' '+width+' overflow '+overflow);
  }
 }
 await page.setViewportSize({width:320,height:800});
 await page.goto(root+'/data-upload');
 await page.getByLabel('Select files').setInputFiles({name:'Retail sales.csv', mimeType:'text/csv', buffer: Buffer.from('Date,Region,Revenue,Gross Margin\n2026-01-01,North,14,6\n2026-02-01,South,22,8\n2026-03-01,East,19,12')});
 await page.getByRole('button',{name:'Generate dashboard',exact:true}).click();
 await page.locator('.live-dashboard').waitFor();
 await page.locator('.live-dashboard canvas').first().waitFor();
 for (const width of widths) {
  await page.setViewportSize({width,height:880});
  const metrics=await page.evaluate(()=>{
   const rect=sel=>document.querySelector(sel)?.getBoundingClientRect();
   return {overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth, chartWidth:Math.round(rect('.dashboard-chart')?.width||0), overviewTop:Math.round(rect('.live-dashboard')?.top||0), chartTop:Math.round(rect('.dashboard-chart')?.top||0), canvasWidth:Math.round(rect('.dashboard-chart canvas')?.width||0)};
  });
  console.log('Generated dashboard',width,metrics);
  if (metrics.overflow) failures.push('generated '+width+' overflow '+metrics.overflow);
  if([320,820,1440].includes(width)) await page.screenshot({path:'qa-generated-'+width+'.png'});
 }
 await page.setViewportSize({width:320,height:740});
 await page.getByRole('button',{name:'Save to account',exact:true}).click();
 const dialog=page.getByRole('dialog');
 await dialog.waitFor();
 const box=await dialog.boundingBox();
 console.log('Guest sign-in dialog', box);
 if (box.x<0||box.x+box.width>320||box.y<0||box.y+box.height>740) failures.push('dialog outside viewport');
 await page.screenshot({path:'qa-sign-in-320.png'});
 await page.getByRole('button',{name:'Cancel',exact:true}).click();
 await page.getByRole('searchbox',{name:'Filter records'}).fill('North');
 const exportToggle = page.getByText('Export dashboard',{exact:true});
 await exportToggle.click();
 const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button',{name:'Download PNG'}).click()]);
 console.log('Guest download', file.suggestedFilename());
 console.log('Page errors',errors);
 console.log('Failures',failures);
 assert.deepEqual([...errors,...failures],[]);
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
