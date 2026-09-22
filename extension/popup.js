document.addEventListener('DOMContentLoaded', () => {
  const startBtn = document.getElementById('startBtn');
  const progressSection = document.getElementById('progressSection');
  const statusText = document.getElementById('statusText');
  const percentText = document.getElementById('percentText');
  const progressBar = document.getElementById('progressBar');
  const logBox = document.getElementById('logBox');

  function log(msg, type = 'info') {
    const div = document.createElement('div');
    div.className = `log-item log-${type}`;
    div.innerText = msg;
    logBox.appendChild(div);
    logBox.scrollTop = logBox.scrollHeight;
  }

  function setProgress(current, total, currentTitle = '') {
    const percent = Math.round((current / total) * 100);
    progressBar.style.width = `${percent}%`;
    percentText.innerText = `${percent}%`;
    statusText.innerText = `[${current}/${total}] ${currentTitle}`;
  }

  startBtn.addEventListener('click', async () => {
    // Disable button & show progress
    startBtn.disabled = true;
    progressSection.style.display = 'block';
    logBox.innerHTML = '';
    log('🔍 Đang kiểm tra trang Google Drive...', 'info');

    // Get active tab
    const [tab] = await chrome.tabs.query({ active: true, currentWindowId: chrome.windows.WINDOW_ID_CURRENT });
    
    if (!tab || !tab.url || !tab.url.includes('drive.google.com')) {
      log('❌ Vui lòng mở trang thư mục Google Drive trước khi bấm nút!', 'error');
      startBtn.disabled = false;
      return;
    }

    log('📋 Đang quét danh sách file Video trong thư mục...', 'info');

    // Inject content script to extract video items
    chrome.tabs.sendMessage(tab.id, { action: 'extract_videos' }, async (response) => {
      if (chrome.runtime.lastError || !response || !response.success) {
        // Content script might not be loaded yet, inject it manually
        try {
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['content.js']
          });

          // Retry sending message
          chrome.tabs.sendMessage(tab.id, { action: 'extract_videos' }, (res) => {
            if (!res || !res.success) {
              log(`❌ ${res ? res.error : 'Không thể kết nối với trang Drive. Hãy F5 lại trang Drive rồi thử lại!'}`, 'error');
              startBtn.disabled = false;
            } else {
              processVideos(res.items, tab.id);
            }
          });
        } catch (e) {
          log(`❌ Lỗi: ${e.message}`, 'error');
          startBtn.disabled = false;
        }
      } else {
        processVideos(response.items, tab.id);
      }
    });
  });

  async function processVideos(items, tabId) {
    log(`✅ Tìm thấy ${items.length} file Video hợp lệ!`, 'success');
    log('🚀 Bắt đầu quá trình tải hàng loạt...', 'warn');

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      setProgress(i + 1, items.length, item.title);
      log(`[${i + 1}/${items.length}] 📥 Đang mở tab tải: "${item.title}"...`, 'info');

      // Request background service worker to process download for this video ID
      const result = await new Promise((resolve) => {
        chrome.runtime.sendMessage({
          action: 'process_single_video',
          tabId: tabId,
          id: item.id,
          title: item.title,
          index: i + 1,
          total: items.length
        }, (res) => resolve(res));
      });

      if (result && result.success) {
        log(`   ✅ Đã kích hoạt tải: "${item.title}"`, 'success');
      } else {
        log(`   ⚠️ Không tải được: "${item.title}" (${result ? result.error : 'Lỗi không xác định'})`, 'error');
      }

      // Pause 2 seconds between downloads
      await new Promise(r => setTimeout(r, 2000));
    }

    setProgress(items.length, items.length, 'Hoàn tất!');
    log('🎉 HOÀN TẤT! ĐÃ TẢI XONG TOÀN BỘ VIDEO TRONG THƯ MỤC!', 'success');
    startBtn.disabled = false;
  }
});
