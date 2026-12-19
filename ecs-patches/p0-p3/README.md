# TXT 阅读站 1.0.0  ·  P0–P3 增量补丁

解压到原 ZIP 的根目录，两个 Python 文件与 server.py 同级。无需修改服务、安装依赖或添加定时任务。仅供本地管理员操作。先在隔离副本测试，禁止将数据库、备份、授权证明放入公开网站或提交 Git。

## 离线试用（Linux，进入 server.py 所在目录）
使用停止写入且无 WAL 和 journal 文件的完整 site.db 副本。以下路径为示例。先确认文件存在。init 以独占创建方式写入同目录 .pre-crawl 备份，已有备份时会停止。只初始化一次。

    umask 077
    python3 test_catalog_mvp.py
    export TXT_CRAWLER_ENABLED=1
    DB=/private/test/site.db
    python3 catalog_mvp.py "$DB" init
    python3 catalog_mvp.py "$DB" queue "三国"
    python3 catalog_mvp.py "$DB" list
    python3 catalog_mvp.py "$DB" local /private/test/book.txt "书名" "作者" owned "原创登记记录编号"
    python3 catalog_mvp.py "$DB" list

owned 仅供自有版权，licensed 需明确许可。最后一个参数填可追溯的内部凭证编号，勿传机密。程序只检查声明和凭证非空，操作员负责核实授权范围、期限和地域。本地 UTF-8 TXT 上限 8 MiB，记录原始字节摘要和候选信息，不复制正文。书目没有全文许可，不能直接发布。

## 可选联网
仅在允许把查询词发送给 Open Library 时执行。不要输入私人信息。每次最多处理一项，建议单进程串行运行。

    TXT_CRAWLER_NETWORK=1 python3 catalog_mvp.py "$DB" once
    python3 catalog_mvp.py "$DB" list
    unset TXT_CRAWLER_ENABLED

固定 HTTPS 主机、校验 IPv4、拒绝重定向、单次套接字超时 8 秒、响应上限 256 KiB、最多 10 条。两次领取至少相隔 5 秒。失败需再次执行 once，最多三次，崩溃后 90 秒租约到期可重领。list 展示最近各 30 条。候选均待审。作品 ID 或原始摘要重复拦截，候选书名与首位作者规范化后相同、站内同名仅标记。分类依据标题关键词，未命中保留未分类。

## 回退与验证
关闭开关并停止 CLI 即可停用，原站不读取新增表。需要撤销迁移时，在停写状态下保留当前库，确认没有后续业务写入后再用 .pre-crawl 还原测试副本。恢复旧库会丢失备份之后的写入。
基线与加入补丁后 tests/e2e_test.py 均 137/137。新增 8 项离线测试通过。禁用测试会打印预期的 disabled 提示。使用原站 SCHEMA 验证 init、queue、list 和备份 integrity_check。Python 3.12.16 实测，按 3.6 语法解析通过。仍需在 3.6.8 环境验证 TLS、SQLite、真实 API 和 2 核 2GB 资源表现。未修改线上环境。
