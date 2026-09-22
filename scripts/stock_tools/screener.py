import pandas as pd
import numpy as np
from scipy.signal import find_peaks

def detect_vcp(df, window=150):
    """
    Phát hiện các đợt thu hẹp biến động (VCP) bằng cách tìm các đỉnh và đáy.
    Trả về danh sách các mức độ giảm giá (drawdown %).
    """
    if len(df) < window:
        window = len(df)
        
    recent = df.tail(window).copy()
    close = recent['Close'].values
    
    # Tìm đỉnh
    peaks, _ = find_peaks(close, distance=10, prominence=close.mean()*0.02)
    # Tìm đáy
    troughs, _ = find_peaks(-close, distance=10, prominence=close.mean()*0.02)
    
    contractions = []
    
    for peak_idx in peaks:
        future_troughs = [t for t in troughs if t > peak_idx]
        if not future_troughs: continue
        
        next_trough_idx = future_troughs[0]
        
        peak_price = close[peak_idx]
        trough_price = close[next_trough_idx]
        
        drop_pct = (peak_price - trough_price) / peak_price * 100
        if drop_pct > 2:
            contractions.append(round(-drop_pct, 1))
            
    return contractions[-4:] if len(contractions) > 4 else contractions

def is_vcp_contracting(contractions):
    """
    Kiểm tra xem mẫu hình VCP có đang siết chặt dần hay không.
    Mức độ giảm (drawdown) là số âm (vd: -20, -10, -5). Siết chặt nghĩa là số sau lớn hơn số trước.
    """
    if not contractions or len(contractions) < 2:
        return False
        
    if len(contractions) == 2:
        return bool(contractions[1] > contractions[0])
        
    first_half = contractions[:len(contractions)//2]
    second_half = contractions[len(contractions)//2:]
    
    avg_first = sum(first_half) / len(first_half)
    avg_second = sum(second_half) / len(second_half)
    
    return bool(avg_second > avg_first and contractions[-1] > contractions[0])


def calculate_moving_averages(df):
    """Tính toán các đường trung bình SMA 50, 150, 200 và Khối lượng."""
    df['SMA_50'] = df['Close'].rolling(window=50).mean()
    df['SMA_150'] = df['Close'].rolling(window=150).mean()
    df['SMA_200'] = df['Close'].rolling(window=200).mean()
    df['Volume_SMA_50'] = df['Volume'].rolling(window=50).mean()
    
    # Tính đỉnh đáy 52 tuần (tương đương khoảng 250 ngày giao dịch)
    df['High_52W'] = df['High'].rolling(window=250, min_periods=100).max()
    df['Low_52W'] = df['Low'].rolling(window=250, min_periods=100).min()
    
    return df

def check_minervini_trend_template(df):
    """
    Kiểm tra xem cổ phiếu có thỏa mãn Trend Template của Mark Minervini không.
    Điều kiện:
    1. Giá hiện tại > SMA 150 & SMA 200
    2. SMA 150 > SMA 200
    3. Giá hiện tại > SMA 50
    4. Giá hiện tại cao hơn ít nhất 30% so với Đáy 52 tuần
    5. Giá hiện tại nằm trong phạm vi 25% tính từ Đỉnh 52 tuần
    """
    if len(df) < 200:
        return False, "Không đủ dữ liệu 200 ngày"
        
    latest = df.iloc[-1]
    
    current_close = latest['Close']
    sma_50 = latest['SMA_50']
    sma_150 = latest['SMA_150']
    sma_200 = latest['SMA_200']
    high_52w = latest['High_52W']
    low_52w = latest['Low_52W']
    avg_vol = latest['Volume_SMA_50']
    
    # Kiểm tra NA
    if pd.isna(sma_200) or pd.isna(high_52w) or pd.isna(avg_vol):
        return False, "Thiếu dữ liệu tính toán"
        
    cond_1 = current_close > sma_150 and current_close > sma_200
    cond_2 = sma_150 > sma_200
    cond_3 = current_close > sma_50
    cond_4 = current_close >= (1.30 * low_52w)
    
    # Mở rộng biên độ nén từ 25% lên 35% để đón các mã Mid-cap biến động mạnh
    cond_5 = current_close >= (0.65 * high_52w) 
    
    # Lọc rác (Penny): Khối lượng trung bình 50 phiên phải > 100,000 cổ phiếu
    cond_6 = avg_vol > 100000
    
    if cond_1 and cond_2 and cond_3 and cond_4 and cond_5 and cond_6:
        # Phân loại quy mô dựa trên giá trị giao dịch (ước tính)
        turnover = avg_vol * current_close * 1000 # Giá thường chia 1000
        if turnover > 50_000_000_000: # > 50 tỷ / phiên
            return True, "Thỏa mãn Trend Template (Bluechip / Large-cap)"
        else:
            return True, "Thỏa mãn Trend Template (Mid-cap / Penny tiềm năng)"
    else:
        return False, "Không thỏa mãn"
