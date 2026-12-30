# BASIS 数据契约与替换指南

本目录只提供前端原型所需的确定性虚拟数据。页面全部通过 `assets/js/data-loader.js` 读取数据；业务脚本不得自行拼接 `fetch()` 路径。

## 1. 文件分工

```text
data/
├── site-config.json
├── datasets.json
└── strategies/
    ├── strategy_index.json
    └── by_id/<strategy_id>/
        ├── meta.json
        ├── daily_nav.json
        ├── rebalance_log.json
        └── daily_holdings.json
```

- 首页与策略目录只读取 `strategy_index.json`。
- 策略详情页按 URL 中的 `id` 并行读取对应目录下的 4 个文件。
- 数据集目录读取 `datasets.json`，数据集详情按 `dataset_id` 取其中一条。
- 新增策略时，索引条目与 `by_id/<strategy_id>/` 目录必须使用同一个 ID；ID 仅允许小写字母、数字与下划线。

## 2. 四表字段契约

### 表 1：策略主表 `meta.json`

单个对象。必填字段：

| 字段 | 类型 / 口径 |
|---|---|
| `strategy_id`, `title`, `short_source`, `abstract` | 字符串 |
| `tags`, `characteristics` | 字符串数组 |
| `asset_class`, `universe`, `rebalance_freq`, `benchmark_name` | 字符串 |
| `inception_date`, `last_updated` | `YYYY-MM-DD` |
| `status`, `featured`, `access` | 状态字符串、布尔值、`public` 或 `gated` |
| `metrics` | 含 `reference_sharpe`, `sharpe`, `oos_sharpe`, `cagr`, `volatility`, `max_drawdown`, `calmar` |
| `benchmark_metrics` | 含 `cagr`, `volatility`, `sharpe`, `max_drawdown`, `calmar` |
| `annual_returns` | 数组：`year`, `strategy_return`, `benchmark_return`, `max_drawdown` |
| `pseudo_code` | 字符串数组；只写规则，不放原始源码 |
| `references` | 数组：`citation`, `url`；无链接时 `url` 留空 |
| `audit_notes` | 字符串数组，写明成本、时点、局限与证伪点 |

`strategy_index.json` 是表 1 的轻量子集，只保留列表、筛选与卡片所需字段，不放摘要长文本、年度数组、伪代码或审计长文。

### 表 2：日度序列 `daily_nav.json`

按日期升序的数组：

| 字段 | 类型 / 口径 |
|---|---|
| `trade_date` | `YYYY-MM-DD` |
| `daily_return`, `benchmark_daily_return` | 小数日收益，例如 `0.0021` 表示 0.21% |
| `nav`, `benchmark_nav` | 初始为 1 的累计净值 |
| `drawdown`, `benchmark_drawdown` | 相对历史高点的负小数或 0 |

### 表 3：调仓记录 `rebalance_log.json`

数组字段：`rebalance_date`, `asset_id`, `asset_name`, `prev_weight`, `target_weight`, `weight_change`。权重均为小数；同一调仓日完整目标组合的 `target_weight` 合计应为 1.0。

### 表 4：持仓记录 `daily_holdings.json`

数组字段：`trade_date`, `asset_id`, `asset_name`, `market`, `drift_weight`, `asset_daily_return`。同一策略、同一日期的 `drift_weight` 合计必须为 1.0，允许 `±0.0001` 浮点误差。

**会计纪律：**策略四表不得引入任何价格、股数、数量、市值或现金金额字段。前端只消费资产收益率与归一化漂移权重。所有收益率、波动率、回撤与权重均存为小数，不存带 `%` 的字符串。

## 3. 数据集与站点配置

`datasets.json` 每条记录包含：

- `dataset_id`, `name`, `markets`, `frequency`, `start_date`, `point_in_time`, `description`。
- `schema_preview`：由 `{ "name": "field", "type": "float64" }` 形式的字段对象组成。
- `sample_coverage`：键为覆盖维度，值为可直接展示的字符串。

`site-config.json` 集中管理品牌、文案、导航、页脚、路由与特性开关。当前 `auth_ui`, `pricing_page`, `paywall_gate`, `mcp_section`, `code_tab`, `cookie_banner` 均为 `false`。

- `paywall_gate=true` 且策略 `access="gated"` 时，详情页表现区启用 `.is-gated` 锁态组件；默认不包含支付流程。
- `code_tab=true` 且 `meta.json` 提供 `code` 字段时，右栏才显示带行号的等宽代码模块；当前默认关闭且不展示原始源码。
- `routes` 中的 `mcp`, `pricing`, `docs` 仅为未来路径登记，当前不生成实体页面，也不出现在导航中。

## 4. 替换真实数据的最小步骤

1. 保留现有目录与文件名，先替换 `strategy_index.json`，再为每个策略替换 `by_id/<id>/` 下的 4 个文件。
2. 按上述契约替换 `datasets.json`；如改品牌或文案，只修改 `site-config.json`。
3. 确认所有数值使用小数口径、日期升序、ID 一致，并完成下方校验。
4. 用 `python3 -m http.server 8000` 在仓库根目录启动服务，检查首页、目录、4 个策略详情与数据集详情。
5. 静态部署前更新 `sitemap.xml`；需要完整 SEO 时按下节批量预渲染详情页。

## 5. 最小校验清单

- 所有 JSON 均可解析，索引中的每个 ID 都有且仅有一个对应分片目录。
- `daily_nav.json` 日期严格递增；净值、收益和回撤无 `NaN`, `Infinity`, `null`。
- 四表没有价格或持仓数量类字段；每日 `drift_weight` 合计在 `[0.9999, 1.0001]`。
- 每个调仓日完整目标组合的 `target_weight` 合计为 1.0。
- `annual_returns` 与 `daily_nav` 的年度复合收益、年度最大回撤一致。
- 页面不出现 `NaN`, `undefined`, `null`，无 404 资源或横向视口溢出。

## 6. 从静态原型升级到完整版的路线图

### 6.1 切换真实后端 API

保留 `getSiteConfig`, `getStrategyIndex`, `getStrategy`, `getDatasets`, `getDataset` 的函数签名与返回结构，只改 `data-loader.js`：

1. 在配置中增加 API 根地址，例如 FastAPI 的 `https://api.example.com/v1/`。
2. 将 `fetchJson()` 的静态路径映射为 `/strategies`, `/strategies/{id}`, `/strategies/{id}/nav` 等接口，并统一处理鉴权、超时、重试与错误。
3. 策略数量增大后，把目录筛选、排序和分页迁移到服务端查询参数；首页继续使用轻量精选接口。
4. 保留前端字段校验与格式化函数，避免后端异常值直接污染页面。

### 6.2 批量预渲染 SEO 静态页

当前 `detail.html?id=<id>` 适合零构建原型，但正文依赖 JavaScript，不等同于完整 SEO 页面。升级时：

1. 用 Node.js 或 Python 遍历 `strategy_index.json`，读取每个 `meta.json`，把标题、摘要、KPI、规则、引用、审计说明直接写入 `/strategies/<strategy_id>/index.html`。
2. 在页面 `<head>` 内联对应的 `TechArticle` JSON-LD、规范链接与 Open Graph；数据集同理输出 `Dataset` JSON-LD。
3. 图表所需的日度序列可保留分片加载，首屏正文与核心表格必须在无 JavaScript 时可读。
4. 将内部链接与 `sitemap.xml` 改为静态路径，并在部署后核验爬虫渲染与 404。
5. 数据更新时重新生成受影响页面；无需改变现有 CSS 与前端组件骨架。

## 7. 真实湖仓实例（strategy_lib 四表）

全站 3 条策略均已接入本地湖仓 `strategy_lib` 四张策略表，虚拟占位已全部移除。稳定 URL 映射：

| 站点 URL id | 湖仓 strategy_id | 策略名 | 状态 | 日度记录 |
|---|---|---|---|---|
| `strat_global_tsmom_01` | `zz1000_channel` | 中证1000盘中通道 | live | 1,940（2019-01-02 ~ 2026-12-30） |
| `strat_us_cn_quality_04` | `asset_allocation_index` | 多资产配置指数版 | live | 2,077（2019-01-02 ~ 2026-12-30） |
| `strat_lowvol_rotation_02` | `dividend_strategy` | 红利策略 | archived | 1,677（2019-02-01 ~ 2025-12-31） |

- 数据源（只读）：`strategy_lib.strategy_master`、`strategy_daily_nav`、`strategy_rebalance`、`strategy_daily_holding`，元数据口径见 `agent_bridge/SCHEMA.md`。
- 导出脚本：`scripts/export_from_lake.py`，仅做字段映射与展示指标聚合，不读取原始行情、不重算净值或收益：
  ```bash
  # 全量同步（按 strategy_master 导出并清理映射外分片）
  python3 scripts/export_from_lake.py
  # 单条导出
  python3 scripts/export_from_lake.py --strategy-id zz1000_channel --target-id strat_global_tsmom_01
  ```
- 基准列：`benchmark_nav` / `benchmark_metrics` / `benchmark_return` 留空，前端显示 `—` 且只绘策略曲线，不编造基准。
- 同步范围：导出脚本会同步 `strategy_index.json`；新增湖仓策略时需在脚本 `TARGET_MAP` 与 `TITLES` 登记映射，并同步首页静态卡片与文案。
