import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {readFileSync,existsSync} from 'node:fs';
const require = createRequire(new URL('./a11y_ports_browser.mjs', import.meta.url));
const root = process.env.DIAGRAMENGINE_A11Y_MODULES || '/tmp/a11y-tools';
const playwright = require(existsSync(root+'/node_modules/playwright-core/package.json') ? root+'/node_modules/playwright-core' : 'playwright-core');
const axe = require.resolve(existsSync(root+'/node_modules/axe-core/package.json') ? root+'/node_modules/axe-core' : 'axe-core');
const chrome = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const files = process.argv.slice(2);
if(!files.length)throw Error('Pass one or more installed HTML exports');
const driver = eval('('+readFileSync(new URL('./browser_a11y_ports.js', import.meta.url), 'utf8')+')');
const browser = await playwright.chromium.launch({executablePath:chrome,args:['--no-sandbox','--disable-dev-shm-usage']});
const report = {};
try{
 for(const file of files){
  const page = await browser.newPage();
  await page.goto(pathToFileURL(file).href);
  await page.addScriptTag({path:axe});
  report[file] = await driver(page);
  await page.close();
 }
}finally{
 await browser.close();
}
process.stdout.write(JSON.stringify(report,null,2)+'\n');
