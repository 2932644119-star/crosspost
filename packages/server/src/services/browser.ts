import { chromium, Browser } from "playwright";

let browserInstance: Browser | null = null;
let launching: Promise<Browser> | null = null;

export async function getBrowser(): Promise<Browser> {
  // If already connected, return immediately
  if (browserInstance && browserInstance.isConnected()) {
    return browserInstance;
  }

  // If a launch is in progress, wait for it
  if (launching) {
    try {
      browserInstance = await launching;
      return browserInstance;
    } catch {
      launching = null;
      // Fall through to retry
    }
  }

  // Clean up stale reference
  if (browserInstance) {
    try { await browserInstance.close(); } catch {}
    browserInstance = null;
  }

  // Launch new browser
  launching = chromium.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-blink-features=AutomationControlled",
    ],
  });

  try {
    browserInstance = await launching;
    console.log("[browser] Playwright browser launched");
    return browserInstance;
  } finally {
    launching = null;
  }
}

export async function closeBrowser(): Promise<void> {
  if (browserInstance) {
    await browserInstance.close();
    browserInstance = null;
    console.log("[browser] Playwright browser closed");
  }
}
