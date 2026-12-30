# BASIS Lab — 静态策略研究展示原型

独立前端项目，与 `basisnotes.com` 主站分离。在线地址：<https://plain-log.github.io/basisnotes-lab/>

当前全部为确定性虚拟数据，仅用于界面与数据契约验证，不代表任何真实策略表现。

## 本地预览

```bash
python3 -m http.server 8000
# 打开 http://127.0.0.1:8000/
```

## 结构

- `index.html`：研究站首页
- `strategies/index.html`、`strategies/detail.html`：策略目录与双栏详情
- `datasets.html`、`datasets/detail.html`：数据集目录与详情
- `assets/css/`、`assets/js/`：冷白瑞士论文风样式、公共壳层、统一数据入口与图表
- `data/site-config.json`：全站导航、页脚、Hero 文案与特性开关
- `data/strategies/strategy_index.json`：轻量索引
- `data/strategies/by_id/<strategy_id>/`：每个策略的 `meta` / `daily_nav` / `rebalance_log` / `daily_holdings` 四表分片
- `data/README.md`：四表字段契约、真实数据替换步骤与完整版路线图

## 数据纪律

仅使用收益率、净值与归一化漂移权重（合计 1.0），禁止价格、股数、市值或现金金额字段。
