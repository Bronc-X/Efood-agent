# 多人分支协作说明

## 分支分工

| 分支 | 主责模块 | 主要前端文件 | 主要后端范围 |
|---|---|---|---|
| `main` | 稳定可合并版本 | 不直接开发 | 不直接开发 |
| `feature/enterprise-opportunities` | 企业资料、项目资料包、机会中心、机会详情 | `EvidencePage.tsx`、`OpportunitiesPage.tsx`、`OpportunityDetail.tsx`、相关对话框与测试 | 企业资料和机会接口、尽调、项目资料包、采集适配及相关测试 |
| `feature/workbench-agents-audit` | 作业台、Agent 运行、审计记录、模型调用台账 | `DashboardPage.tsx`、`OperationsPage.tsx`、`AuditPage.tsx` 及相关测试 | Agent 任务、队列、审计、模型网关及相关测试 |

`App.tsx`、`AppShell.tsx`、`styles.css`、`types.ts`、`lib/api.ts`、认证、数据库模型、迁移和 Compose 配置属于共享文件。确需修改时，在提交说明中写明原因和跨模块影响，避免两人同时改同一区域。

## 首次克隆

同事 A：

```bash
git clone git@github.com:Bronc-X/Efood-agent.git
cd Efood-agent
git switch feature/enterprise-opportunities
cp .env.example .env
python3 -m venv .venv
.venv/bin/pip install -e 'backend[dev]'
cd frontend && npm ci && cd ..
```

同事 B：

```bash
git clone git@github.com:Bronc-X/Efood-agent.git
cd Efood-agent
git switch feature/workbench-agents-audit
cp .env.example .env
python3 -m venv .venv
.venv/bin/pip install -e 'backend[dev]'
cd frontend && npm ci && cd ..
```

如果同事使用自己的 GitHub 账号，需要先把该账号加入仓库 Collaborators，并在各自电脑配置 SSH 公钥。

## 日常修改与推送

开始工作前先同步主分支：

```bash
git fetch origin
git merge origin/main
```

完成一个逻辑单元后验证、提交并推送自己的责任分支：

```bash
git status
git add <本次修改的明确文件>
git commit -m "feat: 简述本次修改"
git push origin HEAD
```

在 GitHub 从责任分支向 `main` 创建 Pull Request。合并前至少需要另一位同事复核；合并后，两条责任分支都再次合并最新 `origin/main`。禁止 `git add -A` 把本机数据顺带提交，禁止向共享分支强制推送。

## 给同事 A 的提示词

```text
你负责中徽 AI 招投标智能体的“企业资料 + 机会中心”模块。仓库是 git@github.com:Bronc-X/Efood-agent.git，固定工作分支是 feature/enterprise-opportunities，不要直接提交 main。

开始前阅读 README.md、AGENTS.md 和 COLLABORATION.md，执行 git fetch origin && git merge origin/main。只修改当前需求直接涉及的企业资料、项目资料包、机会列表、机会详情、公告导入/附件、资格匹配、尽调和相关测试。优先关注 frontend/src/pages/EvidencePage.tsx、OpportunitiesPage.tsx、OpportunityDetail.tsx，以及 backend/app/main.py 中 /api/enterprise、/api/opportunities 路由、project_packages.py、due_diligence.py、hefei.py 和对应测试。

App.tsx、styles.css、types.ts、lib/api.ts、数据库模型和迁移是共享区域；必须修改时先说明影响面，不要重构另一位同事负责的作业台、Agent 运行或审计模块。真实企业资料、公告附件、数据库、.env、日志、截图、node_modules、.venv 和 dist 一律不得提交。

先定义成功标准，再做最小修改；Bug 先复现。完成后运行受影响测试，企业资料相关改动必须运行 cd frontend && npm run test:baseline，并检查前后端测试和前端构建。只暂存明确文件，使用清晰提交信息推送到 feature/enterprise-opportunities，再向 main 提 Pull Request。回复时列出改动、验证结果、共享文件影响和仍存在的风险。
```

## 给同事 B 的提示词

```text
你负责中徽 AI 招投标智能体的“作业台 + Agent 运行 + 审计记录”模块。仓库是 git@github.com:Bronc-X/Efood-agent.git，固定工作分支是 feature/workbench-agents-audit，不要直接提交 main。

开始前阅读 README.md、AGENTS.md 和 COLLABORATION.md，执行 git fetch origin && git merge origin/main。只修改当前需求直接涉及的今日作业、Agent 任务触发/恢复/状态反馈、Celery 队列、任务检查点、审计事件、模型调用台账、模型网关状态和相关测试。优先关注 frontend/src/pages/DashboardPage.tsx、OperationsPage.tsx、AuditPage.tsx，以及 backend/app/tasks.py、scanning.py、agents.py、celery_app.py、services.py、main.py 中 /api/agents 和 /api/admin 路由及对应测试。

App.tsx、AppShell.tsx、styles.css、types.ts、lib/api.ts、数据库模型和迁移是共享区域；必须修改时先说明影响面，不要重构另一位同事负责的企业资料、机会中心或尽调模块。保持任务状态可恢复，所有异步操作必须有 loading、success、error 和人工接管反馈；审计记录不能包含密钥或完整敏感提示词。真实业务资料、数据库、.env、日志、截图、node_modules、.venv 和 dist 一律不得提交。

先定义成功标准，再做最小修改；Bug 先复现。完成后运行受影响测试，作业台相关改动必须运行 cd frontend && npm run test:baseline，并检查后端测试、前端测试和前端构建。只暂存明确文件，使用清晰提交信息推送到 feature/workbench-agents-audit，再向 main 提 Pull Request。回复时列出改动、验证结果、共享文件影响和仍存在的风险。
```
