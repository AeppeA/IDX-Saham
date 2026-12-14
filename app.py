import os, re
from datetime import datetime, timezone, timedelta
from flask import Flask, jsonify, send_from_directory, Response
import yfinance as yf

app = Flask(__name__, static_folder=None)
HERE = os.path.dirname(os.path.abspath(__file__))
WIB = timezone(timedelta(hours=7))
try:
    yf.set_tz_cache_location("/tmp/yf")
except Exception:
    pass

def ringkas(bars):
    """bars: list (tanggal, high, low, close, volume), urut lama -> baru."""
    if len(bars) < 60:
        raise ValueError("Data kurang dari 60 hari bursa")
    d, h, l, c, v = zip(*bars)
    tr = [max(h[i]-l[i], abs(h[i]-c[i-1]), abs(l[i]-c[i-1])) for i in range(1, len(c))]
    avg = lambda x: sum(x)/len(x)
    base = avg(v[-21:-1])
    return {"date": d[-1].isoformat(), "close": c[-1], "high": h[-1], "low": l[-1],
            "value20": avg([c[i]*v[i] for i in range(-20, 0)]),
            "rvol": v[-1]/base if base else 0,
            "atr": avg(tr[-14:]), "ma20": avg(c[-20:]), "ma50": avg(c[-50:]),
            "pos": (c[-1]-l[-1])/(h[-1]-l[-1]) if h[-1] > l[-1] else 0.5}

@app.get("/")
def index():
    with open(os.path.join(HERE, "index.html"), encoding="utf-8") as fh:
        html = fh.read()
    return Response(html + '<script src="/ocr.js"></script>', mimetype="text/html")

@app.get("/ocr.js")
def ocr():
    return send_from_directory(HERE, "ocr.js")

@app.get("/api/stock/<kode>")
def stock(kode):
    kode = kode.upper()
    if not re.fullmatch(r"[A-Z]{4}", kode):
        return jsonify(error="Kode saham harus 4 huruf"), 400
    try:
        df = yf.Ticker(kode + ".JK").history(period="1y", interval="1d", auto_adjust=False)
        df = df.dropna(subset=["High", "Low", "Close"])
        now = datetime.now(WIB)
        # lilin hari ini belum lengkap sebelum pasar tutup
        if len(df) and df.index[-1].date() == now.date() and (now.hour, now.minute) < (16, 30):
            df = df.iloc[:-1]
        bars = [(i.date(), float(r.High), float(r.Low), float(r.Close), float(r.Volume)) for i, r in df.iterrows()]
        out = ringkas(bars)
        out["kode"] = kode
        out["usia"] = (now.date() - bars[-1][0]).days
        return jsonify(out)
    except ValueError as e:
        return jsonify(error=str(e)), 422
    except Exception as e:
        print("yahoo error:", repr(e))
        return jsonify(error="Gagal mengambil data dari Yahoo Finance. Coba lagi."), 502

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.environ.get("PORT", 5000)))
