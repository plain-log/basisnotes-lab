"""从湖仓 strategy_lib 四表只读批量导出策略详情页分片 JSON（零行情重算）。

用法：
  python3 scripts/export_from_lake.py                      # 导出 strategy_master 全部策略，清理映射外条目
  python3 scripts/export_from_lake.py --strategy-id zz1000_channel --target-id strat_global_tsmom_01

数据源严格限定为 strategy_lib.{strategy_master,strategy_daily_nav,
strategy_rebalance,strategy_daily_holding}；仅做字段映射与展示指标聚合，
不读取原始行情、不重新计算净值或收益。
"""
from __future__ import annotations

import argparse
import json
import math
import shutil
import statistics
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LAKE_ROOT = Path("/Users/liqian2/WorkBuddy/lakehouse/quant_lakehouse")
sys.path.insert(0, str(LAKE_ROOT))

from lake import QuantLakeClient  # noqa: E402

Q = "quant_lake_ro.strategy_lib."

# 湖仓 strategy_id -> 站点稳定 URL id（首条为用户指定地址，保持不变）
TARGET_MAP = {
    "asset_allocation_index": "strat_us_cn_quality_04",
    "zz1000_channel": "strat_global_tsmom_01",
    "dividend_strategy": "strat_lowvol_rotation_02",
}

TITLES = {
    "asset_allocation_index": "Global Multi-Asset Allocation Index · 多资产配置指数版",
    "zz1000_channel": "ZZ1000 Intraday Channel · 中证1000盘中通道",
    "dividend_strategy": "Dividend Strategy · 红利策略",
}


def d(value) -> str:
    return value.isoformat() if hasattr(value, "isoformat") else str(value)


def write_json(path: Path, payload) -> None:
    path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n")


def fmt_weights(values: list[float]) -> str:
    from fractions import Fraction

    parts = []
    for value in values:
        frac = Fraction(value).limit_denominator(21)
        parts.append(f"{frac.numerator}/{frac.denominator}" if frac.denominator > 1 else f"{frac.numerator}")
    return " · ".join(parts)


def export_one(lake: QuantLakeClient, sid: str, target: str) -> dict:
    master_rows = lake.fetch_all(f"SELECT * FROM {Q}strategy_master WHERE strategy_id='{sid}'").to_dicts()
    assert len(master_rows) == 1, f"master row missing: {sid}"
    master = master_rows[0]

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
            "market": master["asset_scope"],
            "drift_weight": round(float(row["weight_eod"]), 6),
            "asset_daily_return": None if row["asset_ret"] is None else round(float(row["asset_ret"]), 6),
        }
        for row in holding_rows
        if d(row["trade_date"]) == latest_date
    ]
    assert abs(sum(h["drift_weight"] for h in holdings) - 1.0) < 1e-4, sid
    for date in {r["rebalance_date"] for r in rebalance_log}:
        total = sum(r["target_weight"] for r in rebalance_log if r["rebalance_date"] == date)
        assert abs(total - 1.0) < 1e-4, (sid, date, total)

    # 从四表实际观测推导目标权重与 sleeve 数量，不写死策略参数
    first_reb_date = min(d(r["effective_date"]) for r in reb_rows)
    initial_targets = [float(r["target_weight"]) for r in reb_rows if d(r["effective_date"]) == first_reb_date]
    weight_text = fmt_weights(initial_targets)
    sleeve_count = len(holdings)
    multi_asset = "+" in master["asset_scope"]
    asset_class = "Multi-Asset" if multi_asset else "Equities"
    status_label = "Live · Lakehouse" if master["status"] == "live" else "Archived · Lakehouse"
    title = TITLES[sid]
    abstract = (
        f"Strategy {sid} ({master['strategy_name']}, {master['version']}) read verbatim from the lakehouse "
        f"strategy_lib four-table contract. Scope: {master['asset_scope']}; {sleeve_count} return sleeve(s) "
        f"with initial target weights {weight_text} and {master['rebalance_freq']} rebalance. "
        "Only net returns, NAV, drawdown and normalized drift weights are stored; no raw-market recomputation."
    )
    tags = [asset_class, master["rebalance_freq"].capitalize() + " Rebalance", "Return-Only", "Live Lakehouse"]
    meta = {
        "strategy_id": sid,
        "source": "lakehouse:strategy_lib",
        "title": title,
        "short_source": f"Lakehouse · {master['version']} · {master['status']}",
        "abstract": abstract,
        "tags": tags,
        "asset_class": asset_class,
        "universe": master["asset_scope"],
        "rebalance_freq": master["rebalance_freq"],
        "benchmark_name": "None (absolute return)",
        "inception_date": d(master["start_date"]),
        "last_updated": daily[-1]["trade_date"],
        "status": status_label,
        "featured": True,
        "access": "public",
        "characteristics": [
            "Lakehouse strategy_lib data",
            f"{sleeve_count} return sleeve(s)",
            f"Initial targets {weight_text}",
            f"{master['rebalance_freq']} rebalance",
            "Return-only accounting",
        ],
        "metrics": metrics,
        "benchmark_metrics": {k: None for k in metrics},
        "annual_returns": annual,
        "pseudo_code": [
            "Read-only source: strategy_lib.strategy_master, strategy_daily_nav, strategy_rebalance, strategy_daily_holding.",
            f"Master parameters: strategy_id={sid}, asset_scope={master['asset_scope']}, rebalance_freq={master['rebalance_freq']}, fee_rate_bps={master['fee_rate_bps']}.",
            f"Initial rebalance on {first_reb_date} sets target weights {weight_text}; non-rebalance days carry prior weight_eod drift.",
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
            f"Status = {master['status']}; available observations end on {daily[-1]['trade_date']} ({len(daily)} trading days).",
        ],
    }

    folder = ROOT / "data" / "strategies" / "by_id" / target
    folder.mkdir(parents=True, exist_ok=True)
    write_json(folder / "meta.json", meta)
    write_json(folder / "daily_nav.json", daily)
    write_json(folder / "rebalance_log.json", rebalance_log)
    write_json(folder / "daily_holdings.json", holdings)

    print(
        f"Exported {sid} -> by_id/{target}: "
        f"nav={len(daily)} ({daily[0]['trade_date']}..{daily[-1]['trade_date']}), "
        f"rebalance={len(rebalance_log)}, holdings={len(holdings)}, "
        f"sharpe={sharpe:.4f}, cagr={cagr:.4f}, max_dd={max_dd:.4f}"
    )
    return {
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


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--strategy-id", default=None)
    parser.add_argument("--target-id", default=None)
    args = parser.parse_args()

    lake = QuantLakeClient(read_only=True)
    master_ids = [r["strategy_id"] for r in lake.fetch_all(f"SELECT strategy_id FROM {Q}strategy_master ORDER BY strategy_id").to_dicts()]
    if args.strategy_id:
        assert args.strategy_id in master_ids, f"unknown strategy_id: {args.strategy_id}"
        assert args.target_id, "--target-id required with --strategy-id"
        pairs = [(args.strategy_id, args.target_id)]
        full_sync = False
    else:
        missing = [sid for sid in master_ids if sid not in TARGET_MAP]
        assert not missing, f"no target URL mapping for: {missing}"
        pairs = [(sid, TARGET_MAP[sid]) for sid in master_ids]
        full_sync = True

    index_path = ROOT / "data" / "strategies" / "strategy_index.json"
    index = json.loads(index_path.read_text())
    by_target = {item["strategy_id"]: item for item in index}
    updated = {}
    for sid, target in pairs:
        updated[target] = export_one(lake, sid, target)

    if full_sync:
        valid_targets = {target for _, target in pairs}
        for target in list(by_target):
            if target not in valid_targets:
                del by_target[target]
                shutil.rmtree(ROOT / "data" / "strategies" / "by_id" / target, ignore_errors=True)
                print(f"Removed obsolete mock shard: {target}")
        for target, patch in updated.items():
            entry = by_target.get(target)
            if entry is None:
                raise AssertionError(f"index entry missing: {target}")
            entry.update(patch)
        index = [by_target[target] for target in sorted(by_target, key=lambda x: -by_target[x]["metrics"]["sharpe"])]
    else:
        for target, patch in updated.items():
            by_target[target].update(patch)

    index_path.write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n")
    print(f"Index synced: {len(index)} strategies")


if __name__ == "__main__":
    main()
