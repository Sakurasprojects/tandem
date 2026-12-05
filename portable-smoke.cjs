const {chromium}=require('playwright-core');
const {spawn}=require('node:child_process');
const fs=require('node:fs/promises');
const path=require('node:path');
const assert=require('node:assert/strict');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const qa=await fs.mkdtemp(path.resolve('..','portable-')),profile=path.join(qa,'profile'),folder=path.join(qa,'project');
  await fs.mkdir(profile);await fs.mkdir(folder);
  await fs.writeFile(path.join(folder,'hello.py'),'print("Hello")\n');
  await fs.writeFile(path.join(profile,'folders.json'),JSON.stringify([folder]));
  const child=spawn(path.resolve(process.argv[2]),['--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile],{windowsHide:true,stdio:'ignore'});
  let browser;
  try{
    let port;
    for(let i=0;i<150&&!port;i++){try{port=(await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];}catch{await sleep(300);}}
    if(!port)throw Error('Portable app did not start');
    browser=await chromium.connectOverCDP('http://127.0.0.1:'+port);
    const ctx=browser.contexts()[0];let page;
    for(let i=0;i<80;i++){page=ctx.pages().find(p=>p.url().includes('index.html'));if(page)break;await sleep(150);}
    if(!page)throw Error('No editor window');
    await page.locator('.recentRow').click();await page.locator('.treeRow[title="hello.py"]').click();
    await page.locator('.cm-content').press('Control+End');await page.keyboard.insertText('# portable verified');await page.keyboard.press('Control+s');
    for(let i=0;i<80;i++){if((await fs.readFile(path.join(folder,'hello.py'),'utf8')).includes('portable verified'))break;await sleep(100);}
    assert.match(await fs.readFile(path.join(folder,'hello.py'),'utf8'),/portable verified/);
    await page.locator('#sessionBtn').click();await page.locator('#host').click();
    assert.match(await page.locator('#dialogTitle').innerText(),/Share project files/);
    await page.locator('#closeDialog').click();await page.close();
    console.log('PASS: launched portable executable, opened project, edited and saved Python, opened collaboration picker.');
  }finally{if(browser)await browser.close().catch(()=>{});if(child.exitCode===null){await Promise.race([new Promise(r=>child.once('exit',r)),sleep(4000)]);if(child.exitCode===null)child.unref();}}
})().catch(e=>{console.error(e);process.exitCode=1;});

