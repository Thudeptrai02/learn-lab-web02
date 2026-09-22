# -*- coding: utf-8 -*-
"""
===================================
Macro Timing Analyzer
===================================
Fetches DXY, US10Y, and USDVND to evaluate the macroeconomic regime
and determine the stock market cycle phase.
"""

import json
import logging
import os
from pathlib import Path
from datetime import datetime
import pandas as pd
import yfinance as yf
import google.generativeai as genai

logger = logging.getLogger(__name__)

# Constants
TICKERS = {
    "DXY": "DX-Y.NYB",
    "US10Y": "^TNX",
    "USDVND": "USDVND=X"
}

REPORT_FILE = Path(__file__).resolve().parent.parent / "data" / "macro_report.json"

def fetch_macro_data() -> dict:
    """Fetch recent data and calculate MA200 for the tickers."""
    data_summary = {}
    
    for name, ticker in TICKERS.items():
        try:
            logger.info(f"Fetching data for {name} ({ticker})...")
            # Fetch 1 year of data to confidently calculate MA200
            df = yf.download(ticker, period="1y", progress=False)
            
            if df.empty:
                logger.warning(f"No data fetched for {name}")
                continue
                
            # yfinance returns multi-index columns in recent versions, we flatten if needed
            if isinstance(df.columns, pd.MultiIndex):
                # Flatten the MultiIndex, typically ('Close', 'DX-Y.NYB')
                df.columns = [col[0] for col in df.columns]

            # Ensure we have the 'Close' column
            if "Close" not in df.columns:
                logger.warning(f"No 'Close' column for {name}")
                continue

            current_val = float(df["Close"].iloc[-1])
            ma50 = float(df["Close"].rolling(window=50).mean().iloc[-1])
            ma200 = float(df["Close"].rolling(window=200).mean().iloc[-1])
            
            data_summary[name] = {
                "current": round(current_val, 4),
                "ma50": round(ma50, 4) if pd.notna(ma50) else None,
                "ma200": round(ma200, 4) if pd.notna(ma200) else None
            }
            
        except Exception as e:
            logger.error(f"Error fetching {name}: {e}")
            
    return data_summary

def analyze_macro_with_ai(data_summary: dict) -> dict:
    """Use Gemini to analyze the macro environment."""
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        logger.error("GEMINI_API_KEY not set. Cannot run macro analysis.")
        return {}

    genai.configure(api_key=api_key)
    # Using the fast flash model
    model = genai.GenerativeModel("gemini-2.5-flash")

    # Build the prompt
    prompt = f"""
You are an expert financial market analyst specializing in Intermarket Analysis and Wyckoff Market Cycles.
I will provide you with the current readings of key macroeconomic indicators (DXY, US 10-Year Yield, and USD/VND).

Data:
{json.dumps(data_summary, indent=2)}

Task:
Analyze this data and determine:
1. The Current Macro Regime ("Easing" / "Cheap Money" OR "Tightening" / "Expensive Money"). 
   - Easing typically occurs when DXY and US10Y are below their 200-day moving averages (MA200) and/or trending down.
   - Tightening typically occurs when DXY and US10Y are above their MA200 and/or trending up.
   - A high USD/VND exchange rate often signals pressure on Vietnam's local liquidity.
2. The Recommended Stock Market Cycle Phase (Wyckoff): "Accumulation", "Markup", "Distribution", or "Decline".
3. A short explanation/reasoning of your decision (2-3 sentences max in Vietnamese).

Respond ONLY with a valid JSON object matching this schema:
{{
  "regime": "Easing" | "Tightening",
  "cycle_phase": "Accumulation" | "Markup" | "Distribution" | "Decline",
  "reasoning": "Lý do bằng tiếng Việt..."
}}
"""

    try:
        response = model.generate_content(
            prompt,
            generation_config=genai.GenerationConfig(
                response_mime_type="application/json",
            )
        )
        return json.loads(response.text)
    except Exception as e:
        logger.error(f"Error during AI analysis: {e}")
        return {}

def run_macro_analysis():
    """Main function to run the macro analysis pipeline."""
    logger.info("Starting Macro Timing Analysis...")
    
    # Ensure data directory exists
    REPORT_FILE.parent.mkdir(parents=True, exist_ok=True)
    
    # Fetch Data
    data_summary = fetch_macro_data()
    if not data_summary:
        logger.error("Failed to fetch macro data. Aborting.")
        return
        
    # Analyze
    ai_result = analyze_macro_with_ai(data_summary)
    
    if ai_result:
        # Build the final report object
        final_report = {
            "updated_at": datetime.now().isoformat(),
            "data": data_summary,
            "analysis": ai_result
        }
        
        # Save to file
        with open(REPORT_FILE, "w", encoding="utf-8") as f:
            json.dump(final_report, f, ensure_ascii=False, indent=2)
            
        logger.info(f"Macro report saved to {REPORT_FILE}")
        return final_report
    else:
        logger.error("AI Analysis failed.")
        return None

if __name__ == "__main__":
    from src.config import setup_env
    setup_env()
    logging.basicConfig(level=logging.INFO)
    run_macro_analysis()
