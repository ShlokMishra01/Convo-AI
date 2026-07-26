const { chromium } = require("playwright-core");
const OUT="/private/tmp/claude-501/-Users-kumarajay/5a52a383-04b9-47b3-9854-8e87454f0a21/scratchpad";
(async()=>{
 const b=await chromium.launch({executablePath:"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",headless:true});
 const p=await b.newPage({viewport:{width:1500,height:1000}});
 const errs=[]; p.on("pageerror",e=>errs.push(e.message.slice(0,160)));
 await p.goto("http://agency1.localhost:3000/login",{waitUntil:"networkidle"});
 await p.fill('input[type="email"]',"owner1@agency1.com");
 await p.fill('input[type="password"]',"password123");
 await p.click('button[type="submit"]');
 await p.waitForTimeout(5500);
 await p.goto("http://agency1.localhost:3000/dashboard/leads",{waitUntil:"networkidle"});
 await p.waitForTimeout(3000);
 await p.locator('button:has-text("Add Lead")').first().click();
 await p.waitForTimeout(2000);
 const d=p.locator('[role="dialog"]').first();
 await d.screenshot({path:`${OUT}/addlead-1.png`});
 // type an existing phone to trigger the duplicate warning
 const existing = await p.evaluate(async()=>{ return null; });
 const inputs = d.locator('input');
 const n = await inputs.count();
 console.log("dialog inputs:", n);
 await b.close();
 console.log("errors:", errs.length?errs:"none");
})();
