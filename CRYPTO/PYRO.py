#!/usr/bin/env python3
"""
Intraday reversal-capture engine (long/short, ~2% target per coin per day)
==========================================================================

IDEA (zig-zag swing capture, no hindsight):
  For every coin, each UTC day, track the running day low (lo) and high (hi).
    LONG  when a swing low is confirmed : close >= lo * (1 + R)
    SHORT when a swing high is confirmed: close <= hi * (1 - R)
  R = alpha * expected_daily_gap(coin)   (rolling median of the last N daily gaps,
                                          so the threshold adapts to each coin)
  Exit: TP (default +2%) | SL | end of UTC day (flat overnight).

FILTERS (each one is switched on/off by the optimizer, never assumed):
  - volatility gate : trade a coin today only if expected gap >= gate * TP
  - BTC trend filter: long only if BTC > its EMA, short only if BTC < its EMA
  - quiet window    : no new entries 04:00-12:00 UTC (extremes rarely form there)

PORTFOLIO RULES (yours): max concurrent positions per sector  L1=2, L2=2, AI=2, MEME=1.
  After a TP the coin is done for the day (daily goal reached); max 2 trades/coin/day.

REALISM: fees + slippage on both sides; on a candle that touches both TP and SL the
  SL is assumed first; signals are decided on candle CLOSE (no look-ahead).

HONESTY: parameters are chosen on a TRAIN window and judged on an unseen TEST window.
  If the TEST numbers are not positive, there is no edge - do not trade it.

Usage:
    python strategy_engine.py                   # 90 days, walk-forward grid search
    python strategy_engine.py --quick           # small grid (fast)
    python strategy_engine.py --days 120 --futures --lev 3
    python strategy_engine.py --alpha 0.25 --sl 0.02 --gate 1.5 --btc-filter   # single config
    python strategy_engine.py --live            # what the engine does RIGHT NOW (uses best_params.json)

Outputs: grid_results.csv, best_params.json, trades_test.csv
"""
import argparse
import csv
import gzip
import itertools
import json
import os
import statistics as st
import time
import urllib.error
import urllib.request
from collections import defaultdict
from datetime import datetime, timedelta, timezone

SECTORS = {
    "L1": (2, ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "ADAUSDT", "AVAXUSDT", "SUIUSDT",
               "DOTUSDT", "APTUSDT", "SEIUSDT", "ETCUSDT", "ATOMUSDT", "BCHUSDT", "LTCUSDT"]),
    "L2": (2, ["ARBUSDT", "OPUSDT", "POLUSDT", "LINKUSDT", "UNIUSDT", "AAVEUSDT", "INJUSDT",
               "TIAUSDT", "FILUSDT"]),
    "AI": (2, ["FETUSDT", "RENDERUSDT", "NEARUSDT"]),
    "MEME": (1, ["DOGEUSDT", "SHIBUSDT", "PEPEUSDT", "WIFUSDT"]),
}
LIMITS = {k: v[0] for k, v in SECTORS.items()}
SYMBOL_SECTOR = {s: k for k, v in SECTORS.items() for s in v[1]}
STEP_MS = 900_000  # 15m
DAY_MS = 86_400_000
CPD = 96  # candles per day


# ------------------------------------------------------------------ data
def http_get(url, retries=5):
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=20) as r:
                return json.loads(r.read().decode())
        except urllib.error.HTTPError as e:
            if e.code in (418, 429) and i < retries - 1:
                time.sleep(5 * (i + 1))
                continue
            raise
        except Exception:
            if i == retries - 1:
                raise
            time.sleep(2 * (i + 1))


def fetch_range(symbol, start_ms, end_ms, futures):
    base = "https://fapi.binance.com/fapi/v1/klines" if futures else "https://api.binance.com/api/v3/klines"
    out, cur = [], start_ms
    while cur <= end_ms:
        data = http_get(f"{base}?symbol={symbol}&interval=15m&startTime={cur}&endTime={end_ms}&limit=1000")
        if not data:
            break
        out += [(k[0], float(k[1]), float(k[2]), float(k[3]), float(k[4])) for k in data]
        cur = data[-1][0] + STEP_MS
        if len(data) < 1000:
            break
        time.sleep(0.1)
    return out


def load_all(start_ms, end_ms, futures, use_cache=True):
    tag = f"{datetime.fromtimestamp(start_ms/1000, timezone.utc):%Y%m%d}_{datetime.fromtimestamp(end_ms/1000, timezone.utc):%Y%m%d}_{'f' if futures else 's'}"
    cache = f"cache_{tag}.json.gz"
    if use_cache and os.path.exists(cache):
        with gzip.open(cache, "rt") as fh:
            raw = json.load(fh)
        print(f"Loaded cache {cache}")
        return {s: [tuple(c) for c in v] for s, v in raw.items()}
    raw = {}
    for s in SYMBOL_SECTOR:
        try:
            raw[s] = fetch_range(s, start_ms, end_ms, futures)
            print(f"  {s:<12} {len(raw[s])} candles")
        except Exception as e:
            print(f"  {s:<12} ERROR: {e}")
            raw[s] = []
    if use_cache and any(raw.values()):
        with gzip.open(cache, "wt") as fh:
            json.dump(raw, fh)
    return raw


def build_days(candles, keep_partial_last=False):
    by_day = defaultdict(list)
    for c in candles:
        by_day[datetime.fromtimestamp(c[0] / 1000, timezone.utc).date()].append(c)
    days = {}
    ordered = sorted(by_day)
    for d in ordered:
        if len(by_day[d]) >= 0.9 * CPD or (keep_partial_last and d == ordered[-1]):
            days[d] = by_day[d]
    return days


def expected_gaps(days, lookback):
    gap = {d: (max(c[2] for c in cs) / min(c[3] for c in cs) - 1) for d, cs in days.items()
           if len(cs) >= 0.9 * CPD}
    ordered = sorted(days)
    exp = {}
    for i, d in enumerate(ordered):
        prev = [gap[x] for x in ordered[max(0, i - lookback):i] if x in gap]
        if len(prev) >= 5:
            exp[d] = st.median(prev)
    return exp


def btc_trend(btc_candles, span):
    k = 2 / (span + 1)
    ema, out = None, {}
    for t, o, h, l, c in btc_candles:
        ema = c if ema is None else ema + k * (c - ema)
        out[t] = 1 if c > ema else -1
    return out


# ------------------------------------------------------------------ simulation
def simulate(P, days, exp_gap, trend, sim_dates, eod=True):
    tp, sl, fee, slip = P["tp"], P["sl"], P["fee"], P["slip"]
    trades, open_pos, states_out = [], [], {}

    def close(s, day, pos, px, reason, t):
        exit_px = px * (1 - slip) if pos["dir"] == 1 else px * (1 + slip)
        gross = pos["dir"] * (exit_px / pos["entry"] - 1)
        trades.append({"day": day, "sym": s, "sector": SYMBOL_SECTOR[s], "dir": pos["dir"],
                       "entry_t": pos["t"], "exit_t": t, "entry": pos["entry"], "exit": exit_px,
                       "reason": reason, "net": gross - 2 * fee})

    for day in sim_dates:
        state, cand, syms = {}, {}, []
        for s in SYMBOL_SECTOR:
            cs, eg = days[s].get(day), exp_gap[s].get(day)
            if not cs or eg is None or eg < P["gate"] * tp:
                continue
            syms.append(s)
            cand[s] = {c[0]: c for c in cs}
            state[s] = {"lo": None, "hi": None, "pos": None, "n": 0, "done": False,
                        "R": max(P["alpha"] * eg, P["min_r"])}
        if not syms:
            continue
        ts_all = sorted({t for s in syms for t in cand[s]})
        last_t = ts_all[-1]
        used = defaultdict(int)

        for t in ts_all:
            exited = set()
            # ---- exits
            for s in syms:
                stt = state[s]
                pos = stt["pos"]
                c = cand[s].get(t)
                if pos is None or c is None:
                    continue
                _, o, h, l, cl = c
                reason = px = None
                if pos["dir"] == 1:
                    slp, tpp = pos["entry"] * (1 - sl), pos["entry"] * (1 + tp)
                    if l <= slp:
                        reason, px = "SL", min(slp, o)
                    elif h >= tpp:
                        reason, px = "TP", tpp
                else:
                    slp, tpp = pos["entry"] * (1 + sl), pos["entry"] * (1 - tp)
                    if h >= slp:
                        reason, px = "SL", max(slp, o)
                    elif l <= tpp:
                        reason, px = "TP", tpp
                if reason is None and eod and t == last_t:
                    reason, px = "EOD", cl
                if reason:
                    close(s, day, pos, px, reason, t)
                    used[SYMBOL_SECTOR[s]] -= 1
                    stt["pos"] = None
                    stt["n"] += 1
                    if (reason == "TP" and P["stop_after_tp"]) or stt["n"] >= P["max_trades"]:
                        stt["done"] = True
                    stt["lo"] = stt["hi"] = cl
                    exited.add(s)

            if eod and t == last_t:
                continue

            # ---- entries
            sigs = []
            for s in syms:
                stt = state[s]
                c = cand[s].get(t)
                if stt["pos"] is not None or stt["done"] or s in exited or c is None:
                    continue
                _, o, h, l, cl = c
                if stt["lo"] is None:
                    stt["lo"], stt["hi"] = l, h
                else:
                    stt["lo"], stt["hi"] = min(stt["lo"], l), max(stt["hi"], h)
                R = stt["R"]
                up, dn = cl / stt["lo"] - 1, 1 - cl / stt["hi"]
                lo_ok, sh_ok = up >= R, dn >= R
                if lo_ok and sh_ok:
                    d = 1 if cl >= o else -1
                elif lo_ok:
                    d = 1
                elif sh_ok:
                    d = -1
                else:
                    continue
                if P["avoid_4_12"] and 4 <= (t // 3_600_000) % 24 < 12:
                    continue
                if P["btc_filter"] and trend.get(t) != d:
                    continue
                sigs.append(((up if d == 1 else dn) / R, s, d, cl))
            sigs.sort(reverse=True)
            for _, s, d, cl in sigs:
                sec = SYMBOL_SECTOR[s]
                if used[sec] >= LIMITS[sec]:
                    continue
                entry = cl * (1 + slip) if d == 1 else cl * (1 - slip)
                state[s]["pos"] = {"dir": d, "entry": entry, "t": t}
                used[sec] += 1

        # leftovers (symbol without a candle at last_t) or live mode
        for s in syms:
            pos = state[s]["pos"]
            if pos is None:
                continue
            if eod:
                lastc = max(cand[s].values(), key=lambda c: c[0])
                close(s, day, pos, lastc[4], "EOD", lastc[0])
                state[s]["pos"] = None
            else:
                open_pos.append((s, pos, state[s]["R"]))
        states_out = state

    return trades, open_pos, states_out


def metrics(trades, dates, P):
    alloc = P["alloc"] * P["lev"]
    daily = defaultdict(float)
    for t in trades:
        daily[t["day"]] += alloc * t["net"]
    eq = peak = 1.0
    mdd, rets = 0.0, []
    for d in dates:
        r = daily.get(d, 0.0)
        rets.append(r)
        eq *= 1 + r
        peak = max(peak, eq)
        mdd = max(mdd, 1 - eq / peak)
    n = len(trades)
    nets = [t["net"] for t in trades]
    wins, losses = [x for x in nets if x > 0], [x for x in nets if x <= 0]
    pf = (sum(wins) / abs(sum(losses))) if losses and sum(losses) != 0 else (99.0 if wins else 0.0)
    sd = st.pstdev(rets) if len(rets) > 1 else 0
    return {"trades": n, "win": 100 * len(wins) / n if n else 0.0, "avg": 100 * st.mean(nets) if n else 0.0,
            "pf": pf, "ret": 100 * (eq - 1), "mdd": 100 * mdd,
            "sharpe": (st.mean(rets) / sd * 365 ** 0.5) if sd > 0 else 0.0}


def fm(m):
    return (f"n={m['trades']:>4} win={m['win']:>5.1f}% avg={m['avg']:>6.3f}% PF={m['pf']:>5.2f} "
            f"ret={m['ret']:>7.2f}% DD={m['mdd']:>5.2f}% Sh={m['sharpe']:>5.2f}")


def report_coins(trades):
    by = defaultdict(list)
    for t in trades:
        by[t["sym"]].append(t)
    print(f"\n{'Symbol':<12}{'Sector':<6}{'Trades':>7}{'Win%':>7}{'AvgNet%':>9}{'SumNet%':>9}{'TP':>5}{'SL':>5}{'EOD':>5}")
    for s in SYMBOL_SECTOR:
        v = by.get(s, [])
        if not v:
            print(f"{s:<12}{SYMBOL_SECTOR[s]:<6}{0:>7}")
            continue
        nets = [x["net"] for x in v]
        rs = [x["reason"] for x in v]
        print(f"{s:<12}{SYMBOL_SECTOR[s]:<6}{len(v):>7}{100 * sum(x > 0 for x in nets) / len(v):>7.1f}"
              f"{100 * st.mean(nets):>9.3f}{100 * sum(nets):>9.2f}{rs.count('TP'):>5}{rs.count('SL'):>5}{rs.count('EOD'):>5}")
    print(f"\n{'Sector':<8}{'Trades':>7}{'Win%':>7}{'AvgNet%':>9}")
    for sec in SECTORS:
        v = [t for t in trades if t["sector"] == sec]
        if v:
            nets = [x["net"] for x in v]
            print(f"{sec:<8}{len(v):>7}{100 * sum(x > 0 for x in nets) / len(v):>7.1f}{100 * st.mean(nets):>9.3f}")


# ------------------------------------------------------------------ main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--end", default="2026-10-04")
    ap.add_argument("--days", type=int, default=90)
    ap.add_argument("--futures", action="store_true")
    ap.add_argument("--tp", type=float, default=0.02, help="take-profit (price move), default 2%%")
    ap.add_argument("--fee", type=float, default=0.0005, help="per side, default 0.05%%")
    ap.add_argument("--slip", type=float, default=0.0002, help="per side, default 0.02%%")
    ap.add_argument("--lev", type=float, default=1.0)
    ap.add_argument("--alloc", type=float, default=0.14, help="equity fraction per position (before leverage)")
    ap.add_argument("--max-trades", type=int, default=2)
    ap.add_argument("--lookback", type=int, default=10)
    ap.add_argument("--ema", type=int, default=32, help="BTC trend EMA span in 15m candles")
    ap.add_argument("--min-r", type=float, default=0.005)
    ap.add_argument("--train-frac", type=float, default=0.67)
    ap.add_argument("--min-trades", type=int, default=30)
    ap.add_argument("--quick", action="store_true")
    ap.add_argument("--live", action="store_true")
    ap.add_argument("--no-cache", action="store_true")
    ap.add_argument("--alpha", type=float, default=None)
    ap.add_argument("--sl", type=float, default=0.02)
    ap.add_argument("--gate", type=float, default=1.5)
    ap.add_argument("--btc-filter", action="store_true")
    ap.add_argument("--avoid-4-12", action="store_true")
    args = ap.parse_args()

    base = {"tp": args.tp, "fee": args.fee, "slip": args.slip, "lev": args.lev, "alloc": args.alloc,
            "max_trades": args.max_trades, "min_r": args.min_r, "stop_after_tp": True}

    end_d = datetime.strptime(args.end, "%Y-%m-%d").replace(tzinfo=timezone.utc)

    # ------------------------------------------------ LIVE
    if args.live:
        today = datetime.now(timezone.utc).date()
        start = datetime(today.year, today.month, today.day, tzinfo=timezone.utc) - timedelta(days=args.lookback + 3)
        raw = load_all(int(start.timestamp() * 1000), int(time.time() * 1000), args.futures, use_cache=False)
        days = {s: build_days(raw[s], keep_partial_last=True) for s in SYMBOL_SECTOR}
        exp = {s: expected_gaps(days[s], args.lookback) for s in SYMBOL_SECTOR}
        trend = btc_trend(raw["BTCUSDT"], args.ema)
        if os.path.exists("best_params.json") and args.alpha is None:
            P = dict(base, **json.load(open("best_params.json")))
        else:
            P = dict(base, alpha=args.alpha or 0.25, sl=args.sl, gate=args.gate,
                     btc_filter=args.btc_filter, avoid_4_12=args.avoid_4_12)
        print(f"\nParams: { {k: P[k] for k in ('alpha', 'sl', 'gate', 'btc_filter', 'avoid_4_12', 'tp')} }")
        trades, open_pos, states = simulate(P, days, exp, trend, [today], eod=False)
        print(f"\nTrades already closed today (UTC {today}):")
        for t in trades:
            print(f"  {t["sym"]:<12}{'LONG' if t['dir'] == 1 else 'SHORT':<6}{t['reason']:<4} net {100 * t['net']:+.2f}%")
        print("\nOPEN POSITIONS the engine holds now:")
        for s, pos, R in open_pos:
            e, d = pos["entry"], pos["dir"]
            print(f"  {s:<12}{'LONG' if d == 1 else 'SHORT':<6}entry {e:.8g}  TP {e * (1 + d * P['tp']):.8g}  "
                  f"SL {e * (1 - d * P['sl']):.8g}")
        if not open_pos:
            print("  none")
        print("\nWAITING (no position): swing trigger levels")
        held = {s for s, _, _ in open_pos}
        for s, stt in states.items():
            if s in held or stt["done"] or stt["lo"] is None:
                continue
            print(f"  {s:<12}LONG above {stt['lo'] * (1 + stt['R']):.8g}   SHORT below {stt['hi'] * (1 - stt['R']):.8g}")
        return

    # ------------------------------------------------ BACKTEST
    sim_start = end_d - timedelta(days=args.days - 1)
    fetch_start = sim_start - timedelta(days=args.lookback + 3)
    raw = load_all(int(fetch_start.timestamp() * 1000), int((end_d + timedelta(days=1)).timestamp() * 1000) - 1,
                   args.futures, use_cache=not args.no_cache)
    if not raw.get("BTCUSDT"):
        print("No data (check network access to Binance).")
        return
    days = {s: build_days(raw[s]) for s in SYMBOL_SECTOR}
    exp = {s: expected_gaps(days[s], args.lookback) for s in SYMBOL_SECTOR}
    trend = btc_trend(raw["BTCUSDT"], args.ema)
    sim_dates = [d for d in sorted(days["BTCUSDT"]) if sim_start.date() <= d <= end_d.date()]
    cut = int(len(sim_dates) * args.train_frac)
    train, test = sim_dates[:cut], sim_dates[cut:]
    print(f"\nSim days: {len(sim_dates)} | train {len(train)} ({train[0]}..{train[-1]}) | test {len(test)} ({test[0]}..{test[-1]})")

    # ---- single configuration
    if args.alpha is not None:
        P = dict(base, alpha=args.alpha, sl=args.sl, gate=args.gate, btc_filter=args.btc_filter, avoid_4_12=args.avoid_4_12)
        tr, _, _ = simulate(P, days, exp, trend, sim_dates)
        print("\nALL DAYS:", fm(metrics(tr, sim_dates, P)))
        report_coins(tr)
        return

    # ---- grid search with walk-forward
    if args.quick:
        grid = itertools.product([0.2, 0.35], [0.015, 0.025], [1.5], [False, True], [False])
    else:
        grid = itertools.product([0.15, 0.25, 0.35, 0.5], [0.01, 0.015, 0.02, 0.03], [1.0, 1.5, 2.0],
                                 [False, True], [False, True])
    grid = list(grid)
    print(f"Grid size: {len(grid)} configurations (TRAIN only)\n")
    results = []
    for i, (alpha, sl, gate, bf, av) in enumerate(grid, 1):
        P = dict(base, alpha=alpha, sl=sl, gate=gate, btc_filter=bf, avoid_4_12=av)
        tr, _, _ = simulate(P, days, exp, trend, train)
        m = metrics(tr, train, P)
        score = m["sharpe"] if (m["trades"] >= args.min_trades and m["ret"] > 0) else -99
        results.append((score, P, m))
        if i % 20 == 0:
            print(f"  {i}/{len(grid)}")
    results.sort(key=lambda x: x[0], reverse=True)

    print("\nTOP CONFIGS (selected on TRAIN, then judged on unseen TEST)")
    rows = []
    for rank, (score, P, m) in enumerate(results, 1):
        tm = None
        if rank <= 8:
            tt, _, _ = simulate(P, days, exp, trend, test)
            tm = metrics(tt, test, P)
            print(f"\n#{rank} alpha={P['alpha']} sl={P['sl']} gate={P['gate']} btc={P['btc_filter']} avoid4-12={P['avoid_4_12']}")
            print(f"   TRAIN {fm(m)}")
            print(f"   TEST  {fm(tm)}")
        rows.append([rank, P["alpha"], P["sl"], P["gate"], P["btc_filter"], P["avoid_4_12"], round(score, 3),
                     m["trades"], round(m["win"], 1), round(m["avg"], 3), round(m["ret"], 2), round(m["mdd"], 2),
                     "" if tm is None else tm["trades"], "" if tm is None else round(tm["avg"], 3),
                     "" if tm is None else round(tm["ret"], 2), "" if tm is None else round(tm["mdd"], 2)])
    with open("grid_results.csv", "w", newline="", encoding="utf-8-sig") as fh:
        w = csv.writer(fh)
        w.writerow(["Rank", "Alpha", "SL", "Gate", "BTC_Filter", "Avoid_4_12", "Train_Score", "Train_Trades",
                    "Train_Win%", "Train_AvgNet%", "Train_Return%", "Train_MaxDD%", "Test_Trades", "Test_AvgNet%",
                    "Test_Return%", "Test_MaxDD%"])
        w.writerows(rows)

    best_score, bestP, _ = results[0]
    if best_score == -99:
        print("\nNo configuration was profitable on TRAIN with enough trades -> no edge found on this data.")
        return
    tt, _, _ = simulate(bestP, days, exp, trend, test)
    tm = metrics(tt, test, bestP)
    print("\n" + "=" * 78)
    print("BEST CONFIG on TEST:", fm(tm))
    print("=" * 78)
    report_coins(tt)
    json.dump({k: bestP[k] for k in ("alpha", "sl", "gate", "btc_filter", "avoid_4_12")}, open("best_params.json", "w"))
    with open("trades_test.csv", "w", newline="", encoding="utf-8-sig") as fh:
        w = csv.writer(fh)
        w.writerow(["Day", "Symbol", "Sector", "Dir", "Entry_UTC", "Exit_UTC", "Entry", "Exit", "Reason", "Net_%"])
        for t in tt:
            w.writerow([t["day"], t["sym"], t["sector"], "LONG" if t["dir"] == 1 else "SHORT",
                        datetime.fromtimestamp(t["entry_t"] / 1000, timezone.utc).strftime("%H:%M"),
                        datetime.fromtimestamp(t["exit_t"] / 1000, timezone.utc).strftime("%H:%M"),
                        t["entry"], t["exit"], t["reason"], round(100 * t["net"], 3)])
    if tm["avg"] <= 0 or tm["ret"] <= 0:
        print("\nWARNING: TEST is not profitable -> the TRAIN result was overfit. Do not trade this live.")
    print("\nSaved: grid_results.csv, best_params.json, trades_test.csv")


if __name__ == "__main__":
    main()