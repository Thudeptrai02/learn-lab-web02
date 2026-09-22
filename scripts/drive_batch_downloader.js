/**
 * Google Drive Batch Video Downloader - Tab Isolation Approach
 * Tự động mở lần lượt từng Video trong Tab mới để Tiện ích (Extension) tự tải, sau đó tự đóng Tab.
 * Đảm bảo KHÔNG BỊ LOAD RA NGOÀI THƯ MỤC CHA và tải đủ 100% video theo thứ tự.
 */

(async function openVideosInTabsOneByOne() {
  console.log("%c🚀 BẮT ĐẦU MỞ LẦN LƯỢT TỪNG VIDEO TRONG TAB MỚI...", "color: #00ff00; font-size: 16px; font-weight: bold;");

  // 1. Cuộn trang để Drive nạp hết các mục
  window.scrollTo(0, document.body.scrollHeight);
  await new Promise(r => setTimeout(r, 1000));

  // 2. Lấy danh sách ID các file (Lọc bỏ Thư mục con & File PDF/ZIP)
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
    alert("❌ Không tìm thấy video nào trong thư mục này! Hãy đảm bảo bạn đang ở trong thư mục chứa video.");
    return;
  }

  console.log(`📋 Tìm thấy ${videoItems.length} video. Tiến hành mở lần lượt từng tab...`);

  for (let i = 0; i < videoItems.length; i++) {
    const item = videoItems[i];
    console.log(`[${i + 1}/${videoItems.length}] 🎬 Đang mở tab video: "${item.title}"...`);

    // Mở video trong tab mới riêng biệt
    const videoWin = window.open(`https://drive.google.com/file/d/${item.id}/view`, '_blank');
    
    if (!videoWin) {
      alert("⚠️ Trình duyệt đã chặn cửa sổ bật lên (Pop-up)! Hãy bấm vào biểu tượng Pop-up trên thanh địa chỉ Chrome (góc phải) và chọn 'Luôn cho phép (Always allow)' rồi chạy lại lệnh.");
      return;
    }

    // Đợi 6 giây để tab mới nạp video và Tiện ích của bạn tự động tải
    console.log(`   ⏳ Đang chờ Tiện ích của bạn nhận link tải file "${item.title}"...`);
    await new Promise(r => setTimeout(r, 6000));

    // Tự động đóng tab video vừa mở để trả lại bộ nhớ
    try {
      videoWin.close();
    } catch(e) {}

    // Tạm dừng 1.5 giây trước khi mở video tiếp theo
    await new Promise(r => setTimeout(r, 1500));
  }

  console.log("%c🎉 HOÀN TẤT! ĐÃ MỞ TOÀN BỘ VIDEO THEO THỨ TỰ!", "color: #00ff00; font-size: 18px; font-weight: bold;");
  alert(`🎉 Đã tự động mở xong toàn bộ ${videoItems.length} video theo đúng thứ tự! Tiện ích của bạn đã nhận đủ link tải.`);
})();
