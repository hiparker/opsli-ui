# OPSLI React 管理后台

在 `opsli-ui` 根目录运行以下命令，使用 Node.js 24 和 pnpm 10.28.2。原有 `vue-admin-better` 继续使用自己的安装、构建和部署流程

```sh
pnpm install --frozen-lockfile
pnpm dev:arco
# 在另一个终端
pnpm dev:antd
```

| 应用 | 本地地址 | 单独构建 | 静态文件 |
|---|---|---|---|
| Arco | http://localhost:5173 | `pnpm --filter opsli-arco build` | `opsli-arco/dist` |
| Ant Design | http://localhost:5174 | `pnpm --filter opsli-antd build` | `opsli-antd/dist` |

两套应用可同时运行。默认将 `/opsli-boot` 代理至 `http://127.0.0.1:7000`。要换端口，在对应应用目录将 `.env.example` 复制为 `.env.local` 后修改 `OPSLI_BACKEND`，只写协议、主机和端口。`VITE_API_BASE` 是浏览器端的构建变量，默认 `/opsli-boot`，不得包含密钥。联调需要已经启动的 OPSLI 后端、MySQL 和 Redis

| Arco 登录 | Ant Design 登录 |
|---|---|
| ![Arco](previews/arco.png) | ![Ant](previews/antd.png) |

## 日常开发

- 登录页空闲 2 秒后自动弹出「快速登录」，也可点击底部按钮手动打开，与 Vue 2 版本演示体验一致。开始输入或切换登录方式后取消自动弹出，按 Esc 可关闭。可用账号与 Vue 2 的 LoginTips 一致，超级管理员不可选。选择后调用当前代理后端的正常登录接口，需要图片验证码时由用户补填
- 弹框和抽屉正文按内容自然展开，不设置固定高度或独立的纵向滚动区。优先用分组或分步表单减少高度，超出视口时让标题、正文和操作区整体随外层滚动，确保小屏下仍可到达保存和取消按钮

```text
opsli-arco/src            opsli-antd/src
         ↘                 ↙
        packages/business
            ↓           ↘
        packages/api → packages/core
            ↘           ↙
          packages/shared
```

- 每个应用的 `main.tsx` 提供原生控件、主题和表格，`pages.tsx` 负责登录和列表布局。Arco 使用紧凑工具栏和浅色导航，Ant 使用独立查询区和深色导航，短表单按内容显示，代码生成和表结构编辑使用分步弹窗，权限分配、成员管理、字典明细和模板编辑使用右侧抽屉。所有详情及编辑操作保留来源页面，既有生成资源的 page 编辑模式兼容映射为抽屉
- 共享页面在 `packages/business/src`。常规资源在 `resources.ts` 声明字段、字典、查询操作符和权限前缀。`crud.tsx` 管理编辑、批量操作和文件，`assignment.tsx` 处理授权，专用设置、个人中心、代码生成器和监控各有入口
- 服务端菜单的组件路径只映射到注册表和打包时发现的本地文件。隐藏菜单保留路由，外链只接受 HTTP(S)。按钮按返回的权限显示，后端继续负责接口与数据范围授权
- 令牌和显示设置按应用分开存储，切换或恢复身份后重新拉取权限和菜单，同源其他标签页也会清空缓存。提交版本冲突时保留表单，普通记录可用「查看最新数据」在原表单内核对后再决定是否重新编辑
- 开发环境保留 `vab`、`mall`、`gentest`、`test`、注册和补充示例。商城与注册只改变当前页面状态，地图需主动加载第三方地图，WebSocket 默认本地回显，也可切换到指定服务端地址。正式构建排除示例和测试包，构建插件检查实际模块依赖
- [功能对照表](parity.csv) 覆盖 151 条初始化菜单、按钮及外链，90 个 Vue 视图与 168 条接口引用。验收状态区分浏览器页面巡检、写入验证、仅映射和无权限，页面可打开不代表所有动作都已实测

## v3.0.1 数据库同步

先升级所有后端实例，再更新前端，升级期间暂停使用同步功能。Arco、Ant Design 和旧版 Vue 共用 `dev_generator_sync` 权限，旧版只传表 ID 的调用不再支持

选择「同步」后先核对目标表和待新增字段。确认后，后端校验预览是否仍有效。只支持新建 MySQL 表和追加可空字段，已有列的注释、索引和默认值保持原状。删列、改名、缩短长度等变更需单独审核迁移。若表结构已生效但同步状态未保存，请重新预览，结构一致时可仅确认状态

## 生成新业务页面

1. 先部署包含 `ReactTemplate` 的后端。在已初始化的目标库中按后端仓库的 `db-file/2.2-springboot3/react/README.md` 说明执行增量脚本。前端启动不会修改数据库
2. 进入开发工具 → 代码生成器，导入业务表，编辑字段。核对主键、字段类型、Java 类型、展示控件、必填、列表、查询和表单开关。未勾选的列不会自动显示
3. 生成代码时填写包名、模块名、子模块名、标题和作者，选择 `ReactArcoDesign` 或 `ReactAntDesign`。建议填写子模块名，自动生成菜单使用它作为 URL。使用小写英文字母，避免使用开发专用的 `test`、`gentest` 作为正式模块名
4. 将 ZIP 内前端目录下的 `src/views/modules/<module>/<submodule>/{index.tsx,resource.ts}` 合入所选应用的同名目录，检查重名并按需合并。后端代码仍按原项目分层放置，审核通过后构建部署
5. 生成菜单，选择上级，给相应角色授权，再重新登录。菜单组件路径形如 `views/modules/fleet/car/index`，接口路径为 `/api/v1/fleet/car`，权限前缀为 `fleet_car`。两套前端使用相同的菜单项，分别放入各自的页面即可

生成的 `resource.ts` 定义实体、字段、列、接口路径和权限，由 `Crud` 调用公共请求层完成列表、筛选、新增编辑、删除和 Excel 操作。React 模板不会生成重复的请求客户端。新模板生成的服务端文件沿用安装时的 Form 模板，项目自定义字段、专用校验器或特殊接口需要额外适配

## 部署

从仓库根目录构建，容器运行时通过 `OPSLI_BACKEND` 指定容器可以访问的后端，以下命令假设已存在对应的 Docker 网络和后端服务名

```sh
docker build -f opsli-arco/Dockerfile -t opsli-arco .
docker build -f opsli-antd/Dockerfile -t opsli-antd .
docker run --rm --network opsli -p 127.0.0.1:8081:80 -e OPSLI_BACKEND=http://opsli-boot:7000 opsli-arco
docker run --rm --network opsli -p 127.0.0.1:8082:80 -e OPSLI_BACKEND=http://opsli-boot:7000 opsli-antd
```

也可以将任一 `dist` 独立放到静态站点。使用各自的 `nginx.conf.template`，只替换 `OPSLI_BACKEND`，保留 Nginx 的其他变量。默认使用 Hash 路由，API 同源代理会保留 `T-Authorization`。公网入口应在 HTTPS 下提供，上传大小和代理超时按实际部署调整。两套应用都不需要旧版 Vue 的构建产物

## 检查

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm e2e
```

Playwright 自动启动两个 Vite 服务，请先释放 5173、5174。也可用 `OPSLI_BROWSER=chrome` 选择已安装的 Chrome。默认仅跑不依赖后台的入口、权限和冲突模拟。使用以下环境变量启用隔离联调

| 变量 | 用途 |
|---|---|
| `OPSLI_BACKEND` | 一次性后端地址，如 `http://127.0.0.1:18767`，不要指向业务库 |
| `OPSLI_E2E_FIXTURE` | 仓库外临时 JSON 文件的绝对路径，包含 `principal` 和 `password`，仅给当前用户读权限 |
| `OPSLI_ISOLATED=yes` | 在本机隔离服务启用角色、租户、参数、用户、字典和模板写入用例 |
| `OPSLI_GENERATED=yes` | 增加生成页面与下载用例，需要预先安装模板并挂载样例。移除生成页面并取消此变量后再测内置示例的 Excel 回读 |
| `OPSLI_GENERATED_OUTPUT` | 保存两个生成 ZIP 的临时目录 |
| `OPSLI_SYNC_FIXTURE=yes` | 在全新一次性库执行 [sync.sql](../tests/fixtures/sync.sql) 后启用建表、加列、重复同步、状态恢复及拒绝缩短字段用例。两套前端各用一组样例，不可在业务库执行 |
| `OPSLI_LOCAL_UPLOAD=yes` | 开启头像写入场景，仅限同源本地存储的隔离库 |
| `OPSLI_LAYOUT=yes` | 对两个应用的 18 个入口各检查 8 个尺寸 |
| `OPSLI_LAYOUT_SHOTS` | 可选，保存全站巡检截图的临时目录 |

样例使用初始化库中的 `test_car`，给 `car_name`、`car_type`、`car_brand`、`produce_data`、`iz_usable` 开启列表和表单，名称按 EQ 查询，生产日期选择日期控件（`showType=4`、Java 类型 `Date`），其他按普通输入。分别生成模块 `gentest`、子模块 `carinfo`、标题 `CarUI`，将两套页面放入对应应用后运行。使用具备生成器权限的账号下载 ZIP，按后端 `db-file/2.2-springboot3/react/README.md` 独立编译并启动替换了内置样例的测试 JAR。测试生成页面时改用已获汽车菜单及操作权限的租户账号。测试后移除本次生成的测试文件，恢复内置汽车示例。集成测试会修改一次性库、登录状态和日志，完成后应销毁整个隔离环境

[体验规范、对照截图与本轮验收](experience/README.md) · [初版验证记录与边界](verification.md)
