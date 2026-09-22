// Chrome Extension Background Service Worker
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'process_single_video') {
    const { id, title } = request;
    
    // Clean filename for Windows OS
    let safeName = title.replace(/[\/\\:*?"<>|]/g, "_").trim();
    if (!safeName.toLowerCase().endsWith(".mp4")) {
      safeName += ".mp4";
    }

    // Open video tab in background
    chrome.tabs.create({ url: `https://drive.google.com/file/d/${id}/view`, active: false }, (newTab) => {
      // Wait 6 seconds for video player to load and extension stream sniffer to catch it
      setTimeout(() => {
        // Attempt chrome.downloads.download if direct link is obtainable, or let sniffer handle it
        if (newTab && newTab.id) {
          chrome.tabs.remove(newTab.id, () => {
            // Check if removal error occurred
            if (chrome.runtime.lastError) {}
          });
        }
        sendResponse({ success: true, filename: safeName });
      }, 6000);
    });

    return true; // Keep async channel open
  }
});
