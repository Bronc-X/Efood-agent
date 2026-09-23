# 项目协作规则

## 目标与边界

- `main` 是稳定主分支。首次初始化后，所有业务修改都从责任分支提交，并通过 Pull Request 合入 `main`。
- 企业资料和机会中心由 `feature/enterprise-opportunities` 主责。
- 作业台、Agent 运行和审计记录由 `feature/workbench-agents-audit` 主责。
- 登录、共享类型、公共 API 客户端、全局样式、数据库模型和迁移属于共享区域。修改共享区域前先说明影响面，并在 Pull Request 中列出另一责任模块需要验证的行为。
- 不提交真实业务资料、上传附件、数据库、运行日志、截图、密钥、`.env`、依赖目录或构建产物。

## 修改原则

- 只改当前任务需要的文件和行为，不借机重构、升级依赖或统一风格。
- 保留其他人的改动。同步 `main` 后解决冲突，不使用强制推送覆盖远端历史。
- 后端权限和业务状态是事实来源；前端隐藏按钮不能替代接口权限校验。
- 用户操作必须覆盖 loading、success、error 和 empty 状态，异步失败不能静默处理。
- 修改数据库结构时必须新增 Alembic 迁移，不直接依赖本机数据库状态。

## 验证

按影响范围运行最小但可信的检查：

```bash
cd backend && ../.venv/bin/pytest -q
cd frontend && npm test -- --run
cd frontend && npm run build
docker compose --env-file .env.example config --quiet
```

修改作业台、企业资料页面或相关 API 时，还要运行：

```bash
cd frontend && npm run test:baseline
```

修改审计记录页面、审计交互或审计样式时，改动前后都必须运行：

```bash
cd frontend && npm run test:audit-baseline
```

总基线 `npm run test:baseline` 已包含审计基线，提交前仍需执行总基线和前端完整测试。

提交前确认 `git status` 中没有 `.env`、数据库、附件、日志、截图、依赖或构建目录。
