import pandas as pd
from datetime import datetime, timedelta
import time
import yfinance as yf
from vnstock import Vnstock

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

session = requests.Session()
retries = Retry(total=3, backoff_factor=0.3, status_forcelist=[500, 502, 503, 504])
session.mount('https://', HTTPAdapter(max_retries=retries, pool_connections=20, pool_maxsize=20))

def get_vn_stock_data(symbol, days=365):
    """Lấy dữ liệu OHLCV chứng khoán Việt Nam qua yfinance."""
    end_date = datetime.now()
    start_date = end_date - timedelta(days=days)
    
    # VNINDEX ticker in yfinance is ^VNINDEX
    yf_symbol = '^VNINDEX' if symbol == 'VNINDEX' else f"{symbol}.VN"
    
    try:
        df = yf.download(yf_symbol, start=start_date.strftime('%Y-%m-%d'), end=end_date.strftime('%Y-%m-%d'), progress=False)
        if df.empty:
            return None
            
        if isinstance(df.columns, pd.MultiIndex):
            df.columns = df.columns.droplevel(1)
            
        df.reset_index(inplace=True)
        # yfinance columns are already Date, Open, High, Low, Close, Volume
        return df
    except Exception as e:
        print(f"Lỗi khi lấy dữ liệu {symbol}: {e}")
        return None

def get_fundamental_growth(symbol):
    """
    Tạm thời vô hiệu hoá cào BCTC vì thư viện vnstock cũ bị deprecation và API rất chậm.
    (Sẽ cập nhật sang vnstock3 sau).
    Trả về None để giao diện không bị lỗi, chỉ ẩn phần BCTC đi.
    """
    return None

def get_us_stock_data(symbol, days=365):
    """Lấy dữ liệu OHLCV chứng khoán Mỹ bằng yfinance."""
    end_date = datetime.now()
    start_date = end_date - timedelta(days=days)
    
    try:
        df = yf.download(symbol, start=start_date.strftime('%Y-%m-%d'), end=end_date.strftime('%Y-%m-%d'), progress=False)
        if df.empty:
            return None
        df.reset_index(inplace=True)
        return df
    except Exception as e:
        print(f"Lỗi khi lấy dữ liệu {symbol}: {e}")
        return None

def get_stock_data(symbol, market='VN', days=365):
    """Hàm tải dữ liệu tự động theo thị trường."""
    if market == 'VN':
        return get_vn_stock_data(symbol, days)
    else:
        return get_us_stock_data(symbol, days)
