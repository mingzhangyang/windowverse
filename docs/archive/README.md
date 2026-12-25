# 历史归档

[文档导航](../README.md) · [当前路线图](../ROADMAP.md) · [全部阶段文件](milestones/)

归档按文档用途划分。原文保留当时的分支、候选状态、测量条件和结论。部分验收仍有待办，不能从归档状态推断已经通过。历史路径、分支和临时 Actions 产物可能失效，可从 [U21 快照](https://github.com/mingzhangyang/windowverse/tree/a9739da30729963efabedb7a5d66e841cae32a0c/docs) 追溯。

## 已被后续方案替代的文档

| 文档 | 今天如何使用 |
| --- | --- |
| [M0–M1 架构](ARCHITECTURE-M0.md) | 了解早期引擎边界。当前入口见[架构](../ARCHITECTURE.md)。 |
| [旧路线图](ROADMAP.md) | 查阅 M0–M6.1 和 U 系列的原始检查项。M7 的多段内容由 U23–U24 承接，SDK 仍是远期设想。 |
| [U6–U10 计划](milestones/U6-U10-PLAN.md) | 对照编辑、分享、文字和声音的阶段实现。 |
| [U13–U19 光之艺术](milestones/U13-U19-ART-OF-LIGHT.md) | 查阅原始美术目标和[概念板](../assets/art-of-light/README.md)。U17 海报设想保留备查，U18 收信叙事由 U22、U28 承接。 |

## 工程记录与验收证据

- **M0–M6**　[验证](milestones/M0-PR-NOTES.md) · [城市](milestones/M1-PR-NOTES.md) · [动画](milestones/M2-PR-NOTES.md) · [美术](milestones/M3-PR-NOTES.md) · [编辑器](milestones/M4-PR-NOTES.md) · [分享](milestones/M5-PR-NOTES.md) · [导出与发布](milestones/M6-PR-NOTES.md)
- **U1–U10**　[U1](milestones/U1-PR-NOTES.md) · [U2](milestones/U2-PR-NOTES.md) · [U3](milestones/U3-PR-NOTES.md) · [U4](milestones/U4-PR-NOTES.md) · [U5](milestones/U5-PR-NOTES.md) · [U6](milestones/U6-PR-NOTES.md) · [U7](milestones/U7-PR-NOTES.md) · [U8](milestones/U8-PR-NOTES.md) · [U9](milestones/U9-PR-NOTES.md) · [U10](milestones/U10-PR-NOTES.md)
- **U11–U13**　[光照与材质](../RENDERING.md#u11--light-that-emits) · [建筑基线](milestones/U13A-ARCHITECTURE-BASELINE.md) · [午夜鎏金试点](milestones/U13B-MIDNIGHT-GOLD-PILOT.md) · [实验验收节点](milestones/U13B-ACCEPTANCE-CHECKPOINT.md) · [六主题记录](milestones/U13-U19-ART-OF-LIGHT.md#u13c-独立建筑美术)
- **U14**　[实施计划](milestones/U14-CINEMATOGRAPHY.md) · [阶段验收](milestones/U14-ACCEPTANCE.md) · [竖屏构图与性能复测](milestones/U14G-COMPACT-COMPOSITION.md#performance-follow-up)
- **U15–U18**　[沉浸编辑](milestones/U15-IMMERSION.md) · [灯光排版验收](milestones/U16-ACCEPTANCE.md) · [建筑清晰度](milestones/FACADE-CLARITY.md) · [开场与收尾](milestones/U18A-CITY-HOLDS-ITS-BREATH.md)
- **U19–U21**　[独立 GPU 实验](../../experiments/u19b-light-first/README.md) · [生产渲染与测试](../RENDERING.md) · [U20](https://github.com/mingzhangyang/windowverse/pull/62) · [U21](https://github.com/mingzhangyang/windowverse/pull/63)
- **U25**　[四轨声音同步实测](milestones/U25-SYNC.md)，仍需真机听检和跨浏览器复测。
- **U26**　[2.5D 实验](../../experiments/u26-cinematic-city/README.md) · [全三维实验](../../experiments/u26d-city-3d/README.md) · [设备评测与决策](milestones/U26C-DECISION.md)：保留 WebGL2，2.5D 停止投入，3D 继续实验。
- **U27**　[累计性能复测](milestones/U27-CUMULATIVE-PERF.md)：两项历史成本当时仍是确认回归。[修复与复测](milestones/U27-CUMULATIVE-PERF-FIX.md)：移动 Harbor 和桌面 Gold 通过，桌面 Moonlit 在第二轮触发确认条件，第三轮因主机不够安静没有计时，仍待复核。

## 已结束的实验

U13b 的天空贴图和混合透视方案已停止维护，城市继续采用程序化渲染。历史复现请使用[移除前的完整快照](https://github.com/mingzhangyang/windowverse/tree/56866defa5f910742ad575d02573e4410f5d7886/experiments/u13b)及同一提交的引擎。归档中的评分命令和产物说明仅适用于当时的实验。

## 仍需跟进

U14 的历史数据只适用于对应视口和工作量。U26–U27 需要重新对照当前基线。U16 已记录工程与美术验收，跨设备和完整光敏安全评估仍需在 U29 提供证据。发布时以[发布清单](../RELEASE.md)和本次 CI 结果为准。
