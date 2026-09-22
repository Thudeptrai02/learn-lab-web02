import pandas as pd
import numpy as np
import plotly.graph_objects as go
from data_loader import get_stock_data

def calculate_rrg_metrics(symbols, benchmark_symbol='VNINDEX', market='VN', days=200):
    """
    Tính toán RS-Ratio và RS-Momentum cho danh sách cổ phiếu so với Benchmark.
    """
    # 1. Tải dữ liệu Benchmark
    print(f"Đang tải dữ liệu Benchmark ({benchmark_symbol})...")
    benchmark_df = get_stock_data(benchmark_symbol, market=market, days=days)
    
    if benchmark_df is None or benchmark_df.empty:
        raise ValueError(f"Không lấy được dữ liệu Benchmark: {benchmark_symbol}")
        
    # Tạo DataFrame chứa giá Close của tất cả các mã
    price_df = pd.DataFrame()
    price_df['Date'] = benchmark_df['Date']
    price_df.set_index('Date', inplace=True)
    price_df[benchmark_symbol] = benchmark_df.set_index('Date')['Close']
    
    for sym in symbols:
        df = get_stock_data(sym, market=market, days=days)
        if df is not None and not df.empty:
            df.set_index('Date', inplace=True)
            # Cắt bớt phần timestamp nếu có để dễ join
            price_df[sym] = df['Close']
            
    # Bỏ các dòng NaN
    price_df.dropna(inplace=True)
    
    # 2. Tính toán RS (Relative Strength) = Giá Cổ Phiếu / Giá Benchmark
    rs_df = pd.DataFrame(index=price_df.index)
    for sym in symbols:
        if sym in price_df.columns:
            rs_df[sym] = price_df[sym] / price_df[benchmark_symbol]
            
    # 3. Tính JdK RS-Ratio và RS-Momentum
    window = 14
    
    rs_ratio_df = pd.DataFrame(index=rs_df.index)
    rs_momentum_df = pd.DataFrame(index=rs_df.index)
    
    for sym in rs_df.columns:
        # Tính đường trung bình của RS
        rs_sma = rs_df[sym].rolling(window=window).mean()
        # Chuẩn hóa về mức 100
        mean_rs = rs_df[sym].rolling(window=window*2).mean()
        rs_ratio = 100 + ((rs_sma - mean_rs) / mean_rs) * 1000 # Khuếch đại để dễ nhìn
        
        # Động lượng = Tốc độ thay đổi của RS-Ratio
        rs_momentum = 100 + (rs_ratio.diff(window//2)) * 5
        
        rs_ratio_df[sym] = rs_ratio
        rs_momentum_df[sym] = rs_momentum
        
    return rs_ratio_df, rs_momentum_df

def plot_rrg(rs_ratio_df, rs_momentum_df, tail_length=10):
    """
    Vẽ biểu đồ RRG sử dụng Plotly.
    """
    fig = go.Figure()
    
    # Vẽ các vùng phần tư
    fig.add_shape(type="rect", x0=90, y0=100, x1=100, y1=110, fillcolor="rgba(0,0,255,0.1)", line_width=0)
    fig.add_shape(type="rect", x0=100, y0=100, x1=110, y1=110, fillcolor="rgba(0,255,0,0.1)", line_width=0)
    fig.add_shape(type="rect", x0=100, y0=90, x1=110, y1=100, fillcolor="rgba(255,255,0,0.1)", line_width=0)
    fig.add_shape(type="rect", x0=90, y0=90, x1=100, y1=100, fillcolor="rgba(255,0,0,0.1)", line_width=0)
    
    # Thêm text cho các vùng
    fig.add_annotation(x=95, y=105, text="IMPROVING", showarrow=False, font=dict(color="blue", size=20), opacity=0.3)
    fig.add_annotation(x=105, y=105, text="LEADING", showarrow=False, font=dict(color="green", size=20), opacity=0.3)
    fig.add_annotation(x=105, y=95, text="WEAKENING", showarrow=False, font=dict(color="orange", size=20), opacity=0.3)
    fig.add_annotation(x=95, y=95, text="LAGGING", showarrow=False, font=dict(color="red", size=20), opacity=0.3)

    colors = ['blue', 'green', 'red', 'orange', 'purple', 'cyan', 'magenta', 'yellow', 'black', 'brown']
    
    for i, sym in enumerate(rs_ratio_df.columns):
        x_data = rs_ratio_df[sym].dropna().tail(tail_length).values
        y_data = rs_momentum_df[sym].dropna().tail(tail_length).values
        
        if len(x_data) < 2:
            continue
            
        color = colors[i % len(colors)]
        
        fig.add_trace(go.Scatter(
            x=x_data, y=y_data,
            mode='lines+markers',
            name=sym,
            line=dict(color=color, width=2),
            marker=dict(size=[4]*(len(x_data)-1) + [10]),
            text=[f"{sym} (Ngày {j})" for j in range(len(x_data), 0, -1)],
            hoverinfo='text+x+y'
        ))
        
        fig.add_annotation(
            x=x_data[-1], y=y_data[-1],
            text=f"<b>{sym}</b>",
            showarrow=False,
            yshift=10,
            font=dict(color=color, size=12)
        )

    fig.add_hline(y=100, line_dash="dash", line_color="black", opacity=0.5)
    fig.add_vline(x=100, line_dash="dash", line_color="black", opacity=0.5)
    
    # Tự động tính toán khung hình để chứa tất cả các mã
    max_x, max_y = 105, 105
    min_x, min_y = 95, 95
    if not rs_ratio_df.empty:
        max_x = max(105, rs_ratio_df.max().max() + 2)
        min_x = min(95, rs_ratio_df.min().min() - 2)
    if not rs_momentum_df.empty:
        max_y = max(105, rs_momentum_df.max().max() + 2)
        min_y = min(95, rs_momentum_df.min().min() - 2)

    # Lấy biên độ lớn nhất để hình vuông vức và tâm vẫn quanh 100
    max_dev = max(abs(max_x - 100), abs(100 - min_x), abs(max_y - 100), abs(100 - min_y))
    axis_range = [100 - max_dev, 100 + max_dev]

    fig.update_layout(
        title="Biểu đồ Relative Rotation Graph (RRG) - Minervini SEPA Watchlist",
        xaxis_title="JdK RS-Ratio (Xu hướng tương đối)",
        yaxis_title="JdK RS-Momentum (Động lượng)",
        xaxis=dict(range=axis_range),
        yaxis=dict(range=axis_range),
        width=1000,
        height=800,
        showlegend=False,
        plot_bgcolor='white'
    )
    
    import os
    public_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', 'public'))
    os.makedirs(public_dir, exist_ok=True)
    out_path = os.path.join(public_dir, 'rrg_chart.html')
    
    fig.write_html(out_path)
    print(f"Đã lưu biểu đồ RRG ra file {out_path}")
