# 监控

Pi Roam 的监控插件（`musey.monitor`）：一个页面看三块数据，各自独立采样、各自保留最新快照。

- 本机：主机名、macOS 版本、运行时间、内网 IP、CPU 使用率与核数、负载、内存、交换分区、磁盘、网络上下行速率、GPU（免密 `sudo -n powermetrics`，取不到就显示无数据），以及最近 1 小时（360 点）的 CPU / 内存趋势。每 10 秒采样。
- Codex 作业与任务：最近 100 个 rollout 会话（token、计划进度、运行状态与耗时）、任务看板（`~/.codex/goals_1.sqlite` 的 `thread_goals`）、排队待办（`~/.codex/queue_1.sqlite`）、最近会话项目的工作树与今日汇总。每 10 秒采样。
- 阿里云 Token Plan：`bl usage token-plan --output json` 的本月已用百分比、重置时间与 `hasQuotaData`。每 5 分钟采样。

任一采集失败时保留上次的值并标「数据过期」；顶部健康条取最严重的一级：CPU / 内存 >85% 警告、>95% 严重；磁盘 >90% 警告、>95% 严重；Token Plan >85% 警告、>95% 严重。

只读：不修改 `~/.codex` 下的文件，不保存任何凭据。数据只在页面持有 `Monitor` 对象时采样，页面随快照变化自动刷新（无需前端轮询）。

## Develop

```sh
export PATH=$HOME/.nvm/versions/node/v26.15.1/bin:$PATH
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page
```
