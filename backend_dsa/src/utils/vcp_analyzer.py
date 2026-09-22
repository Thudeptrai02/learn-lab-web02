import pandas as pd
import numpy as np
from scipy.signal import find_peaks

def calculate_moving_averages(df):
    """Tính toán các đường trung bình SMA 50, 150, 200 và Khối lượng."""
    df = df.copy()
    if 'close' in df.columns:
        df['SMA_50'] = df['close'].rolling(window=50).mean()
        df['SMA_150'] = df['close'].rolling(window=150).mean()
        df['SMA_200'] = df['close'].rolling(window=200).mean()
    if 'volume' in df.columns:
        df['Volume_SMA_50'] = df['volume'].rolling(window=50).mean()
    if 'high' in df.columns:
        df['High_52W'] = df['high'].rolling(window=250, min_periods=100).max()
    if 'low' in df.columns:
        df['Low_52W'] = df['low'].rolling(window=250, min_periods=100).min()
    return df

def check_minervini_trend_template(df):
    """
    Kiểm tra xem cổ phiếu có thỏa mãn Trend Template của Mark Minervini không.
    """
    if len(df) < 200:
        return False, "Không đủ dữ liệu 200 ngày"
        
    latest = df.iloc[-1]
    
    current_close = latest.get('close')
    sma_50 = latest.get('SMA_50')
    sma_150 = latest.get('SMA_150')
    sma_200 = latest.get('SMA_200')
    high_52w = latest.get('High_52W')
    low_52w = latest.get('Low_52W')
    avg_vol = latest.get('Volume_SMA_50')
    
    if pd.isna(sma_200) or pd.isna(high_52w) or pd.isna(avg_vol):
        return False, "Thiếu dữ liệu tính toán"
        
    cond_1 = current_close > sma_150 and current_close > sma_200
    cond_2 = sma_150 > sma_200
    cond_3 = current_close > sma_50
    cond_4 = current_close >= (1.30 * low_52w)
    cond_5 = current_close >= (0.65 * high_52w) 
    cond_6 = avg_vol > 100000
    
    if cond_1 and cond_2 and cond_3 and cond_4 and cond_5 and cond_6:
        turnover = avg_vol * current_close * 1000
        if turnover > 50_000_000_000:
            return True, "Thỏa mãn Trend Template (Bluechip / Large-cap)"
        else:
            return True, "Thỏa mãn Trend Template (Mid-cap / Penny tiềm năng)"
    else:
        return False, "Không thỏa mãn"

def detect_vcp(df, window=150):
    if len(df) < window:
        window = len(df)
        
    recent = df.tail(window).copy()
    close = recent['close'].values
    
    peaks, _ = find_peaks(close, distance=10, prominence=close.mean()*0.02)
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
    if not contractions or len(contractions) < 2:
        return False
        
    if len(contractions) == 2:
        return bool(contractions[1] > contractions[0])
        
    first_half = contractions[:len(contractions)//2]
    second_half = contractions[len(contractions)//2:]
    
    avg_first = sum(first_half) / len(first_half)
    avg_second = sum(second_half) / len(second_half)
    
    return bool(avg_second > avg_first and contractions[-1] > contractions[0])

def evaluate_vcp(df):
    """Tổng hợp phân tích VCP để trả về chuỗi báo cáo."""
    try:
        df = calculate_moving_averages(df)
        pass_trend, msg = check_minervini_trend_template(df)
        contractions = detect_vcp(df)
        is_contracting = is_vcp_contracting(contractions)
        
        result = f"Mark Minervini Trend Template: {msg}\n"
        if contractions:
            result += f"VCP Contractions (Các vòng thắt): {', '.join([str(c) + '%' for c in contractions])}\n"
            result += f"VCP Contracting Status: {'Đang siết chặt dần (Tốt)' if is_contracting else 'Biến động lỏng (Cần theo dõi)'}\n"
        else:
            result += "VCP: Chưa hình thành vòng thắt rõ rệt.\n"
        return result
    except Exception as e:
        return f"Lỗi phân tích VCP: {e}"
