export const prerender = false;

export const POST = async ({ request }) => {
  try {
    const { track = 'm1', currentScore = 300, dailyMinutes = 45, weakParts = [] } = await request.json();
    const trackNames = {
      m1: 'Mất gốc (0 → 450+)',
      m2: 'Tầm trung (450 → 750+)',
      m3: 'Nâng cao (750 → 990)',
    };
    const trackLabel = trackNames[track] || trackNames.m1;
    const weakText = Array.isArray(weakParts) && weakParts.length ? weakParts.join(', ') : 'Chưa rõ';

    const apiKey = import.meta.env.GEMINI_API_KEY;
    if (!apiKey) {
      return new Response(
        JSON.stringify({
          ok: true,
          source: 'rule',
          plan: `Lộ trình ${trackLabel} (${dailyMinutes} phút/ngày):\n• Ưu tiên xử lý trước: ${weakText}.\n• Chia thời gian: 40% Ngữ pháp/Từ vựng nền + 60% luyện từng Part theo nấc thang 3D từ Part 1 → Part 7.\n• Cuối mỗi tuần làm 1 bài kiểm tra ngắn để đo mức tăng điểm trước khi mở khóa nấc tiếp theo.`,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const prompt = `Bạn là chuyên gia luyện thi TOEIC ETS. Học viên đang ở mức ${currentScore} điểm, chọn lộ trình "${trackLabel}", có ${dailyMinutes} phút/ngày, phần yếu nhất: ${weakText}.
Hãy viết tư vấn lộ trình ngắn gọn bằng tiếng Việt (tối đa 5 gạch đầu dòng súc tích, thực chiến) chỉ rõ:
1) Cần học cả 7 Part nhưng phân bổ độ sâu & chỉ tiêu đúng tối thiểu từng Part thế nào ở mức này.
2) Cách chia ${dailyMinutes} phút mỗi ngày giữa Ngữ pháp/Từ vựng và Luyện đề.
3) Cảnh báo 1 lỗi sai chí mạng hay gặp nhất ở mốc ${trackLabel}.`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      }
    );
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Empty AI response');

    return new Response(JSON.stringify({ ok: true, source: 'gemini', plan: text.trim() }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch {
    return new Response(
      JSON.stringify({
        ok: true,
        source: 'fallback',
        plan: '• Giữ nhịp đều mỗi ngày theo đúng 9 nấc thang trên bản đồ 3D (Nền tảng → Part 1–7 → Thi thử).\n• Không học nhảy cóc: hoàn thành mục tiêu điểm của từng Part ở mốc hiện tại rồi mới nâng độ khó.\n• Luôn xem kỹ giải thích 3 tầng sau mỗi lần làm sai để không lặp lại bẫy paraphrase.',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }
};
