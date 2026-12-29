# 公开源码与个人环境

[English](README.md) | 中文

## 日常使用

使用绝对路径设置 DSH_HOME，目录应位于源码、发行目录和 Git 仓库之外。每个运行实例保留独立目录。用户技能放在 skills，下列可选文件放在 policies，修改后重启对应实例生效。

| 文件 | 使用场景 |
| --- | --- |
| goal-anchor.md | 防跑偏的完整提示，优先于旧版 skills/goal-anchor/SKILL.md |
| completion-review.md | 完成验收和手动重试的补充判据 |
| blocker-review.md | 阻塞验收的补充判据 |

文件使用 UTF-8 纯正文，最多 8000 个字符。文件缺失或无效时使用内置规则，目标校准也会尝试旧版技能。只使用自己信任的内容，模型会接收选中的规则。凭据、日志、备份、MCP 配置、证书和个人工作记录始终单独保存。迁移可复制停止使用的个人目录到新位置，保留原件，检查外部工具路径和凭据权限。不要让两个实例共用可写数据。

## 生成公开版本

在仓库根目录使用 Python 3.11 或更高版本。public.json 固定官方基线，列出允许覆盖的文件。新增文件须逐一复核后登记。导出使用独立索引和对象库，读取工作区的清单文件，不带本地提交、Git 历史或工作记录。输出目录必须是仓库外尚不存在的绝对路径。

~~~sh
python fork/upgrade.py /tmp/dsh-source
python fork/upgrade.py /tmp/dsh-patches --patches-only
python -m unittest discover -s fork
python fork/guard.py staged
python fork/guard.py zip /tmp/portable.zip
~~~

Windows 请把输出目录换成盘符开头的绝对路径。在安装依赖并启用仓库 Lefthook 后，提交检查索引，推送检查每个分支的最终文件、增量提交及其消息。禁止直接推送标签。本地 .git/private-homes.txt 可按行登记个人目录的绝对路径，用于检测改名后原样复制的技能与策略文件。迁移后请同步更新登记路径。个人标记可按行写入本地 .git/private-markers.txt，请勿放入凭据。CI 在上传之后运行，无法撤销已经公开的内容。检查无法识别所有隐私，发布前仍需人工检查实际差异和发行物。请勿直接发布旧工作目录或复用带私人历史的分支。

## 官方更新

使用 git fetch upstream 获取官方分支，核对来源和完整提交 ID。也可以加 --fetch，工具会将指定的官方提交下载到临时目录。执行 python fork/upgrade.py /tmp/dsh-trial --target 官方提交ID，在新目录验证插件、目标逻辑、宿主接入和分发补丁。冲突时工具退出并报告补丁组，不覆盖已有目录。试装只代表补丁可以应用。检查官方变更后在独立目录安装依赖，运行类型检查、插件测试、构建和临时配置启动测试。检查发布包再签名。确认兼容后在新分支更新 public.json 的基线，重新生成差异并复核，最后单独切换个人实例。跨版本应用不会自动发布、覆盖正在运行的程序或升级用户数据库。

便携版打包工具位于独立项目中，通过 DSH_SOURCE_ROOT 指向当前源码目录。公开包禁用远程连接，清空中继和更新地址。密钥、个人配置和本地备份单独迁移。
