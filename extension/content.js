// Content script injected into Google Drive pages
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'extract_videos') {
    (async () => {
      // Scroll down to load lazy-loaded elements
      window.scrollTo(0, document.body.scrollHeight);
      await new Promise(r => setTimeout(r, 1000));

      const rawItems = Array.from(document.querySelectorAll('div[data-id]'));
      
      const videoItems = rawItems.map(el => {
        const id = el.getAttribute('data-id');
        const mime = (el.getAttribute('data-mime-type') || el.getAttribute('data-mimetype') || '').toLowerCase();
        const titleEl = el.querySelector('[aria-label]') || el;
        const title = (titleEl.getAttribute('aria-label') || el.innerText || '').trim();
        return { id, title, mime };
      }).filter(item => {
        if (!item.id || item.id.length < 15) return false;
        if (item.mime.includes('folder') || item.mime === 'application/vnd.google-apps.folder') return false;
        
        const lowerTitle = item.title.toLowerCase();
        if (lowerTitle.includes('thư mục') || lowerTitle.includes('folder')) return false;
        if (/\.(pdf|zip|rar|7z|docx?|xlsx?|txt|jpg|jpeg|png|gif|html|gsheet|gdoc)$/i.test(lowerTitle)) return false;

        return true;
      }).filter((item, index, self) => self.findIndex(t => t.id === item.id) === index);

      if (videoItems.length === 0) {
        sendResponse({ success: false, error: 'Thư mục này không chứa video trực tiếp nào!' });
      } else {
        sendResponse({ success: true, items: videoItems });
      }
    })();
    return true; // Keep message channel open for async response
  }
});
