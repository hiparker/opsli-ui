# OPSLI 快速开发平台 · 前端工作台 (v3.4.0)

[React 双前端启动、部署与模板说明](docs/modern.md) · [功能对照](docs/parity.csv) · [验收记录](docs/verification.md) · [体验规范](docs/experience/README.md)

<div align="center">
 <img width="500" src="https://gitee.com/hiparker/opsli-ui/raw/master/repository-images/logo.png"/>
 <br/> <br/>

[![License](https://img.shields.io/badge/license-Apache%20License%202.0-blue.svg)](LICENSE) [![React](https://img.shields.io/badge/React-18.3.1-149eca.svg)](https://react.dev) [![TypeScript](https://img.shields.io/badge/TypeScript-5.9.3-3178c6.svg)](https://www.typescriptlang.org) [![Vite](https://img.shields.io/badge/Vite-8-646cff.svg)](https://vite.dev) [![Arco Design](https://img.shields.io/badge/Arco%20Design-2-165dff.svg)](https://arco.design) [![Ant Design](https://img.shields.io/badge/Ant%20Design-6-1677ff.svg)](https://ant.design) [![Spring Boot](https://img.shields.io/badge/Spring%20Boot-4.2.0-green.svg)](https://spring.io/projects/spring-boot) [![Stars](https://img.shields.io/github/stars/hiparker/opsli-boot?style=flat-square&label=Stars&logo=github)](https://github.com/hiparker/opsli-boot) [![Forks](https://img.shields.io/github/forks/hiparker/opsli-boot?style=flat-square&label=Forks&logo=github)](https://github.com/hiparker/opsli-boot)
</div>

## 关于

> OPSLI 是一款低代码快速开发平台，零代码开发，致力于做更简洁、高效、优雅的企业级后台管理系统！

> **OPSLI v3.4.0** 采用全新升级的 **React 18 + TypeScript + Vite 8** Monorepo 架构，提供 **Arco Design 2（`opsli-arco`）** 与 **Ant Design 6（`opsli-antd`）** 两套开箱即用的原生组件库前端，并与后端 **Spring Boot 4.2 + JDK 25** 深度协同。项目保留旧版 `vue-admin-better` 目录以供历史项目平滑兼容。

## v3.4.0 业务列表 AI 助手与数据分析

- 在「智能统计」或「AI 助手」中打开「交叉分析与多指标」，选择行、列和指标生成透视表。可以按一个维度对照多个指标，也可以按两个维度交叉查看。行列独立翻页，点击单元格按该指标的口径查看明细。手动调整和下钻不调用模型
- 业务列表的「AI 助手」支持概览、自然语言筛选、趋势与周期对比、连续追问、澄清和明细下钻。原筛选编辑器位于助手内，「组合筛选」「智能统计」仍可独立使用
- 对话记录仅保留在当前抽屉内，可追加、替换或移除对话条件，支持回到指定轮次和重做。原列表条件保持生效，回退时按当前身份重新查询。模型只接收本次问题、已授权字段与指标说明、上轮计划和条件键，不附带历史问答、筛选值或业务记录。请勿在提问中填写敏感信息
- 控制器可为指标声明别名和固定统计口径，生成器为合计指标自动生成基础说明。集中度、波动提醒和推荐追问不调用模型。复杂问题每次最多调用一次模型
- 按原业务菜单、租户和数据范围执行查询。先升级后端再更新两套 React 客户端，从 v3.3.7 升级无需新增 SQL

## v3.3.7 AI 筛选权限与可用性提示

已接入 AI 筛选的业务列表按实际查询权限开放。租户用户在演示模式下也能使用，仍受平台 AI 总开关和每日共享额度限制。模型管理仅对已授权的平台开发人员开放

Arco Design 和 Ant Design 在弹窗内提示权限不足、模型未配置或停用、服务地址受限、加密密钥不可用和额度用尽等原因。重新检查不调用模型。由 3.3.6 升级无需新增 SQL，先更新全部后端实例，再更新前端

## v3.3.6 AI 服务地址白名单

新环境默认关闭页面白名单，在「模型配置」填写一次 API 地址即可。已有名单保持生效，运维设置的地址限制始终有效。从 3.3.5 升级须先备份数据库，执行后端 `db-file/2.2-springboot3/generator/ai-allowlist.sql`，再依次更新全部后端和前端

## v3.3.5 AI 全局设置

平台超级管理员可在「系统配置 → 系统设置 → 常规设置 → AI 全局设置」管理全平台模型调用、初始化主密钥和维护可信地址。关闭总开关会阻止新调用，保留配置和用量记录

从 3.3.4 升级需先执行后端 `db-file/2.2-springboot3/generator/ai-global.sql`，准备独立的密钥持久目录，依次更新全部后端和前端。详见[操作说明](docs/modern.md#平台-ai-管理)

## v3.3.4 AI 管理

Arco 和 Ant Design 新增「系统配置 → 系统设置 → AI 管理」，代码生成器保留快捷入口。平台开发人员可在三个页签管理模型、筛选调用记录、按用途统计并查看明细。原系统设置页面保留原地址，Vue 2 沿用原流程

从 3.3.3 升级无需新增 SQL。请先更新后端，再更新前端。仅未切换身份且同时具有生成器「查看」和「模型管理」权限的平台开发人员可访问，详见[使用说明](docs/modern.md#平台-ai-管理)

## v3.3.3 智能表格

- 两套 React 的业务测试、某系统用户和汽车信息均支持 AI 筛选、组合筛选、分组统计和明细下钻。角色管理、字典管理和参数配置只开放组合筛选和统计
- 手动操作无需模型。内置生成模板自动适配支持查询的单表和主表，兼容旧版字段声明。详见[智能表格接入说明](docs/modern.md#智能表格v333)
- 从 v3.3.2 升级无需 SQL。先更新全部后端实例，再部署两套 React 前端。Vue 2 保留原有操作流程

## v3.3.2 业务菜单与个人中心

两套 React 正式构建按菜单授权加载 `test`、`gentest` 业务页面及生成页面。个人中心通过 `system/user/getProfileNames` 显示当前身份的角色名称和直接所属组织，未分配时显示「未分配」

从 3.3.1 升级无需执行 SQL。先更新全部后端，再更新两套 React 前端。已有菜单授权将生效，请复核测试模块的菜单和操作权限

## v3.3.1 AI 追问、组合筛选与智能统计

Arco Design 和 Ant Design 支持基于已生效条件追问、对比修改并撤销上次操作。可手动组合多个选项，调整常用方案后更新或另存。点击「智能统计」查看全部匹配记录的分布，按月份或业务字段下钻查看明细。手动筛选、方案复用、统计和下钻均不调用模型

从 v3.3.0 升级无需新增 SQL。请先更新全部后端实例，再更新前端。已接入 AI 筛选的标准列表可直接使用，Vue 2 沿用原流程。详见[操作说明](docs/modern.md#智能统计v331-第三轮)

## v3.3.0 AI 筛选与 Excel 智能导入

Arco Design 和 Ant Design 的业务列表支持用自然语言生成[筛选条件](docs/modern.md#ai-筛选v330-第一轮)，编辑确认后再查询，常用条件可保存复用。[智能导入](docs/modern.md#excel-智能导入v330-第二轮)支持手动调整表头映射、按需 AI 匹配、逐行预检及下载错误报告。可在「测试模块 → 汽车信息」体验，需具备对应的查询或导入权限

从 v3.2.2 升级无需新增 SQL。先更新全部后端实例，再更新前端。已有业务模块需合并主控制器与 `resource.ts`，核对字段与权限。Vue 2 沿用原流程

## v3.2.2 AI 主子表设计

代码生成器、模板和 AI 业务设计助手仅供有对应权限的平台开发人员使用。单表和主子表默认生成普通业务代码，可在向导或 AI 草稿里[启用多租户](docs/modern.md#启用多租户)

从「代码生成器 → AI 业务设计」进入[主子表设计与保存](docs/modern.md#ai-主子表设计与保存)。从 3.2.1 升级前备份数据库、暂停生成与同步，先执行后端 `db-file/2.2-springboot3/generator/3.2.2.sql` 并确认内置 React 模板已安装，再更新全部后端和两套 React 前端

## v3.2.1 AI 草稿连续修改与智能字典

AI 单表草稿支持连续修改、对比采纳、撤销恢复和[智能字典](docs/modern.md#智能字典与表单)。从 3.2.0 升级时先备份数据库并暂停生成与同步，执行后端 `db-file/2.2-springboot3/generator/3.2.1.sql`，再更新全部后端和两个 React 前端

## v3.2.0 AI 业务设计与模型管理

Arco Design 和 Ant Design 支持在「开发工具 → 开发向导 → 代码生成器」中描述业务需求，编辑单表草稿并带入新增向导。保存后可从「模块接入」预览代码、核对表结构和菜单权限。以客户管理为例的操作步骤见[使用说明](docs/modern.md#模块接入与客户管理样例v320-第三轮)

点击「生成草稿」后，助手调用平台启用的模型。有模型管理权限的平台开发人员可配置后端本机 HTTP、内网或公网 HTTPS 服务，测试连接，查看调用记录与用量。使用远程模型前请核对目标服务、数据范围和费用

从 v3.1.4 升级前备份数据库并暂停生成与同步，执行后端 `db-file/2.2-springboot3/generator/3.2.0.sql`，先更新全部后端实例再更新前端。模型管理需单独授权，详见[配置说明](docs/modern.md#自定义模型服务v320-第四轮)

## v3.1.4 结构检测历史、SQL 导出和批量同步

Arco Design 和 Ant Design 支持从生成方案直接检测、筛选异常和导出完整 Markdown 报告。可在「检测历史」跨页比较快照，在「同步」和「批量同步」预览中导出 MySQL 变更脚本。批量操作需二次确认，失败后停止，已执行的 DDL 无法整批回滚

从 v3.1.3 升级前请备份并暂停生成与同步，执行后端 `db-file/2.2-springboot3/generator/3.1.4.sql`，升级所有后端实例后再更新前端，最后恢复操作。[查看操作说明](docs/modern.md#批量生成个人预设和结构检测)

## v3.1.3 生成方案、批量检测与增量生成

Arco Design 和 Ant Design 支持跨页选表、保存及复用生成方案、批量只读检测 MySQL 结构。单表及批量预览可按历史内容选择新增和变更文件。Vue 2 修正常用字段中的 `deleted` 拼写，避免重复添加

从 v3.1.2 升级请先备份并暂停生成和同步，执行后端 `db-file/2.2-springboot3/generator/3.1.3.sql`，先更新全部后端实例，再更新前端并恢复操作。[查看生成器操作说明](docs/modern.md#批量生成个人预设和结构检测)

## v3.1.2 批量生成与历史对比

Arco Design 和 Ant Design 支持一次预览并下载 2 至 10 张同类型表的代码，单表和批量共用个人预设。可只读检测 MySQL 字段差异，跨页选择历史版本对比源码和参数。后端修复快速连续生成后最新记录显示延迟的问题

从 v3.1.1 升级请先备份数据库，执行后端 `db-file/2.2-springboot3/generator/3.1.2.sql`，再更新全部后端实例，最后更新前端。[查看生成器操作说明](docs/modern.md#批量生成个人预设和结构检测)

## v3.1.1 代码生成器

Arco Design 和 Ant Design 支持预览生成源码、在浏览器内对比本地目录、按文件选择下载。主表行可打开关联明细，生成历史可查看源码、下载原版或载入参数重新预览。侧栏及折叠后的页脚展示平台版本

从 v3.1.0 升级请先执行后端 `db-file/2.2-springboot3/generator/3.1.1.sql`，再更新全部后端及前端。详见[主子表和生成历史](docs/modern.md#主子表和生成历史)

## v3.1.0 工作台与消息管理

两套 React 前端增加全局搜索、常用入口、表格列设置和常用筛选。左侧「消息管理」提供通知公告、消息模板、发送记录和我的消息，个人消息与顶部铃铛同步。管理功能需要 `system_notice_manage` 权限

请先按[升级说明](docs/modern.md)执行后端的个人消息和公告增量 SQL，更新全部后端实例后再更新前端。Vue 2 保留原有菜单

## 地址

- 官方网站: <a href="https://opsli.com" target="_blank">https://opsli.com</a>
- 演示地址: <a href="https://demo.opsli.bedebug.com" target="_blank">https://demo.opsli.bedebug.com</a>
- 文档地址: <a href="https://wiki.opsli.bedebug.com" target="_blank">https://wiki.opsli.bedebug.com</a>
- 作者博客: <a href="https://www.bedebug.com" target="_blank">https://www.bedebug.com</a>
- 问题反馈: <a href="https://github.com/hiparker/opsli-boot/issues" target="_blank">https://github.com/hiparker/opsli-boot/issues</a>
- 交流Q群: 724850675 (1群)

## 技术选型

### 前端技术栈（v3.0 React 双前端）

| 名称 | 版本 / 说明 | | 名称 | 版本 / 说明 |
| --- | --- | --- | --- | --- |
| Node.js / pnpm | `>= 24` / `10.28.2` | | Vite（Rolldown 分包） | `8` |
| React / React Router | `18.3.1` / `7` | | TypeScript | `5.9.3` |
| Arco 前端 (`opsli-arco`) | `@arco-design/web-react` `2` | | Antd 前端 (`opsli-antd`) | `antd` `6` |
| 状态与请求管理 | `TanStack Query` `5` + `Zustand` | | 图标与图表 | `lucide-react` `0.577.0` / `ECharts` `6` |
| 模板与头像套件 | `CodeMirror` `4` / `react-easy-crop` `5` | | 质量与自动化验证 | `Vitest` `4` + `Playwright` `1` |

> 历史 Vue 2 前端保留在 `vue-admin-better/` 目录中，可按原有流程独立维护；新项目推荐直接使用 `opsli-arco` 或 `opsli-antd`。

### 配套后端版本（`opsli-boot` v3.4.0）

| 名称 | 版本号 | | 名称 | 版本号 |
| --- | --- | --- | --- | --- |
| JDK 版本 | `25` | | Spring Boot 版本 | `4.2.0` |
| MyBatis-Plus 版本 | `3.5.19` | | PageHelper 版本 | `6.1.1` |
| Druid 版本 | `1.2.28` | | Dynamic Datasource | `4.6.0` |
| Fastjson 版本 | `1.2.84` | | Transmittable ThreadLocal | `2.14.5` |
| Hutool 版本 | `5.8.38` | | EasyExcel 版本 | `4.0.3` |
| Captcha 版本 | `1.6.2` | | Guava 版本 | `33.8.0-jre` |
| Enjoy 模板引擎 | `5.2.2` | | Caffeine 版本 | `3.3.1` |

## 快速开始

在 `opsli-ui` 根目录运行以下命令即可同时体验两套前端（默认将 `/opsli-boot` 代理至 `http://127.0.0.1:7000`，详见 [docs/modern.md](docs/modern.md)）：

```sh
pnpm install --frozen-lockfile

# 启动 Arco Design 版本（http://localhost:5173）
pnpm dev:arco

# 启动 Ant Design 版本（http://localhost:5174）
pnpm dev:antd
```

常用校验、构建与容器部署命令：

```sh
pnpm typecheck && pnpm lint && pnpm test && pnpm build
pnpm e2e
```

```sh
docker build -f opsli-arco/Dockerfile -t opsli-arco .
docker build -f opsli-antd/Dockerfile -t opsli-antd .
```

## 在线演示

> - 地址：<a href="https://demo.opsli.bedebug.com" target="_blank">https://demo.opsli.bedebug.com</a>
> - 账号：demo
> - 密码：Aa123456

--------------------------------------------

> -  数据库监控/系统接口
> -  账号: admin
> -  密码: 123456

## 功能特点与 v3.0 升级亮点

**双主题原生工作台**：`opsli-arco` 与 `opsli-antd` 共享同一套业务逻辑内核，均采用原生组件库渲染弹窗、抽屉、选择器、分页、表格与标签栏，支持亮/暗主题与侧栏/横向双导航布局，并在 Vite 8 打包期自动隔离跨主题依赖与独立分包缓存。

**精细化表单体验**：全站所有表单支持提交前同步内联拦截与失焦实时校验（不误发请求或弹出全局误报）、编辑态不可变标识锁定（用户名、角色编码、组织编码、参数编码等）、上级前缀拼接、菜单类型切换联动与字段清理、密码强度五项实时校验条及 UTF-8 字节实时计数。

**高效列表与树形交互**：地域、组织机构与菜单管理采用单页树形展开（告别反复下钻），支持关键词搜索高亮、列表翻页自动回顶、列显示与表格密度按应用/资源持久化到 `localStorage`，以及多标签页原生右键快捷操作（刷新、关闭当前/其他/左侧/右侧/全部）。

**可视化监控与代码生成器**：全新设计的系统监控仪表盘（实时采样曲线、暗色自适应悬浮提示、处理器/内存/堆余量分格条、磁盘空间明细）；代码生成器内置分步向导（数据表设置、前端控件查询联动、后端实体与字典关联）与 IDE 风格代码模板编辑器（支持目录树检索、`Cmd/Ctrl + S` 快捷保存、一键复制与自动换行），直接生成适配 `ReactArcoDesign` / `ReactAntDesign` 的前后端代码包。

**安全体系与多租户 SaaS**：与 `opsli-boot` v3.0 协同提供邮箱/手机/账号扩展登录、v1-vn 多版本接口管理、双向加密传输与一键换钥、独立身份安全校验（改密/找回/改绑邮箱手机）、Security Cache 缓存防护、数据版本乐观锁冲突核对与审计日志完整 JSON 一键复制。

## 界面预览

| Arco 登录 | Ant Design 登录 |
| --- | --- |
| ![Arco](docs/previews/arco.png) | ![Ant](docs/previews/antd.png) |

## 代码结构

```text
opsli-ui
├── opsli-arco                      Arco Design 2 应用（端口 5173）
│   ├── src/main.tsx                Arco 原生组件适配（导航、标签栏、控件、表格、弹层）
│   ├── src/pages.tsx               Arco 登录与列表容器布局
│   ├── src/theme.css               Arco 亮/暗主题与控件细节定制
│   ├── Dockerfile & nginx.conf.template
│   └── vite.config.ts
├── opsli-antd                      Ant Design 6 应用（端口 5174）
│   ├── src/main.tsx                Antd 原生组件适配（导航、标签栏、控件、表格、弹层）
│   ├── src/pages.tsx               Antd 登录与列表容器布局
│   ├── src/theme.css               Antd 深色导航与控件细节定制
│   ├── Dockerfile & nginx.conf.template
│   └── vite.config.ts
├── packages                        Monorepo 共享内核
│   ├── shared                      通用类型、动态字段解析、正则/范围校验引擎
│   ├── core                        会话状态、动态路由、权限指令与加密工具
│   ├── api                         Axios 拦截器、Token 刷新、加密与文件导出封装
│   ├── business                    共享业务模块（CRUD、权限分配、个人中心、系统设置、监控、代码生成器、向导与体验样式）
│   └── testing                     测试夹具（不打包进生产产物）
├── tests/e2e                       Playwright 双应用自动化测试套件
├── docs                            v3.0 启动部署文档、功能对照表（parity.csv）与体验验收记录
├── vue-admin-better                历史 Vue 2 前端（兼容保留）
└── workspace.vite.mts              跨主题隔离检查插件与 Vite 8 生产分包配置
```

## 作者寄语

感谢Star，感恩相遇，愿世间美好与我们环环相扣，加油！屏幕前的我们，打破桎梏，坚守初心。其实人生改变命运的机会并没有太多，我们并不是不优秀，我们也并不是一无是处，我们也希望驻足山巅被众人仰望，也许我们缺少的只是一个机会，缺少的只是生命中的导师，我希望这个框架帮助到更多的人，希望有一天，我们面试的时候不再胆怯，希望有一天别人看到的不仅仅是你的努力，还有你的功成名就，出人头地。

## 鸣谢

- <a href="https://www.jetbrains.com/?from=opsli-boot" rel="nofollow">感谢 JetBrains 提供的免费开源 License:</a>

    <a href="https://www.jetbrains.com/?from=opsli-boot" rel="nofollow"><img src="https://camo.githubusercontent.com/a4b533abbf1bd277a3943956fa8bed240b02184ccc6b5e9f751ae2f5afd7cfa6/687474703a2f2f7374617469632e786b636f64696e672e636f6d2f737072696e672d626f6f742d64656d6f2f3036343331322e6a7067" width="100px" alt="jetbrains"  style="max-width:100%;"></a>

## 版权说明

`opsli-boot` 与 v3.0 React 前端（`opsli-arco`、`opsli-antd`、`packages/*`）采用 **Apache License 2.0** 协议，详见根目录 [LICENSE](LICENSE)

历史 `vue-admin-better/` 目录延用上游 `vue-admin-better` 的 **Mozilla Public License 2.0 (MPL-2.0)** 协议，详见 [vue-admin-better/LICENSE](vue-admin-better/LICENSE)；修改或再分发该目录文件时请遵守 MPL-2.0 条款并保留原作者版权与许可声明

代码可用于个人项目或企业项目脚手架使用，完全免费

欢迎按对应开源协议进行二次开发与合规商用；请保留源码中的版权、许可与作者归属声明，且不得未经授权使用 OPSLI 官方商标或以官方名义发布衍生品

## 贡献者列表

[![contributors](https://whnb.wang/contributors/hiparker/opsli-boot)](https://github.com/hiparker/opsli-boot)

## Stars 趋势

### Gitee
[![Stargazers over time](https://whnb.wang/stars/hiparker/opsli-boot)](https://github.com/hiparker/opsli-boot)

### Github
[![Stargazers over time](https://starchart.cc/hiparker/opsli-boot.svg)](https://github.com/hiparker/opsli-boot)


## 支持

> 谢谢您愿意支持开源

<div align="center">
<img width="200" src="https://gitee.com/hiparker/opsli-ui/raw/master/repository-images/vx.png"/>
<img width="200" src="https://gitee.com/hiparker/opsli-ui/raw/master/repository-images/zfb.png"/>
</div>


