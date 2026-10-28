# 弱电报价工作台

本项目是一个本地运行的弱电工程智能报价工具，支持需求拆解、厂家产品价格表导入、历史报价案例积累、DeepSeek 辅助报价、项目归档以及 Excel/PDF 输出。

## 隐私与数据

- 本仓库为私有仓库，禁止未经授权公开或再分发源码。
- DeepSeek API Key 使用 Windows 当前用户 DPAPI 加密保存。
- 历史案例、厂家价格表、项目数据和运行日志保存在每台电脑自己的本地数据目录，不进入 Git 仓库，也不会预装到安装包。
- 每位同事首次安装后，需要自行配置 DeepSeek API Key，并导入其获准使用的报价资料。

## 本地开发

```powershell
npm install
npm run desktop
```

## 构建 Windows 安装包

```powershell
npm install
npm run build:win
```

构建结果位于 `release` 文件夹。安装包会同时携带 Node/Electron 运行环境和 OfficeCLI 文件解析程序，同事无需额外安装这些依赖。

## 技术结构

- `dist/`：工作台前端界面
- `server.mjs`：本地 API、知识库、价格库与 DeepSeek 调用
- `electron-main.cjs`：Windows 桌面程序入口
- `tests/`：界面与关键流程冒烟测试

## 许可

私有项目，保留所有权利（UNLICENSED）。
