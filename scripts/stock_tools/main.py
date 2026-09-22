import pandas as pd
import json
import os
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from data_loader import get_stock_data, get_fundamental_growth
from screener import calculate_moving_averages, check_minervini_trend_template, detect_vcp, is_vcp_contracting
from rrg_plotter import calculate_rrg_metrics, plot_rrg

def get_all_symbols():
    symbols = []
    try:
        from vnstock.api.listing import Listing
        df = Listing().all_symbols()
        if hasattr(df, 'columns'):
            if 'symbol' in df.columns:
                symbols = df['symbol'].tolist()
            elif 'ticker' in df.columns:
                symbols = df['ticker'].tolist()
    except Exception as e:
        print("Lỗi khi lấy qua vnstock api, thử cách 2...")
    
    if not symbols:
        import requests
        try:
            res = requests.get('https://apipubaws.tcbs.com.vn/tcanalysis/v1/ticker', timeout=10)
            data = res.json()
            if isinstance(data, list):
                symbols = [item['ticker'] for item in data]
        except Exception as e:
            pass
            
    if not symbols or len(symbols) == 0:
        symbols = ['FPT', 'HPG', 'SSI', 'MWG', 'VNM', 'VCB', 'VIC', 'VHM', 'BID', 'CTG', 'VPB', 'TCB', 'MBB', 'ACB', 'VIB', 'STB', 'HDB', 'SHB', 'LPB', 'TPB', 'MSN', 'SAB', 'VRE', 'VJC', 'HVN', 'GAS', 'PLX', 'POW', 'BSR', 'GVR', 'PHR', 'DPR', 'KBC', 'SZC', 'IDC', 'VGC', 'DIG', 'DXG', 'NLG', 'KDH', 'NVL', 'PDR', 'HDG', 'HDC', 'DGW', 'PET', 'FRT', 'PNJ', 'DPM', 'DCM', 'BFC', 'CSV', 'DGC', 'HSG', 'NKG', 'VHC', 'ANV', 'FMC', 'IDI', 'PC1', 'REE', 'GEG', 'HDG', 'HAH', 'GMD', 'VOS', 'PVT', 'PVS', 'PVD', 'PVC']
        
    return symbols

def process_stock(sym):
    try:
        df = get_stock_data(sym)
        if df is not None and len(df) > 200:
            df = calculate_moving_averages(df)
            passed, reason = check_minervini_trend_template(df)
            vcp_contractions = detect_vcp(df)
            return sym, passed, reason, vcp_contractions
        else:
            return sym, False, "Không đủ dữ liệu", []
    except Exception as e:
        return sym, False, "Lỗi dữ liệu", []



def run_screener_and_rrg():
    print("Đang tải danh sách toàn bộ mã chứng khoán...")
    watch_list = get_all_symbols()
    watch_list = list(set([s.upper() for s in watch_list if isinstance(s, str) and len(s) == 3 and s.isalpha()]))
    print(f"Tổng số mã cần quét: {len(watch_list)}")
    
    passed_stocks = []
    all_details = []
    market = 'VN'
    benchmark = 'VNINDEX'
    
    start_time = time.time()
    print("Bắt đầu quét đa luồng...")
    
    with ThreadPoolExecutor(max_workers=5) as executor:
        futures = {executor.submit(process_stock, sym): sym for sym in watch_list}
        count = 0
        
        for future in as_completed(futures):
            count += 1
            if count % 50 == 0:
                print(f"Tiến độ: {count}/{len(watch_list)} mã đã quét...")
                
            sym, passed, reason, vcp_contractions = future.result()
            
            if passed:
                print(f"  [+] {sym}: {reason}. VCP: {vcp_contractions}")
                passed_stocks.append(sym)
                
            all_details.append({
                "symbol": sym, 
                "passed": passed, 
                "reason": reason, 
                "vcp_contractions": vcp_contractions
            })
            
    print(f"\n=> Đã quét xong {len(watch_list)} mã trong {time.time() - start_time:.1f} giây.")
    print(f"=> Đã tìm thấy {len(passed_stocks)} mã thỏa mãn Trend Template: {passed_stocks}")
    
    print("\n--- BẮT ĐẦU CÀO DỮ LIỆU CƠ BẢN (CANSLIM) ---")
    for d in all_details:
        if d['passed']:
            fa = get_fundamental_growth(d['symbol'])
            d['fundamental'] = fa
            if fa:
                print(f"  [+] {d['symbol']}: Doanh thu {fa['rev_growth']}%, Lợi nhuận {fa['profit_growth']}% (Qúy {fa['recent_quarter']})")
            else:
                print(f"  [-] {d['symbol']}: Không có dữ liệu BCTC")
    
    # Chấm điểm và sắp xếp VCP (đưa các mã nén chuẩn nhất lên đầu)
    for d in all_details:
        score = 0
        if d['passed']:
            score += 1000
        
        vcp = d['vcp_contractions']
        is_contracting = is_vcp_contracting(vcp)
        
        if is_contracting:
            score += 500
            score += (50 - abs(vcp[-1]))  # Nhịp cuối nén càng chặt (gần 0) thì điểm càng cao
        elif vcp and len(vcp) >= 2:
            score += (50 - abs(vcp[-1]))  # Nếu không chuẩn VCP nhưng nén chặt vẫn được cộng điểm nhỏ
        elif vcp and len(vcp) == 1:
            score += 10
            
        d['is_ideal_vcp'] = is_contracting
        d['score'] = score
    # Sắp xếp danh sách giảm dần theo điểm số
    all_details.sort(key=lambda x: x['score'], reverse=True)
    
    # Xóa cột score để JSON gọn gàng
    for d in all_details:
        del d['score']

    # 2. Vẽ biểu đồ RRG cho các mã
    if len(passed_stocks) > 0:
        print("\n--- BẮT ĐẦU TÍNH TOÁN VÀ VẼ BIỂU ĐỒ RRG ---")
        try:
            rs_ratio_df, rs_momentum_df = calculate_rrg_metrics(passed_stocks, benchmark_symbol=benchmark, market=market, days=250)
            plot_rrg(rs_ratio_df, rs_momentum_df, tail_length=15)
            
            # Cập nhật thông tin RRG vào JSON
            latest_ratio = rs_ratio_df.iloc[-1]
            latest_momentum = rs_momentum_df.iloc[-1]
            
            for d in all_details:
                sym = d['symbol']
                if sym in latest_ratio.index and sym in latest_momentum.index:
                    ratio = latest_ratio[sym]
                    momentum = latest_momentum[sym]
                    
                    quadrant = "UNKNOWN"
                    if not pd.isna(ratio) and not pd.isna(momentum):
                        if ratio >= 100 and momentum >= 100:
                            quadrant = "LEADING"
                        elif ratio >= 100 and momentum < 100:
                            quadrant = "WEAKENING"
                        elif ratio < 100 and momentum < 100:
                            quadrant = "LAGGING"
                        elif ratio < 100 and momentum >= 100:
                            quadrant = "IMPROVING"
                            
                    d['rrg_quadrant'] = quadrant
                    d['rs_momentum'] = round(momentum, 2) if not pd.isna(momentum) else None
        except Exception as e:
            print(f"Lỗi khi vẽ RRG: {e}")
    else:
        print("Không có mã nào để vẽ RRG.")

    # Lưu kết quả ra file JSON
    data_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'data'))
    os.makedirs(data_dir, exist_ok=True)
    out_json = os.path.join(data_dir, 'stock_screener_results.json')
    with open(out_json, 'w', encoding='utf-8') as f:
        json.dump({"passed": passed_stocks, "details": all_details, "total_scanned": len(watch_list)}, f, ensure_ascii=False, indent=2)
    print(f"Đã lưu kết quả bộ lọc vào {out_json}")

if __name__ == "__main__":
    run_screener_and_rrg()
