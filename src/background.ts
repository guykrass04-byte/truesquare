// Service worker: injects the picker into the current tab when the toolbar icon is clicked.
// No network calls, no storage, no listeners on any other event.

chrome.action.onClicked.addListener(async (tab) => {
  if (tab.id === undefined) return;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
    await chrome.action.setBadgeText({ tabId: tab.id, text: "" });
  } catch {
    // Chrome blocks extensions on chrome:// pages, the Web Store, and some PDFs.
    await chrome.action.setBadgeText({ tabId: tab.id, text: "!" });
    await chrome.action.setTitle({ tabId: tab.id, title: "TrueSquare can't run on this page" });
  }
});
