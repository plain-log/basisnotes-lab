"""从湖仓 strategy_lib 四表只读导出策略详情页分片 JSON（零行情重算）。

用法：
  python3 scripts/export_from_lake.py --strategy-id asset_allocation_index --target-id strat_us_cn_quality_04

数据源严格限定为 strategy_lib.{strategy_master,strategy_daily_nav,
strategy_rebalance,strategy_daily_holding}；仅做字段映射与展示指标聚合，
不读取原始行情、不重新计算净值或收益。
"""
from __future__ import annotations

import argparse
import json
import math
import statistics
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LAKE_ROOT = Path("/Users/liqian2/WorkBuddy/lakehouse/quant_lakehouse")
sys.path.insert(0, str(LAKE_ROOT))

from lake import QuantLakeClient  # noqa: E402

Q = "quant_lake_ro.strategy_lib."


def d(value) -> str:
    return value.isoformat() if hasattr(value, "isoformat") else str(value)


def write_json(path: Path, payload) -> None:
    path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--strategy-id", default="asset_allocation_index")
    parser.add_argument("--target-id", default="strat_us_cn_quality_04")
    args = parser.parse_args()
    sid, target = args.strategy_id, args.target_id

    lake = QuantLakeClient(read_only=True)
    master = lake.fetch_all(f"SELECT * FROM {Q}strategy_master WHERE strategy_id='{sid}'").to_dicts()
    assert len(master) == 1, f"master row missing: {sid}"
    master = master[0]

    nav_rows = lake.fetch_all(
        f"SELECT trade_date, daily_ret_net, nav, drawdown, turnover FROM {Q}strategy_daily_nav "
        f"WHERE strategy_id='{sid}' ORDER BY trade_date"
    ).to_dicts()
    assert len(nav_rows) > 100, "daily_nav too short"

    reb_rows = lake.fetch_all(
        f"SELECT effective_date, symbol, target_weight, turnover_weight, note FROM {Q}strategy_rebalance "
        f"WHERE strategy_id='{sid}' ORDER BY effective_date, symbol"
    ).to_dicts()
    holding_rows = lake.fetch_all(
        f"SELECT trade_date, symbol, weight_bod, weight_eod, asset_ret, contrib_ret, ret_status "
        f"FROM {Q}strategy_daily_holding WHERE strategy_id='{sid}' ORDER BY trade_date, symbol"
    ).to_dicts()
    assert reb_rows and holding_rows, "rebalance / holding tables empty"

    daily = [
        {
            "trade_date": d(row["trade_date"]),
            "daily_return": round(float(row["daily_ret_net"]), 8),
            "nav": round(float(row["nav"]), 6),
            "drawdown": round(float(row["drawdown"]), 6),
            "benchmark_nav": None,
            "benchmark_drawdown": None,
            "benchmark_daily_return": None,
        }
        for row in nav_rows
    ]
    assert all(a["trade_date"] < b["trade_date"] for a, b in zip(daily, daily[1:]))

    returns = [float(r["daily_ret_net"]) for r in nav_rows]
    navs = [float(r["nav"]) for r in nav_rows]
    dds = [float(r["drawdown"]) for r in nav_rows]
    years = len(returns) / 252
    cagr = navs[-1] ** (1 / years) - 1
    volatility = statistics.stdev(returns) * math.sqrt(252)
    sharpe = statistics.mean(returns) / statistics.stdev(returns) * math.sqrt(252)
    max_dd = min(dds)
    metrics = {
        "cagr": cagr,
        "volatility": volatility,
        "sharpe": sharpe,
        "max_drawdown": max_dd,
        "calmar": cagr / abs(max_dd),
    }

    annual = []
    prev_nav = 1.0
    for year in sorted({int(r["trade_date"][:4]) for r in daily}):
        group = [r for r in daily if r["trade_date"].startswith(str(year))]
        year_end = group[-1]["nav"]
        annual.append(
            {
                "year": year,
                "strategy_return": year_end / prev_nav - 1,
                "benchmark_return": None,
                "max_drawdown": min(r["drawdown"] for r in group),
            }
        )
        prev_nav = year_end

    # 最近 20 个调仓日，prev_weight 取同 symbol 上一有效日的目标权重
    reb_dates = sorted({d(r["effective_date"]) for r in reb_rows})[-20:]
    prev_map: dict[str, float] = {}
    rebalance_log = []
    for row in reb_rows:
        date = d(row["effective_date"])
        if date not in reb_dates:
            prev_map[row["symbol"]] = float(row["target_weight"])
            continue
        symbol = row["symbol"]
        prev = prev_map.get(symbol, 0.0)
        target_weight = float(row["target_weight"])
        rebalance_log.append(
            {
                "rebalance_date": date,
                "asset_id": symbol,
                "prev_weight": round(prev, 6),
                "target_weight": round(target_weight, 6),
                "weight_change": round(target_weight - prev, 6),
            }
        )
        prev_map[symbol] = target_weight

    latest_date = d(holding_rows[-1]["trade_date"])
    holdings = [
        {
            "trade_date": latest_date,
            "asset_id": row["symbol"],
            "asset_name": f"{row['symbol']} sleeve",
            "market": "Multi-Asset",
            "drift_weight": round(float(row["weight_eod"]), 6),
            "asset_daily_return": None if row["asset_ret"] is None else round(float(row["asset_ret"]), 6),
        }
        for row in holding_rows
        if d(row["trade_date"]) == latest_date
    ]
    assert abs(sum(h["drift_weight"] for h in holdings) - 1.0) < 1e-4
    for date in {r["rebalance_date"] for r in rebalance_log}:
        total = sum(r["target_weight"] for r in rebalance_log if r["rebalance_date"] == date)
        assert abs(total - 1.0) < 1e-4, (date, total)

    title = "Global Multi-Asset Allocation Index · 多资产配置指数版"
    abstract = (
        f"Live strategy from the lakehouse strategy_lib tables ({master['strategy_name']}, "
        f"{master['version']}). Scope: {master['asset_scope']}. Three return sleeves are held at "
        "fixed 4/7, 2/7 and 1/7 target weights with daily rebalance; only net returns and normalized "
        "drift weights are stored, with return-only accounting and no market-amount fields."
    )
    meta = {
        "strategy_id": sid,
        "source": "lakehouse:strategy_lib",
        "title": title,
        "short_source": f"Lakehouse · {master['version']} · {master['status']}",
        "abstract": abstract,
        "tags": ["Multi-Asset", "Daily Rebalance", "Return-Only", "Live Lakehouse"],
        "asset_class": "Multi-Asset",
        "universe": master["asset_scope"],
        "rebalance_freq": master["rebalance_freq"],
        "benchmark_name": "None (absolute return)",
        "inception_date": d(master["start_date"]),
        "last_updated": daily[-1]["trade_date"],
        "status": "Live · Lakehouse",
        "featured": True,
        "access": "public",
        "characteristics": [
            "Live lakehouse data",
            "3 return sleeves",
            "Fixed 4/7 · 2/7 · 1/7",
            "Daily rebalance",
            "Return-only accounting",
        ],
        "metrics": metrics,
        "benchmark_metrics": {k: None for k in metrics},
        "annual_returns": annual,
        "pseudo_code": [
            "Read-only source: strategy_lib.strategy_master, strategy_daily_nav, strategy_rebalance, strategy_daily_holding.",
            "Hold three return sleeves (永久组合指数版, 择时, 量比) at fixed target weights 4/7, 2/7 and 1/7.",
            "On each effective_date, weight_bod equals target_weight; non-rebalance days use prior weight_eod drift.",
            "Daily net return, NAV and drawdown are taken verbatim from strategy_daily_nav; no raw-market recomputation.",
        ],
        "references": [
            {"citation": f"Lakehouse catalog · strategy_lib.strategy_master ({sid}, {master['version']})", "url": ""},
            {"citation": "agent_bridge/SCHEMA.md · 策略库四表 Schema（纯收益率/权重驱动）", "url": ""},
        ],
        "audit_notes": [
            "Direct read from the four lakehouse strategy_lib tables; daily returns, NAV, drawdown, target weights and drift holdings are not recomputed from raw market data.",
            f"Fee rate = {master['fee_rate_bps']} bps in strategy_master; daily turnover is recorded in strategy_daily_nav.turnover.",
            "No benchmark series exists in the four tables; benchmark columns are intentionally left empty rather than fabricated.",
            "CAGR, volatility, Sharpe, max drawdown and Calmar are display aggregates of strategy_daily_nav only.",
        ],
    }

    folder = ROOT / "data" / "strategies" / "by_id" / target
    folder.mkdir(parents=True, exist_ok=True)
    write_json(folder / "meta.json", meta)
    write_json(folder / "daily_nav.json", daily)
    write_json(folder / "rebalance_log.json", rebalance_log)
    write_json(folder / "daily_holdings.json", holdings)

    index_path = ROOT / "data" / "strategies" / "strategy_index.json"
    index = json.loads(index_path.read_text())
    entry = next((item for item in index if item["strategy_id"] == target), None)
    assert entry, f"index entry missing: {target}"
    entry.update(
        {
            "title": title,
            "short_source": meta["short_source"],
            "tags": meta["tags"],
            "asset_class": meta["asset_class"],
            "universe": meta["universe"],
            "rebalance_freq": meta["rebalance_freq"],
            "benchmark_name": meta["benchmark_name"],
            "inception_date": meta["inception_date"],
            "last_updated": meta["last_updated"],
            "status": meta["status"],
            "metrics": meta["metrics"],
            "benchmark_metrics": meta["benchmark_metrics"],
            "source_strategy_id": sid,
        }
    )
    index_path.write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n")

    print(
        f"Exported {sid} -> by_id/{target}: "
        f"nav={len(daily)} ({daily[0]['trade_date']}..{daily[-1]['trade_date']}), "
        f"rebalance={len(rebalance_log)}, holdings={len(holdings)}, "
        f"sharpe={sharpe:.4f}, cagr={cagr:.4f}, max_dd={max_dd:.4f}"
    )


if __name__ == "__main__":
    main()
