// Service worker: injects the picker into the current tab when the toolbar icon is clicked,
// explains pages Chrome won't let it run on, and opens the bundled help page when the panel asks.
// No network calls.

const TITLE = "TrueSquare: copy a table on this page (Alt+Shift+E)";

async function resetTab(tabId: number): Promise<void> {
  await chrome.action.setBadgeText({ tabId, text: "" });
  await chrome.action.setTitle({ tabId, title: TITLE });
  await chrome.action.setPopup({ tabId, popup: "" });
}

chrome.action.onClicked.addListener(async (tab) => {
  if (tab.id === undefined) return;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
    await resetTab(tab.id);
  } catch (err) {
    // Chrome blocks extensions on chrome:// pages, the Web Store and its PDF viewer.
    // Logged so the real reason shows under "Errors" on chrome://extensions.
    console.warn("TrueSquare could not inject into this tab:", err);
    await chrome.action.setBadgeText({ tabId: tab.id, text: "!" });
    await chrome.action.setTitle({ tabId: tab.id, title: "TrueSquare can't run on this page. Click for why." });
    // From now on, clicking the icon on this tab opens a short explanation instead of failing silently;
    // show it right away where Chrome allows it.
    await chrome.action.setPopup({ tabId: tab.id, popup: "cant-run.html" });
    try {
      await chrome.action.openPopup();
    } catch {
      /* older Chrome: the badge and the next click carry the message */
    }
  }
});

// A tab that navigates starts fresh: no stale "!" or "can't run" popup on a page that works.
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status === "loading") void resetTab(tabId).catch(() => {});
});

// The panel's "?" button. Opening an extension page from a web page needs the service worker;
// tabs.create needs no extra permission.
chrome.runtime.onMessage.addListener((msg: unknown, sender) => {
  if (sender.id !== chrome.runtime.id) return;
  if ((msg as { type?: string })?.type === "truesquare:open-help") {
    void chrome.tabs.create({ url: chrome.runtime.getURL("help.html") });
  }
});
