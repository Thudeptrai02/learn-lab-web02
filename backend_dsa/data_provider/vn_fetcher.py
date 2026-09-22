# -*- coding: utf-8 -*-
"""
VNFetcher - Data Fetcher for Vietnam Stock Market
Data Source: yfinance
"""

import logging
import pandas as pd
import yfinance as yf
from typing import Optional
from datetime import datetime, timedelta

from .base import BaseFetcher, DataFetchError, STANDARD_COLUMNS
from .realtime_types import UnifiedRealtimeQuote, RealtimeSource

logger = logging.getLogger(__name__)

class VNFetcher(BaseFetcher):
    """
    VN Stock Market Data Fetcher using yfinance.
    Handles stocks ending with .VN (e.g. FPT.VN, VHM.VN)
    """
    
    name = "VNFetcher"
    priority = 1
        
    def _convert_code(self, stock_code: str) -> str:
        # FPT.VN -> FPT
        return stock_code.replace('.VN', '').strip().upper()
        
    def _fetch_raw_data(self, stock_code: str, start_date: str, end_date: str) -> pd.DataFrame:
        try:
            df = yf.download(stock_code, start=start_date, end=end_date, progress=False)
            if df.empty:
                raise DataFetchError(f"No data for {stock_code}")
            
            # yfinance returns multi-index columns if downloaded with ticker, flatten it
            if isinstance(df.columns, pd.MultiIndex):
                df.columns = df.columns.droplevel(1)
                
            df = df.reset_index()
            # Rename columns to match backend_dsa expected format
            df = df.rename(columns={
                'Date': 'date',
                'Open': 'open',
                'High': 'high',
                'Low': 'low',
                'Close': 'close',
                'Volume': 'volume'
            })
            return df
        except Exception as e:
            if isinstance(e, DataFetchError):
                raise
            raise DataFetchError(f"Failed to fetch VN data for {stock_code}: {e}")

    def _normalize_data(self, df: pd.DataFrame, stock_code: str) -> pd.DataFrame:
        df = df.copy()
        df['code'] = stock_code
        
        if 'close' in df.columns:
            df['pct_chg'] = df['close'].pct_change() * 100
            df['pct_chg'] = df['pct_chg'].fillna(0).round(2)
            
        if 'volume' in df.columns and 'close' in df.columns:
            df['amount'] = df['volume'] * df['close'] * 1000 # Approximation
        else:
            df['amount'] = 0
            
        keep_cols = ['code'] + STANDARD_COLUMNS
        existing_cols = [col for col in keep_cols if col in df.columns]
        df = df[existing_cols]
        return df

    def get_realtime_quote(self, stock_code: str) -> Optional[UnifiedRealtimeQuote]:
        # yfinance uses <CODE>.VN
        try:
            ticker = yf.Ticker(stock_code)
            info = ticker.info
            if not info or 'regularMarketPrice' not in info:
                # sometimes yfinance returns empty info if not found
                return None
            
            price = info.get('regularMarketPrice') or info.get('currentPrice')
            prev_close = info.get('previousClose')
            open_price = info.get('open')
            high = info.get('dayHigh')
            low = info.get('dayLow')
            volume = info.get('volume')
            
            change_amount = None
            change_pct = None
            if price and prev_close and prev_close > 0:
                change_amount = price - prev_close
                change_pct = (change_amount / prev_close) * 100
                
            amplitude = None
            if high and low and prev_close and prev_close > 0:
                amplitude = (high - low) / prev_close * 100
                
            quote = UnifiedRealtimeQuote(
                code=stock_code,
                name=stock_code,
                source=RealtimeSource.FALLBACK,
                price=price,
                change_pct=round(change_pct, 2) if change_pct is not None else None,
                change_amount=round(change_amount, 2) if change_amount is not None else None,
                volume=volume,
                amount=None,
                volume_ratio=None,
                turnover_rate=None,
                amplitude=round(amplitude, 2) if amplitude is not None else None,
                open_price=open_price,
                high=high,
                low=low,
                pre_close=prev_close,
                pe_ratio=info.get('trailingPE'),
                pb_ratio=info.get('priceToBook'),
                total_mv=info.get('marketCap'),
                circ_mv=None
            )
            return quote
        except Exception as e:
            logger.error(f"Failed to fetch realtime quote for {stock_code}: {e}")
            return None
