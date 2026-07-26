const { chromium } = require("playwright-core");
const OUT = "/private/tmp/claude-501/-Users-kumarajay/5a52a383-04b9-47b3-9854-8e87454f0a21/scratchpad";
const BASE = "http://agency1.localhost:3000";   // deliberately Agency 1's host
(async () => {
  const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
  const p = await b.newPage({ viewport: { width: 1500, height: 950 } });
  p.on("pageerror", e => console.log("PAGEERROR:", e.message.slice(0,150)));
  await p.goto(`${BASE}/register`, { waitUntil: "networkidle" });
  await p.fill("#firstName", "Ajay");
  await p.fill("#companyName", "Kaya Health");
  await p.fill("#email", "wscheck@example.com");
  await p.fill("#password", "password123");
  await p.click('button[type="submit"]');
  await p.waitForURL(/dashboard/, { timeout: 30000 });
  await p.waitForTimeout(4500);
  const top = await p.locator("h1").first().innerText().catch(()=> "n/a");
  console.log("signed up as 'Kaya Health', visiting on agency1.localhost");
  console.log("  topbar shows:", JSON.stringify(top));
  const body = await p.locator("body").innerText();
  console.log("  page mentions 'Agency 1':", /Agency 1/.test(body));
  await p.screenshot({ path: `${OUT}/ws-check.png` });
  await b.close();
})();
